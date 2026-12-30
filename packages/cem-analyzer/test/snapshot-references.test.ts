import assert from 'node:assert/strict';
import {vi, test, type TestContext} from 'vitest';

import {
  createDiscoverySession,
  createRegistryView,
  type DiscoveryResult,
  type DiscoverySession,
  type SemanticReference,
} from '../dist/index.js';
import type {
  DiscoverySnapshot,
  SnapshotFactory,
} from '../dist/session/snapshot-factory.js';

function snapshotState(session: DiscoverySession): DiscoverySnapshot {
  return (session as unknown as {state: DiscoverySnapshot}).state;
}

const retained = '/virtual/retained.ts';
const changed = '/virtual/changed.ts';
const consumer = '/virtual/consumer.ts';
const files = [
  {
    fileName: retained,
    text: `class Base extends HTMLElement { count = 1; }
    export class Retained extends Base {
      get label(): number { return 1; }
      set label(value: string) {}
      run(value: number, flag?: boolean, ...rest: string[]) {}
    }
    customElements.define('x-retained', Retained);
    export class Sibling extends Base {}
    customElements.define('x-sibling', Sibling);`,
  },
  {
    fileName: changed,
    text: `export class Changed extends HTMLElement { count = 2; }
    customElements.define('x-changed', Changed);`,
  },
  {
    fileName: consumer,
    text: 'import {html} from "lit"; declare const value: number; html`<x-retained .count=${value}></x-retained>`;',
  },
];
const options = {
  mode: 'standalone' as const,
  currentDirectory: '/virtual',
  rootFiles: files.map((file) => file.fileName),
  files: [
    ...files,
    {
      fileName: '/virtual/node_modules/lit/package.json',
      text: JSON.stringify({name: 'lit', types: 'index.d.ts'}),
    },
    {
      fileName: '/virtual/node_modules/lit/index.d.ts',
      text: 'export declare function html(strings: TemplateStringsArray, ...values: unknown[]): unknown;',
    },
  ],
  retentionBound: 0,
};

function component(result: DiscoveryResult, fileName: string) {
  const record = result.components.find(
    (c) =>
      c.declarationEvidence.fileName === fileName &&
      c.declaration.name !== 'Sibling'
  );
  assert.ok(record);
  return record;
}

test('a retained view outlives the session without keeping its checker accessible', async (t) => {
  const session = await createDiscoverySession(options);
  t.onTestFinished(() => session.dispose());
  const result = await session.collect();
  const view = createRegistryView(result);
  const record = component(result, retained);
  const count = record.members.find(
    (member) => member.memberName === 'count'
  )?.type;

  assert.ok(count);
  assert.equal(await session.getTypeText(count), 'number');

  await session.dispose();
  assert.equal(view.byTagName('x-retained'), record);
  assert.equal(view.byDeclarationId(record.declarationEvidence.id), record);
  await assert.rejects(session.getTypeText(count), /disposed/);
});

async function checkSuccessor(
  session: DiscoverySession,
  before: DiscoveryResult,
  expression: SemanticReference,
  reverse: boolean,
  lazyWrite?: SemanticReference
) {
  const view = createRegistryView(before);
  const record = view.byTagName('x-retained');
  const other = view.byTagName('x-changed');
  assert.ok(record && other);
  const count = record.members.find(
    (member) => member.memberName === 'count'
  )?.type;

  const stale = other.members.find(
    (member) => member.memberName === 'count'
  )?.type;

  const label = record.members.find((member) => member.memberName === 'label');
  const signature = record.members.find(
    (member) => member.memberName === 'run'
  )?.signature;

  const write = lazyWrite ?? label?.writeType;
  assert.ok(count && stale && label?.type && write && signature);
  const origins = [expression, count, stale, label.type, write, signature];
  assert.equal(new Set(origins.map(({id}) => id)).size, origins.length);
  assert.equal(await session.isAssignable(expression, count), true);
  assert.equal(await session.isAssignable(expression, label.type), true);
  assert.equal(await session.isAssignable(expression, write), false);
  assert.equal(await session.getTypeText(stale), 'number');
  assert.equal(await session.getTypeText(write), 'string');

  const next = createRegistryView(
    await session.update([
      {fileName: changed, text: files[1].text.replace('= 2', "= 'new'")},
    ])
  );

  assert.notEqual(view.snapshotId, next.snapshotId);
  assert.equal(next.byTagName('x-retained'), record);
  assert.notEqual(next.byTagName('x-changed'), other);
  assert.equal(view.byTagName('x-changed'), other);

  const {collector, semantics} = snapshotState(session);
  const collect = vi.spyOn(collector, 'collectClassSemantics');
  const display = vi.spyOn(semantics.checker, 'typeToString');
  const invalid = /different project or snapshot/;
  await assert.rejects(session.getTypeText(signature), invalid);
  await assert.rejects(
    semantics.handles.resolveOperationHandle(count, 'signature'),
    invalid
  );

  const foreign = await createDiscoverySession(options);
  try {
    const foreignRecord = component(await foreign.collect(), retained);
    const foreignType = foreignRecord.members.find(
      (member) => member.memberName === 'count'
    )?.type;

    assert.ok(foreignType);
    assert.notEqual(foreignType.projectId, count.projectId);
    await assert.rejects(session.getTypeText(foreignType), invalid);
  } finally {
    await foreign.dispose();
  }

  if (reverse) {
    await assert.rejects(session.getTypeText(stale), invalid);
    await assert.rejects(session.getTypeText(expression), invalid);
  }

  assert.equal(collect.mock.calls.length, 0);
  const [countText, readText, writeText, method] = await Promise.all([
    session.getTypeText(count),
    session.getTypeText(label.type),
    session.getTypeText(write),
    semantics.handles.resolveOperationHandle(signature, 'signature'),
  ]);

  assert.deepEqual(
    [countText, readText, writeText],
    ['number', 'number', 'string']
  );

  assert.equal((await method.getParameters())[0].name, 'value');
  const currentWrite = await semantics.resolveType(write);
  assert.ok(
    display.mock.calls.some(
      ([type, declaration]) => type === currentWrite && !declaration
    )
  );
  display.mockClear();
  await assert.rejects(
    session.getTypeText(write, {
      signal: AbortSignal.abort(new Error('cancelled display')),
    }),
    /cancelled display/
  );
  assert.equal(await session.getTypeText(write), 'string');
  assert.equal(display.mock.calls.length, 0);
  display.mockRestore();
  assert.equal(collect.mock.calls.length, lazyWrite ? 0 : 1);
  collect.mockRestore();
  await assert.rejects(session.getTypeText(expression), invalid);
  await assert.rejects(session.getTypeText(stale), invalid);
  return next;
}

for (const reverse of [false, true]) {
  const order = reverse ? [changed, retained] : [retained, changed];

  test(`same-type references after an eager edit, first root ${order[0]}`, async (t) => {
    const session = await createDiscoverySession({
      ...options,
      rootFiles: [...order, consumer],
    });

    t.onTestFinished(() => session.dispose());
    const result = await session.collect();
    const [template] = await session.extractTaggedTemplates(consumer);
    const expression = await session.getTypeAtRange(
      consumer,
      template.expressions[0].range
    );

    assert.ok(expression);
    const next = await checkSuccessor(session, result, expression, reverse);
    const fresh = next
      .byTagName('x-changed')
      ?.members.find((member) => member.memberName === 'count')?.type;
    assert.ok(fresh);
    assert.equal(fresh.snapshotId, next.snapshotId);
    assert.equal(await session.getTypeText(fresh), 'string');
  });

  async function lazyQueries(t: TestContext) {
    const session = await createDiscoverySession({
      ...options,
      eagerness: 'lazy',
    });

    t.onTestFinished(() => session.dispose());
    const indexed = await session.collectScope(options.rootFiles);
    const [template] = await session.extractTaggedTemplates(consumer);
    const range = template.expressions[0].range;
    const early = reverse
      ? undefined
      : await session.getTypeAtRange(consumer, range);

    if (!reverse) {
      assert.ok(early);
    }

    const id = (file: string) =>
      component(indexed, file).declarationEvidence.id;

    assert.equal(await session.getMemberType(id(retained), 'count'), undefined);
    await session.enrich(order.map(id));
    const refs = new Map<string, SemanticReference>();
    for (const file of order) {
      const query = await session.getMemberType(id(file), 'count');
      assert.ok(query);
      refs.set(file, query.reference);
    }

    const read = await session.getMemberType(id(retained), 'label');
    const write = await session.getMemberWriteType(id(retained), 'label');
    assert.ok(read && write);
    const expression = await session.getTypeAtRange(consumer, range);
    assert.ok(expression);
    if (early) {
      assert.equal(expression, early);
    }

    return {session, indexed, id, refs, read, write, expression};
  }

  test(`only reused lazy members survive without materialization, first lookup ${order[0]}`, async (t) => {
    const {session, indexed, refs, read, write, expression} =
      await lazyQueries(t);

    assert.equal(await session.isAssignable(expression, read.reference), true);
    assert.equal(
      await session.isAssignable(expression, write.reference),
      false
    );

    const next = await session.update([
      {fileName: changed, text: files[1].text.replace('= 2', "= 'new'")},
    ]);

    assert.notEqual(indexed.snapshotId, next.snapshotId);
    const invalid = /different project or snapshot/;
    for (const file of order) {
      const lookup = session.getTypeText(refs.get(file)!);
      if (file === retained) {
        assert.equal(await lookup, 'number');
      } else {
        await assert.rejects(lookup, invalid);
      }
    }

    assert.equal(await session.getTypeText(read.reference), 'number');
    assert.equal(await session.getTypeText(write.reference), 'string');
    await assert.rejects(session.getTypeText(expression), invalid);
  });

  test(`materialized lazy references after querying ${order[0]} first`, async (t) => {
    const {session, id, refs, read, write, expression} = await lazyQueries(t);
    const result = await session.materializeTypes();
    for (const file of order) {
      const count = component(result, file).members.find(
        (member) => member.memberName === 'count'
      );

      assert.deepEqual(count?.type, refs.get(file));
    }

    const next = await checkSuccessor(
      session,
      result,
      expression,
      reverse,
      write.reference
    );

    assert.equal(await session.getTypeText(refs.get(retained)!), 'number');
    assert.equal(await session.getTypeText(read.reference), 'number');
    assert.equal(await session.getTypeText(write.reference), 'string');
    await session.enrich([id(changed)]);
    const fresh = await session.getMemberType(id(changed), 'count');
    assert.equal(fresh?.text, 'string');
    assert.equal(fresh.reference.snapshotId, next.snapshotId);
    await assert.rejects(
      session.getTypeText(refs.get(changed)!),
      /different project or snapshot/
    );
  });
}

test('scope expansion shares one lazy instance lookup across read, write and signature queries', async () => {
  const session = await createDiscoverySession({...options, eagerness: 'lazy'});
  try {
    const indexed = await session.collectScope([retained]);
    const id = component(indexed, retained).declarationEvidence.id;
    const siblingId = indexed.components.find(
      (c) => c.declaration.name === 'Sibling'
    )!.declarationEvidence.id;
    await session.enrich([id, siblingId]);
    const first = await session.getMemberType(id, 'count');
    const sibling = await session.getMemberType(siblingId, 'count');
    const repeated = await session.getMemberType(id, 'count');
    assert.ok(first && sibling && repeated);
    assert.notEqual(first.reference.id, sibling.reference.id);
    assert.equal(first.reference, repeated.reference);
    const write = await session.getMemberWriteType(id, 'label');
    const materialized = await session.materializeTypes();
    const record = component(materialized, retained);
    const signature = record.members.find(
      (m) => m.memberName === 'run'
    )?.signature;
    const read = record.members.find((m) => m.memberName === 'label')?.type;
    assert.ok(write && signature && read);

    const next = await session.collectScope([changed]);
    assert.notEqual(next.snapshotId, indexed.snapshotId);
    assert.equal(component(next, retained), record);
    const current = snapshotState(session);
    const lookup = vi.spyOn(
      current.semantics.checker,
      'getSymbolOfDeclaration'
    );
    const collect = vi.spyOn(current.collector, 'collectClassSemantics');
    const [readText, writeText, resolved] = await Promise.all([
      session.getTypeText(read),
      session.getTypeText(write.reference),
      current.semantics.handles.resolveOperationHandle(signature, 'signature'),
    ]);
    assert.equal(lookup.mock.calls.length, 1);
    assert.equal(collect.mock.calls.length, 0);
    assert.equal(readText, 'number');
    assert.equal(writeText, 'string');
    assert.equal((await resolved.getParameters())[0].name, 'value');
  } finally {
    await session.dispose();
  }
});

test('a late lazy query cannot register a stale reference after invalidation', async () => {
  const session = await createDiscoverySession({...options, eagerness: 'lazy'});
  const release = Promise.withResolvers<void>();
  try {
    const result = await session.collectScope([changed, retained]);
    const id = component(result, changed).declarationEvidence.id;
    await session.enrich([id]);
    const {memberTypes} = snapshotState(session);
    const query = memberTypes.getMemberTypeQuery.bind(memberTypes);
    const ready = Promise.withResolvers<void>();
    memberTypes.getMemberTypeQuery = async (...args) => {
      const value = await query(...args);
      ready.resolve();
      await release.promise;
      return value;
    };

    const pending = session.getMemberType(id, 'count');
    await ready.promise;
    await session.update([
      {fileName: changed, text: files[1].text.replace('= 2', "= 'new'")},
    ]);
    release.resolve();
    await assert.rejects(pending, /stale/);
    await session.enrich([id]);
    assert.equal((await session.getMemberType(id, 'count'))?.text, 'string');
  } finally {
    release.resolve();
    await session.dispose();
  }
});

for (const retentionBound of [0, 1]) {
  test(`comparison survives eviction with retentionBound ${retentionBound}`, async () => {
    const session = await createDiscoverySession({...options, retentionBound});
    const release = Promise.withResolvers<void>();
    try {
      const before = await session.collect();
      const count = component(before, changed).members.find(
        (m) => m.memberName === 'count'
      )!;

      const [template] = await session.extractTaggedTemplates(consumer);
      const range = template.expressions[0].range;
      const value = await session.getTypeAtRange(consumer, range);
      assert.ok(count.writeType && value);
      const {semantics, snapshot} = snapshotState(session);
      const dispose = vi.spyOn(snapshot, 'dispose');
      const compare = semantics.isAssignable.bind(semantics);
      const ready = Promise.withResolvers<void>();
      semantics.isAssignable = async (source, target) => {
        ready.resolve();
        await release.promise;
        return compare(source, target);
      };

      const pending = session.isAssignable(value, count.writeType);
      await ready.promise;
      let after = before;
      for (let edit = 0; edit <= retentionBound; edit++) {
        after = await session.update([
          {
            fileName: changed,
            text: files[1].text.replace('= 2', `= 'edit ${edit}'`),
          },
        ]);
      }

      const earlyDisposals = dispose.mock.calls.length;
      await assert.rejects(
        session.getTypeText(value),
        /different project or snapshot/
      );

      await assert.rejects(
        session.getTypeText(count.writeType),
        /different project or snapshot/
      );

      release.resolve();
      assert.equal(await pending, true);
      assert.equal(earlyDisposals, 0);
      assert.equal(dispose.mock.calls.length, 1);
      await assert.rejects(
        session.getTypeText(value),
        /different project or snapshot/
      );

      const fresh = await session.getTypeAtRange(consumer, range);
      const write = component(after, changed).members.find(
        (m) => m.memberName === 'count'
      )?.writeType;
      assert.ok(fresh && write);
      assert.equal(await session.isAssignable(fresh, write), false);
    } finally {
      release.resolve();
      await session.dispose();
    }
  });
}

test('shutdown waits for both readers of an evicted lazy snapshot, including cancellation', async () => {
  const session = await createDiscoverySession({...options, eagerness: 'lazy'});
  const first = Promise.withResolvers<void>();
  const last = Promise.withResolvers<void>();
  try {
    await session.collectScope([consumer]);
    const [template] = await session.extractTaggedTemplates(consumer);
    const range = template.expressions[0].range;
    const {snapshot, semantics} = snapshotState(session);
    const dispose = vi.spyOn(snapshot, 'dispose');
    const lookup = semantics.getTypeAtRange.bind(semantics);
    const gates = [first, last];
    semantics.getTypeAtRange = async (...args) => {
      await gates.shift()!.promise;
      return lookup(...args);
    };

    const controller = new AbortController();
    const pending = session.getTypeAtRange(consumer, range);
    const cancelled = session.getTypeAtRange(consumer, range, {
      signal: controller.signal,
    });

    await session.collectScope([changed]);
    const closing = session.dispose();
    await assert.rejects(session.getTypeAtRange(consumer, range), /disposed/);
    first.resolve();
    assert.ok(await pending);
    assert.equal(dispose.mock.calls.length, 0);

    controller.abort(new Error('cancelled lookup'));
    last.resolve();
    await assert.rejects(cancelled, /cancelled lookup/);
    await closing;
    assert.equal(dispose.mock.calls.length, 1);
  } finally {
    first.resolve();
    last.resolve();
    await session.dispose();
  }
});

test('shutdown waits for eager collection during an overlay update', async () => {
  const session = await createDiscoverySession(options);
  const ready = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  try {
    const {snapshots} = session as unknown as {snapshots: SnapshotFactory};
    const build = snapshots.build.bind(snapshots);
    const previous = vi.spyOn(snapshotState(session).snapshot, 'dispose');
    let released = 0;
    snapshots.build = async (input) => {
      const next = await build(input);
      const dispose = next.snapshot.dispose.bind(next.snapshot);
      next.snapshot.dispose = async () => {
        released++;
        await dispose();
      };

      ready.resolve();
      await release.promise;
      return next;
    };

    const edit = session.update([
      {fileName: changed, text: files[1].text.replace('= 2', '= 3')},
    ]);

    await ready.promise;
    const closing = session.dispose();
    release.resolve();
    const [result] = await Promise.all([edit, closing]);
    assert.ok(component(result, changed));
    assert.equal(previous.mock.calls.length, 1);
    assert.equal(released, 1);
  } finally {
    release.resolve();
    await session.dispose();
  }
});
