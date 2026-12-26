import assert from 'node:assert/strict';
import {test, vi} from 'vitest';

import {
  AnalysisCapability,
  capabilityStatus,
  createRegistrySession,
  type DiscoverySession,
  type RegistrySession,
  type SemanticReference,
} from '../dist/index.js';
import {contextFor} from '../dist/project-context.js';

const fileName = 'consumer.ts';
const text = [
  "import './target.js';",
  "import './stable.js';",
  'declare const html: (parts: TemplateStringsArray, ...values: unknown[]) => unknown;',
  'declare function identity<T>(value: T): T;',
  'declare const items: number[];',
  'declare const input: string | number;',
  'declare const count: number;',
  'declare const unchecked: any;',
  'const local = identity(items);',
  'html`<p>🌱 ${identity(items)}</p>`;',
  'if (typeof input === "string") {',
  '  html`<x-target .value=${input}></x-target>`;',
  '}',
  'html`<p>${items} ${[1, 2]} ${local} ${missing} ${unchecked} ${count}</p>`;',
].join('\n');
const target = [
  'export class Target extends HTMLElement {',
  '  get value(): number { return 0; }',
  '  set value(input: string | number[]) {}',
  '  run() {}',
  '}',
  'customElements.define("x-target", Target);',
].join('\n');
const options = {
  mode: 'standalone' as const,
  currentDirectory: '/virtual',
  rootFiles: [fileName],
  files: [
    {fileName, text},
    {fileName: 'target.ts', text: target},
    {
      fileName: 'stable.ts',
      text: 'export class Stable extends HTMLElement { count = 0; } customElements.define("x-stable", Stable);',
    },
  ],
};

function rangeOf(expression: string) {
  const start = text.lastIndexOf(expression);
  assert.notEqual(start, -1);
  return {start, end: start + expression.length};
}

function observeStandaloneQueries(session: RegistrySession) {
  const {engine} = session as unknown as {engine: DiscoverySession};
  const position = vi.spyOn(engine, 'getTypeAtPosition');
  const range = vi.spyOn(engine, 'getTypeAtRange');
  const compare = vi.spyOn(engine, 'isAssignable');
  return () =>
    assert.deepEqual(
      [position, range, compare].map((query) => query.mock.calls.length),
      [0, 0, 0]
    );
}

async function expression(session: RegistrySession, value: string) {
  const reference = await session.getTypeAtRange(fileName, rangeOf(value));
  assert.ok(reference, value);
  return reference;
}

test('eager queries use the active checker before publication without calling standalone queries', async (t) => {
  const session = await createRegistrySession(options);
  t.onTestFinished(() => session.dispose());
  const assertIndependent = observeStandaloneQueries(session);
  const range = rangeOf('identity(items)');
  const helper = await session.getTypeAtPosition(fileName, range.start + 1);
  const call = await session.getTypeAtRange(fileName, range);
  assert.ok(helper && call);
  assert.equal(await session.getTypeText(helper), '<T>(value: T) => T');
  assert.equal(await session.getTypeText(call), 'number[]');
  assert.equal(await session.isAssignable(helper, call), false);
  assert.equal(await session.isAssignable(call, call), true);
  assert.equal(session.current(), undefined);
  assertIndependent();
});

test('queries reject pre-cancellation and cancellation while settling', async (t) => {
  const session = await createRegistrySession(options);
  t.onTestFinished(() => session.dispose());
  const range = rangeOf('identity(items)');
  const source = await expression(session, 'count');
  const reason = new Error('cancel query');

  for (const query of [
    (signal: AbortSignal) => session.getTypeAtRange(fileName, range, {signal}),
    (signal: AbortSignal) =>
      session.getTypeAtPosition(fileName, range.start, {signal}),
    (signal: AbortSignal) => session.isAssignable(source, source, {signal}),
  ]) {
    await assert.rejects(
      query(AbortSignal.abort(reason)),
      (error) => error === reason
    );
    const controller = new AbortController();
    const pending = query(controller.signal);
    controller.abort(reason);
    await assert.rejects(pending, (error) => error === reason);
  }
});

test('foreign references and signatures fail before reaching the comparison', async (t) => {
  const session = await createRegistrySession(options);
  t.onTestFinished(() => session.dispose());
  const other = await createRegistrySession(options);
  t.onTestFinished(() => other.dispose());
  const view = await session.collect();
  const signature = view
    .byTagName('x-target')!
    .members.find((entry) => entry.memberName === 'run')!.signature;
  assert.ok(signature);
  const source = await expression(session, 'count');
  const foreign = await expression(other, 'count');

  await contextFor(session).read(view, async ({checker}) => {
    const compare = vi.spyOn(checker, 'isTypeAssignableTo');
    await assert.rejects(
      session.isAssignable(foreign, source),
      /different project/
    );
    await assert.rejects(
      session.isAssignable(source, foreign),
      /different project/
    );
    await assert.rejects(
      session.isAssignable(source, signature),
      /identify a type/
    );
    await assert.rejects(
      session.isAssignable(signature, source),
      /identify a type/
    );
    assert.equal(compare.mock.calls.length, 0);
  });
});

test('an overtaken comparison keeps its checker while only retained members follow the overlay', async (t) => {
  const session = await createRegistrySession({...options, retentionBound: 0});
  t.onTestFinished(() => session.dispose());
  const initial = await session.collect();
  const id = initial.byTagName('x-target')!.declarationEvidence.id;
  const stable = initial.byTagName('x-stable')!;
  const retained = await session.memberType(
    stable.declarationEvidence.id,
    'count'
  );
  const write = await session.memberWriteType(id, 'value');
  const source = await expression(session, 'count');
  assert.ok(retained && write);
  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  await contextFor(session).read(initial, async ({checker}) => {
    const compare = checker.isTypeAssignableTo.bind(checker);
    vi.spyOn(checker, 'isTypeAssignableTo').mockImplementationOnce(
      async (from, to) => {
        started.resolve();
        await resume.promise;
        return compare(from, to);
      }
    );
  });

  const pending = session.isAssignable(source, write.reference);
  try {
    await Promise.race([
      started.promise,
      pending.then(() => assert.fail('expected a pending comparison')),
    ]);
    const next = await session.update([
      {
        fileName: 'target.ts',
        text: target.replace('string | number[]', 'number'),
      },
    ]);
    assert.notEqual(next.snapshotId, initial.snapshotId);
    assert.equal(next.byTagName('x-stable'), stable);
    const current = await session.memberWriteType(id, 'value');
    const fresh = await expression(session, 'count');
    assert.ok(current);
    assert.equal(await session.isAssignable(fresh, current.reference), true);
    assert.equal(await session.isAssignable(fresh, retained.reference), true);
    await assert.rejects(
      session.isAssignable(source, current.reference),
      /snapshot/
    );
    await assert.rejects(
      session.isAssignable(fresh, write.reference),
      /snapshot/
    );
  } finally {
    resume.resolve();
  }

  assert.equal(await pending, false);
  await assert.rejects(
    session.isAssignable(source, retained.reference),
    /snapshot/
  );
});

test('lazy queries need an active scope but no enrichment or extraction', async (t) => {
  const session = await createRegistrySession({...options, eagerness: 'lazy'});
  t.onTestFinished(() => session.dispose());
  const assertIndependent = observeStandaloneQueries(session);
  const range = rangeOf('identity(items)');
  const position = () => session.getTypeAtPosition(fileName, range.start + 1);
  const call = () => session.getTypeAtRange(fileName, range);
  const unknown = {projectId: '', snapshotId: '', id: ''};
  await assert.rejects(position(), /no active scope/);
  await assert.rejects(call(), /no active scope/);
  await assert.rejects(
    session.isAssignable(unknown, unknown),
    /no active scope/
  );

  const view = await session.collectScope([fileName]);
  const helper = await position();
  const result = await call();
  assert.ok(helper && result);
  assert.equal(await session.getTypeText(helper), '<T>(value: T) => T');
  assert.equal(await session.getTypeText(result), 'number[]');
  const [template] = await session.extractTaggedTemplates(fileName);
  assert.deepEqual(template.expressions[0].range, range);
  assert.equal(await call(), result);
  assert.equal(await position(), helper);
  assert.equal(
    await session.getTypeAtRange(fileName, {...range, end: range.end - 1}),
    undefined
  );
  assert.equal(
    await session.getTypeAtPosition(fileName, text.length),
    undefined
  );
  assert.equal(
    await session.getTypeAtRange(fileName, rangeOf('missing')),
    undefined
  );
  assert.equal(
    await session.getTypeAtPosition(fileName, rangeOf('missing').start),
    undefined
  );
  assert.equal(
    await session.getTypeText(await expression(session, 'unchecked')),
    'any'
  );
  assert.equal(session.current(), view);
  for (const tag of ['x-target', 'x-stable']) {
    assert.equal(
      capabilityStatus(view.byTagName(tag)!, AnalysisCapability.semantics),
      'not-collected'
    );
  }

  assertIndependent();
});

for (const mode of ['eager', 'lazy'] as const) {
  test(`${mode} expressions retain lexical types and compare separately with getter and setter`, async (t) => {
    const lazy =
      mode === 'lazy'
        ? await createRegistrySession({...options, eagerness: mode})
        : undefined;
    const session = lazy ?? (await createRegistrySession(options));
    t.onTestFinished(() => session.dispose());
    const assertIndependent = observeStandaloneQueries(session);
    const view = lazy
      ? await lazy.collectScope([fileName])
      : await session.collect();
    const id = view.byTagName('x-target')!.declarationEvidence.id;
    const values: SemanticReference[] = [];

    for (const [value, expected] of [
      ['items', 'number[]'],
      ['[1, 2]', 'number[]'],
      ['identity(items)', 'number[]'],
      ['local', 'number[]'],
      ['input', 'string'],
    ]) {
      const source = await expression(session, value);
      assert.equal(await session.getTypeText(source), expected, value);
      values.push(source);
    }

    if (lazy) {
      await lazy.enrich([id]);
      await lazy.materializeTypes();
    }

    const record = session.current()!.byTagName('x-target')!;
    const read = await session.memberType(id, 'value');
    const write = await session.memberWriteType(id, 'value');
    assert.ok(read && write);
    assert.equal(read.text, 'number');
    assert.notEqual(read.reference, write.reference);
    for (const source of values) {
      assert.equal(await session.isAssignable(source, write.reference), true);
      assert.equal(await session.isAssignable(source, read.reference), false);
      assert.equal(
        await session.isAssignableToMember(source, record, 'value'),
        false
      );
    }

    const number = await expression(session, 'count');
    assert.equal(await session.isAssignable(number, write.reference), false);
    assert.equal(
      await session.isAssignableToMember(number, record, 'value'),
      true
    );
    assertIndependent();
  });
}
