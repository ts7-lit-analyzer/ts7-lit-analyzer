import assert from 'node:assert/strict';
import {vi, test} from 'vitest';
import {setImmediate} from 'node:timers/promises';
import {API, type CreateSnapshotParams} from 'typescript/async';

import {
  createDiscoverySession,
  type DiscoveryOptions,
  type DiscoveryResult,
  type LazyDiscoverySession,
} from '../dist/index.js';
import {
  createEmbeddedDiscovery,
  ProjectContext,
  type SnapshotAccess,
} from '../dist/embedded.js';
import type {
  DiscoverySnapshot,
  SnapshotFactory,
} from '../dist/session/snapshot-factory.js';

const root = '/virtual/main.ts';
const component = '/virtual/widget.ts';
const files = [
  {fileName: '/virtual/tsconfig.json', text: '{"files":["main.ts"]}'},
  {fileName: root, text: "import './widget.js'; const value = 'ok'; value;"},
  {
    fileName: component,
    text: `
    /** @csspart label - Label */
    export class Widget extends HTMLElement {
      get count(): number { return 1; }
      set count(input: string) {}
      run() {}
      render() { return '<span part="icon"></span>'; }
    }
    customElements.define('x-widget', Widget);
  `,
  },
];

function options(consumer = false): DiscoveryOptions {
  return {
    ...(consumer
      ? ({mode: 'consumer', configFileName: 'tsconfig.json'} as const)
      : ({mode: 'standalone', rootFiles: [root]} as const)),
    currentDirectory: '/virtual',
    files,
  };
}

function records(result: DiscoveryResult) {
  return JSON.parse(
    JSON.stringify([result.components, result.issues], (key, value) =>
      value === result.project.id || key === 'snapshotId' ? undefined : value
    )
  );
}

test('active reads intern registered expressions separately from equal member types', async (t) => {
  const context = new ProjectContext(new API({cwd: '/virtual'}), 0);
  t.onTestFinished(() => context.dispose());
  const text = [
    "import './widget.js';",
    'declare const value: number;',
    'html`<p>${value}</p>`;',
  ].join('\n');
  const session = await createEmbeddedDiscovery(
    {...options(), files: [...files.slice(2), {fileName: root, text}]},
    context
  );
  const {state} = session as unknown as {state: DiscoverySnapshot};
  const register = vi.spyOn(state.semantics, 'registerNodeAtRange');
  const [template] = await session.extractTaggedTemplates(root);
  const {range} = template.expressions[0];
  const registered = register.mock.calls[0][2];
  const reference = await context.readActive(async (access) => {
    const fetch = vi.spyOn(state.semantics.program, 'getSourceFile');
    const node = await access.expressionNode(root, range);
    assert.ok(node);
    assert.equal(node, registered);
    const first = await access.expressionReference(node);
    assert.ok(first);
    assert.equal(await access.expressionReference(node), first);
    assert.equal(fetch.mock.calls.length, 0);
    return first;
  });

  assert.equal(await session.getTypeAtRange(root, range), reference);
  const view = await session.collect();
  const member = view.components
    .find((record) => record.declaration.name === 'Widget')!
    .members.find((entry) => entry.memberName === 'count')!.type!;
  assert.notEqual(member.id, reference.id);
  assert.equal(await session.isAssignable(reference, member), true);

  await context.readActive(async (previous) => {
    const old = await previous.expressionNode(root, range);
    assert.ok(old);
    await session.update([
      {fileName: root, text: text.replace('number', 'string')},
    ]);
    assert.equal(await previous.expressionReference(old), reference);
    await context.readActive(async (current) => {
      const node = await current.expressionNode(root, range);
      assert.ok(node);
      await assert.rejects(current.expressionReference(old), /lease/);
      const fresh = await current.expressionReference(node);
      assert.ok(fresh);
      assert.equal(await session.getTypeText(fresh), 'string');
    });
  });

  assert.equal(await session.getTypeText(member), 'number');
  await assert.rejects(session.getTypeText(reference), /snapshot/);
});

test('a different client or an expired lease cannot provide expression evidence', async (t) => {
  const open = async () => {
    const context = new ProjectContext(new API({cwd: '/virtual'}));
    t.onTestFinished(() => context.dispose());
    const session = await createEmbeddedDiscovery(options(), context);
    const {state} = session as unknown as {state: DiscoverySnapshot};
    return {context, handles: state.semantics.handles};
  };
  const first = await open();
  const second = await open();
  const start = files[1].text.lastIndexOf('value');
  const range = {start, end: start + 'value'.length};

  const expired = await first.context.readActive(async (access) => {
    const node = await access.expressionNode(root, range);
    assert.ok(node);
    const type = await access.checker.getTypeAtLocation(node);
    assert.ok(type);
    await second.context.readActive(async (other) => {
      const local = await other.expressionNode(root, range);
      assert.ok(local);
      assert.ok(await other.expressionSource(root));
      const check = vi.spyOn(other.checker, 'getTypeAtLocation');
      await assert.rejects(other.expressionReference(node), /lease/);
      // @ts-expect-error Native types cannot be submitted for interning.
      await assert.rejects(other.expressionReference(type), /lease/);
      assert.equal(check.mock.calls.length, 0);
      assert.ok(await other.expressionReference(local));
    });

    return () => access.expressionReference(node);
  });

  const store = vi.spyOn(first.handles, 'storeSnapshotType');
  await assert.rejects(expired(), /expired/);
  assert.equal(store.mock.calls.length, 0);
});

for (const consumer of [false, true]) {
  for (const lazy of [false, true]) {
    const input = options(consumer);
    test(`embedded and self-managed discovery agree for ${input.mode}, lazy=${lazy}`, async (t) => {
      const client = new API({cwd: '/virtual', runExternalCode: false});
      const close = vi.spyOn(client, 'close');
      const context = new ProjectContext(client, 0);
      t.onTestFinished(() => context.dispose());
      const settings = {
        ...input,
        eagerness: lazy ? ('lazy' as const) : ('eager' as const),
      };
      const standalone = await createDiscoverySession(settings);
      t.onTestFinished(() => standalone.dispose());
      const embedded = await createEmbeddedDiscovery(settings, context);

      if (lazy) {
        assert.equal((await embedded.collect()).snapshotId, '');
        for (const session of [
          standalone,
          embedded,
        ] as LazyDiscoverySession[]) {
          const scoped = await session.collectScope([root]);
          await session.enrich(
            scoped.components.map((record) => record.declarationEvidence.id)
          );
          await session.materializeTypes();
        }
      }

      const result = await embedded.collect();
      assert.deepEqual(records(result), records(await standalone.collect()));
      const widget = result.components.find(
        (record) => record.declaration.tagName === 'x-widget'
      )!;
      assert.deepEqual(
        widget.declaration.cssParts?.map((part) => part.name),
        ['label']
      );
      const count = widget.members.find(
        (member) => member.memberName === 'count'
      )!;
      const id = widget.declarationEvidence.id;
      const write = lazy
        ? (
            await (embedded as LazyDiscoverySession).getMemberWriteType(
              id,
              'count'
            )
          )?.reference
        : count.writeType;
      const read = lazy
        ? (await (embedded as LazyDiscoverySession).getMemberType(id, 'count'))
            ?.reference
        : count.type;
      assert.ok(write && read);
      const signature = widget.members.find(
        (member) => member.memberName === 'run'
      )!.signature!;
      const state = (embedded as unknown as {state: DiscoverySnapshot}).state;
      const dispose = vi.spyOn(state.snapshot, 'dispose');
      const original = await standalone.collect();
      const foreign = lazy
        ? (
            await (standalone as LazyDiscoverySession).getMemberType(
              id,
              'count'
            )
          )?.reference
        : original.components
            .find((record) => record.declaration.tagName === 'x-widget')!
            .members.find((member) => member.memberName === 'count')!.type;
      assert.ok(foreign && signature);
      let expired!: SnapshotAccess;

      await context.read(result, async (access) => {
        expired = access;
        assert.equal(access.program, state.project.program);
        assert.equal(access.checker, state.semantics.checker);
        assert.deepEqual(access.resolvedPackageNames(component), []);
        const start = files[1].text.lastIndexOf('value');
        const node = await access.expressionNode(root, {start, end: start + 5});
        assert.ok(node);
        const value = await access.checker.getTypeAtLocation(node);
        assert.ok(value);
        assert.equal(
          await access.checker.isTypeAssignableTo(
            value,
            await access.resolveType(write)
          ),
          true
        );
        assert.equal(
          await access.checker.isTypeAssignableTo(
            value,
            await access.resolveType(read)
          ),
          false
        );
        await assert.rejects(
          access.resolveType(signature),
          /reference|snapshot/i
        );
        await assert.rejects(access.resolveType(foreign), /project|snapshot/i);
      });

      assert.throws(() => expired.checker, /expired/);
      assert.throws(() => expired.program, /expired/);
      assert.throws(() => expired.sourceEvidenceIdentity, /expired/);
      assert.throws(() => expired.resolvedPackageNames(component), /expired/);
      await assert.rejects(expired.resolveType(write), /expired/);
      await assert.rejects(
        context.read(original, async () => {}),
        /superseded/
      );
      await Promise.all([embedded.dispose(), embedded.dispose()]);
      await assert.rejects(embedded.collect(), /disposed/);
      assert.equal(dispose.mock.calls.length, 0);
      assert.equal(close.mock.calls.length, 0);
      await context.read(result, async (access) => {
        assert.ok(await access.program.getSourceFile(root));
      });
      await Promise.all([context.dispose(), context.dispose()]);
      assert.equal(dispose.mock.calls.length, 1);
      assert.equal(close.mock.calls.length, 1);
    });
  }
}

test('failed embedded initialization leaves client cleanup to the owner', async () => {
  const client = new API({cwd: '/virtual', runExternalCode: false});
  const close = vi.spyOn(client, 'close');
  const context = new ProjectContext(client);
  try {
    const snapshots: {
      createSnapshot(
        params: CreateSnapshotParams
      ): Promise<import('typescript/async').Snapshot>;
    } = client;
    vi.spyOn(snapshots, 'createSnapshot').mockImplementation(async () => {
      throw new Error('injected initialization failure');
    });
    await assert.rejects(
      createEmbeddedDiscovery(options(), context),
      /injected initialization failure/
    );
    assert.equal(close.mock.calls.length, 0);
  } finally {
    await context.dispose();
  }
  assert.equal(close.mock.calls.length, 1);
});

test('failed replacement releases the candidate and preserves the published snapshot', async (t) => {
  const context = new ProjectContext(
    new API({cwd: '/virtual', runExternalCode: false}),
    0
  );
  t.onTestFinished(() => context.dispose());
  const engine = await createEmbeddedDiscovery(options(), context);
  const initial = await engine.collect();
  const {snapshots} = engine as unknown as {snapshots: SnapshotFactory};
  const sourceFiles = snapshots.sourceFiles.bind(snapshots);
  let releases = 0;
  snapshots.sourceFiles = async (candidate) => {
    const dispose = candidate.snapshot.dispose.bind(candidate.snapshot);
    candidate.snapshot.dispose = async () => {
      releases++;
      await dispose();
    };
    throw new Error('injected failure after graph expansion');
  };
  await assert.rejects(
    engine.update([{fileName: root, text: 'export {}'}]),
    /injected failure/
  );
  assert.equal(releases, 1);
  assert.equal(await engine.collect(), initial);
  await context.read(initial, async (access) => access.assertCurrent());
  snapshots.sourceFiles = sourceFiles;
  assert.equal(
    (await engine.update([{fileName: root, text: 'export {}'}])).components
      .length,
    0
  );
  assert.equal(
    (await engine.removeOverlays([root])).components.length,
    initial.components.length
  );
  await assert.rejects(
    context.read(initial, async () => {}),
    /superseded/
  );
});

for (const stage of ['eager program', 'lazy configuration'] as const) {
  test(`owner shutdown drains the pending ${stage} before closing TS7`, async () => {
    const client = new API({cwd: '/virtual', runExternalCode: false});
    const context = new ProjectContext(client, 0);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const events: string[] = [];
    const create = client.createSnapshot.bind(client);
    const snapshots: {
      createSnapshot(
        params: CreateSnapshotParams
      ): Promise<import('typescript/async').Snapshot>;
    } = client;
    vi.spyOn(snapshots, 'createSnapshot').mockImplementation(
      async (params: CreateSnapshotParams) => {
        entered.resolve();
        await release.promise;
        const snapshot = await create(params);
        const dispose = snapshot.dispose.bind(snapshot);
        snapshot.dispose = async () => {
          await dispose();
          events.push('released');
        };
        return snapshot;
      }
    );
    const close = client.close.bind(client);
    client.close = async () => {
      events.push('closed');
      await close();
    };
    const commit = vi.spyOn(context as unknown as {commit(): void}, 'commit');
    const lazy = stage === 'lazy configuration';
    const opening = createEmbeddedDiscovery(
      {
        ...options(lazy),
        eagerness: lazy ? 'lazy' : 'eager',
        files: [{fileName: root, text: 'export {};'}, files[0]],
      },
      context
    );
    try {
      await Promise.race([
        entered.promise,
        opening.then(() => assert.fail('expected a pending snapshot')),
      ]);
      const closing = context.dispose();
      assert.equal(context.dispose(), closing);
      await setImmediate();
      assert.deepEqual(events, []);
      release.resolve();
      await Promise.all([assert.rejects(opening, /disposed/i), closing]);
      assert.equal(commit.mock.calls.length, 0);
      assert.deepEqual(events, ['released', 'closed']);
    } finally {
      release.resolve();
      await Promise.allSettled([opening, context.dispose()]);
    }
  });
}

test('source identity tracks effective package inputs independently of registry generations', async (t) => {
  const open = async () => {
    const context = new ProjectContext(
      new API({cwd: '/virtual', runExternalCode: false})
    );
    t.onTestFinished(() => context.dispose());
    const session = await createEmbeddedDiscovery(
      {...options(), eagerness: 'lazy'},
      context
    );
    const first = await session.collectScope([root]);
    return {context, session, first};
  };
  const {context, session, first} = await open();
  const identity = async (access: SnapshotAccess) =>
    access.sourceEvidenceIdentity;
  const marker = await context.read(first, identity);
  assert.deepEqual(Reflect.ownKeys(marker), []);
  assert.ok(Object.isFrozen(marker));
  const other = await open();
  assert.notEqual(await other.context.read(other.first, identity), marker);
  const same = await session.collectScope([root]);
  assert.ok(same.generation > first.generation);
  assert.equal(await context.read(same, identity), marker);
  const result = await session.update([
    {fileName: root, text: files[1].text + '\n'},
  ]);
  const next = await context.read(result, identity);
  assert.notEqual(next, marker);

  // Vary one source at a time while preserving the other published inputs.
  type Inputs = Pick<DiscoverySnapshot, 'graph' | 'snapshot' | 'semantics'> & {
    factories?: DiscoverySnapshot['recovery']['factories'];
  };
  const publisher = context as unknown as {
    readonly active: Inputs;
    commit(
      state: Inputs & {indexGraph: Inputs['graph']},
      result: DiscoveryResult
    ): void;
  };
  const {graph} = publisher.active;
  const current = {...publisher.active, indexGraph: graph};
  publisher.commit({...current, graph: {...graph}}, result);
  assert.equal(await context.read(result, identity), next);
  const indexGraph = {
    ...graph,
    modules: graph.modules.map((m) => ({
      ...m,
      dependencies: m.dependencies.map((d) => ({...d, packageName: 'owner'})),
    })),
  };
  await context.read(result, async (access) => {
    assert.deepEqual(access.resolvedPackageNames(component), []);
    publisher.commit({...current, indexGraph}, result);
    assert.throws(() => access.sourceEvidenceIdentity, /superseded/);
  });
  const changed = await context.read(result, async (access) => {
    assert.deepEqual(access.resolvedPackageNames(component), ['owner']);
    return access.sourceEvidenceIdentity;
  });
  assert.notEqual(changed, next);
  publisher.commit(
    {
      ...current,
      indexGraph,
      factories: new Map(),
    },
    result
  );
  assert.notEqual(await context.read(result, identity), changed);
});
