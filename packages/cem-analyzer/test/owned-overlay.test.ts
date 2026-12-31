import assert from 'node:assert/strict';
import {test, vi, type TestContext} from 'vitest';
import {
  ModuleDetectionKind,
  type CreateSnapshotParams,
  type Snapshot,
} from 'typescript/async';
import {withAnalyzerWork, type AnalyzerWork} from '../dist/embedded.js';
import type {DiscoveryResult, SourceOverlay} from '../dist/contracts.js';
import {
  createDiscoverySession,
  type DiscoverySession,
  type LazyDiscoverySession,
} from '../dist/session/index.js';

const app = '/virtual/dashboard.ts';
const imports = "import {Extra} from './cards.js';\n";
const plain = imports + "export const selection = ['a'];";
const changed = imports + "export const selection = ['longer 💡', 'b'];";
const cards = {
  fileName: '/virtual/cards.ts',
  text: 'export class Extra extends HTMLElement {}',
};
const registered = Array.from({length: 8}, (_, i) => ({
  fileName: '/virtual/entry' + i + '.ts',
  text:
    'class Entry' +
    i +
    ' extends HTMLElement { value = 0; }\n' +
    "customElements.define('x-entry-" +
    i +
    "', Entry" +
    i +
    ');',
}));

async function open(t: TestContext, text = plain, other: SourceOverlay[] = []) {
  const sources = [...registered, cards, {fileName: app, text}, ...other];
  const session = await createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    eagerness: 'lazy',
    collectTiming: true,
    retentionBound: 1,
    compilerOptions: {moduleDetection: ModuleDetectionKind.Legacy},
    rootFiles: sources
      .filter(
        (file) =>
          !file.fileName.endsWith('.d.ts') &&
          !file.fileName.endsWith('/optional.ts')
      )
      .map((file) => file.fileName),
    files: sources,
  });
  t.onTestFinished(() => session.dispose());
  const view = await session.collectScope([app]);
  assert.ok(view.components.length >= registered.length);
  return {session, view};
}

function registrations(view: DiscoveryResult) {
  return view.components.map(({declarationEvidence, registrations}) => ({
    declarationEvidence,
    registrations,
  }));
}

async function edit(session: LazyDiscoverySession, text: string) {
  const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
  await session.resetTimingInfo();
  const view = await withAnalyzerWork(work, () =>
    session.update([{fileName: app, text}])
  );
  const {totals} = await session.getTimingInfo();
  return {view, counts: work.counts, transfers: totals.sourceFilesFetched};
}

test('a lazy owned project retains indexed registrations across independent array edits', async (t) => {
  const {session, view} = await open(t);
  const old = registrations(view);
  let snapshotId = view.snapshotId;
  const entry = view.components[0].declarationEvidence.id;
  const before = await session.enrich([entry]);
  const initial = await session.getMemberType(entry, 'value');
  assert.equal(initial?.text, 'number');

  for (const text of [changed, plain]) {
    const next = await edit(session, text);
    const fresh = await open(t, text);
    assert.deepEqual(registrations(next.view), registrations(fresh.view));
    assert.deepEqual(next.view.issues, fresh.view.issues);
    assert.notEqual(next.view.snapshotId, snapshotId);
    snapshotId = next.view.snapshotId;
    assert.equal(next.view.components[0], before.components[0]);
    assert.deepEqual(next.view.overlayFiles, [app]);
    const value = await session.getMemberType(entry, 'value');
    assert.equal(value?.reference.snapshotId, next.view.snapshotId);
    await fresh.session.enrich([entry]);
    assert.equal(
      value?.text,
      (await fresh.session.getMemberType(entry, 'value'))?.text
    );
    assert.deepEqual(registrations(view), old);
    assert.ok(
      next.transfers < registered.length,
      'transferred every registration'
    );
    assert.equal(next.counts.indexFiles, 0);
    assert.equal(next.counts.registrationChecks, 0);
  }

  const dependency = registered[0];
  const next = await session.update([
    {...dependency, text: dependency.text.replace('= 0', "= 'new'")},
  ]);
  assert.notEqual(next.components[0], before.components[0]);
  await session.enrich([entry]);
  assert.equal((await session.getMemberType(entry, 'value'))?.text, 'string');
  assert.equal(initial?.text, 'number');
});

for (const [name, before, after] of [
  [
    'a tag becomes static',
    imports + 'const tag = readTag(); customElements.define(tag, Extra);',
    imports + "const tag = 'x-extra'; customElements.define(tag, Extra);",
  ],
  [
    'an existing nested call starts registering a class',
    imports +
      'export const selection = [customElements.define(readTag(), Extra)];',
    imports +
      "export const selection = [customElements.define('x-extra', Extra)];",
  ],
  [
    'an unknown call enters an initializer',
    plain,
    imports + "export const selection = [register('x-foreign', Extra)];",
  ],
  [
    'a nested constructor enters an initializer',
    plain,
    imports + 'export const selection = [new Extra()];',
  ],
  [
    'a registration appears inside an initializer',
    plain,
    imports +
      "export const selection = [customElements.define('x-extra', Extra)];",
  ],
  [
    'a registration disappears',
    imports +
      "export const selection = [customElements.define('x-old', Extra)];",
    plain,
  ],
  [
    'a global tag map appears',
    plain,
    plain +
      " declare global { interface HTMLElementTagNameMap { 'x-extra': Extra } }",
  ],
  [
    'an import starts resolving',
    plain + " import './new.js';",
    plain + " import './entry0.js';",
  ],
]) {
  test('ordinary reconciliation when ' + name, async (t) => {
    const {session, view} = await open(t, before);
    const original = registrations(view);
    const next = await edit(session, after);
    const fresh = await open(t, after);
    assert.deepEqual(registrations(next.view), registrations(fresh.view));
    assert.deepEqual(next.view.issues, fresh.view.issues);
    assert.deepEqual(registrations(view), original);
    assert.ok(next.counts.indexFiles);
    if (after.includes('x-extra')) {
      assert.ok(
        next.view.components.some(
          (item) => item.declaration.tagName === 'x-extra'
        )
      );
    }
    const restored = await session.removeOverlays([app]);
    assert.deepEqual(registrations(restored), original);
    assert.deepEqual(restored.issues, view.issues);
  });
}

test('a top-level value in a global script cannot authorize local reuse', async (t) => {
  const other = [
    {
      fileName: '/virtual/register.ts',
      text: "class DashboardWidget extends Base {} customElements.define('x-widget', DashboardWidget);",
    },
  ];
  const {session} = await open(t, 'const Base = Object;', other);
  const text = 'const Base = HTMLElement;';
  const next = await edit(session, text);
  const fresh = await open(t, text, other);
  assert.deepEqual(registrations(next.view), registrations(fresh.view));
  assert.ok(next.counts.indexFiles);
});

test('an unchanged registration reads a changed export from the edited module', async (t) => {
  const other = [
    {
      fileName: '/virtual/register.ts',
      text:
        imports +
        "import {selection} from './dashboard.js'; customElements.define(selection, Extra);",
    },
  ];
  const {session} = await open(t, plain, other);
  const after = imports + "export const selection = 'x-extra';";
  const next = await edit(session, after);
  const fresh = await open(t, after, other);
  assert.deepEqual(registrations(next.view), registrations(fresh.view));
  assert.ok(next.counts.indexFiles);
});

test('a reference outside the registration graph can consume a changed export', async (t) => {
  const other = [
    {
      fileName: '/virtual/reference.ts',
      text: '/// <reference path="./global.d.ts" />\nexport {};',
    },
    {
      fileName: '/virtual/global.d.ts',
      text: "import {selection} from './dashboard.js'; declare global { interface HTMLElement { choices: typeof selection; } }",
    },
  ];
  const {session} = await open(t, plain, other);
  const next = await edit(session, changed);
  assert.ok(next.counts.indexFiles);
});

function current(session: DiscoverySession) {
  return (session as unknown as {state: {snapshot: Snapshot}}).state.snapshot;
}

test('a no-op native update leaves the parent usable during fresh construction', async (t) => {
  const {session} = await open(t);
  const base = current(session);
  const sdk: {update(params: CreateSnapshotParams): Promise<Snapshot>} = base;
  const native = sdk.update.bind(sdk);
  const update = vi
    .spyOn(sdk, 'update')
    .mockImplementationOnce(async (params) =>
      params.ensurePrograms ? base : native(params)
    );
  const next = await edit(session, changed);
  assert.ok(update.mock.calls[0][0].ensurePrograms);
  assert.notEqual(current(session), base);
  assert.equal(base.isDisposed(), false);
  assert.ok(next.counts.indexFiles);
  assert.deepEqual(
    registrations(next.view),
    registrations((await open(t, changed)).view)
  );
});

test('a stale SDK layer is retired and the requested text is checked on a fresh program', async (t) => {
  const {session} = await open(t);
  const base = current(session);
  const sdk: {update(params: CreateSnapshotParams): Promise<Snapshot>} = base;
  const native = sdk.update.bind(sdk);
  let invalid: Snapshot | undefined;
  vi.spyOn(sdk, 'update').mockImplementationOnce(async (params) => {
    assert.ok(params.ensurePrograms);
    invalid = await native({
      ...params,
      fileSystem: {
        kind: 'layer',
        files: {[app]: 'export const selection = 123;'},
      },
    });
    return invalid;
  });
  const next = await edit(session, changed);
  assert.ok(invalid?.isDisposed());
  assert.equal(base.isDisposed(), false);
  assert.ok(next.counts.indexFiles);
  const expression = await session.getTypeAtPosition(
    app,
    changed.indexOf('longer')
  );
  assert.ok(expression);
  assert.match(await session.getTypeText(expression), /longer|string/);
});

test('removing the last import really prunes the non-configured source', async (t) => {
  const other = [
    {
      fileName: '/virtual/optional.ts',
      text: "class ExtraCard extends HTMLElement {} customElements.define('x-optional',ExtraCard);",
    },
  ];
  const {session, view} = await open(
    t,
    "import './optional.js';\n" + plain,
    other
  );
  const tag = (result: DiscoveryResult) =>
    result.components.find((item) => item.declaration.tagName === 'x-optional');
  assert.ok(tag(view));
  const next = await edit(session, plain);
  const fresh = await open(t, plain, other);
  assert.equal(tag(next.view), undefined);
  assert.equal(session.isProjectSourceFile(other[0].fileName), false);
  assert.deepEqual(registrations(next.view), registrations(fresh.view));
  assert.ok(tag(view));
});

for (const continued of [false, true]) {
  test(
    'a repeated native no-op cannot publish or dispose its parent, continued=' +
      continued,
    async (t) => {
      const {session} = await open(t);
      if (continued) await edit(session, changed);
      const parent = current(session);
      const view = await session.collect();
      const sdk: {update(params: CreateSnapshotParams): Promise<Snapshot>} =
        parent;
      const update = vi.spyOn(sdk, 'update').mockResolvedValue(parent);
      const value = continued ? plain : changed;
      await assert.rejects(
        edit(session, value),
        /independent discovery snapshot/
      );
      assert.equal(update.mock.calls.length, 2);
      assert.equal(current(session), parent);
      assert.equal(parent.isDisposed(), false);
      assert.equal(await session.collect(), view);
      update.mockRestore();
      const next = await edit(session, value);
      assert.notEqual(next.view.snapshotId, view.snapshotId);
    }
  );
}

test('type imports in JavaScript documentation are incoming edges too', async (t) => {
  const other = [
    {
      fileName: '/virtual/bridge.js',
      text: "/** @type {typeof import('./dashboard.js').selection} */ var choice;",
    },
  ];
  const {session} = await open(t, plain, other);
  const next = await edit(session, changed);
  assert.ok(next.counts.indexFiles);
});

test('a literal change keeps all configured roots and needs one native update', async (t) => {
  const {session, view} = await open(t, "export const selection = 'a';");
  const parent = current(session);
  const sdk: {update(params: CreateSnapshotParams): Promise<Snapshot>} = parent;
  const native = sdk.update.bind(sdk);
  const update = vi.spyOn(sdk, 'update');
  const text = "export const selection = 'a much longer 💡';";
  let successor: Snapshot | undefined;
  update.mockImplementationOnce(async (params) => {
    successor = await native(params);
    return successor;
  });
  const result = await edit(session, text);
  assert.equal(update.mock.calls.length, 1);
  assert.ok(update.mock.calls[0][0].ensurePrograms);
  assert.equal(current(session), successor);
  assert.ok(successor && !successor.isDisposed());
  assert.equal(parent.isDisposed(), false);
  assert.equal(result.counts.indexFiles, 0);
  assert.equal(result.counts.registrationChecks, 0);
  assert.notEqual(result.view.snapshotId, view.snapshotId);
  assert.equal(result.view.components.length, registered.length);
  assert.deepEqual(
    registrations(result.view),
    registrations((await open(t, text)).view)
  );
  assert.deepEqual(registrations(view), registrations(result.view));
});

test('abort after the native update retires only the unpublished candidate and allows retry', async (t) => {
  const {session} = await open(t);
  const parent = current(session);
  const original = await session.collect();
  const sdk: {update(params: CreateSnapshotParams): Promise<Snapshot>} = parent;
  const native = sdk.update.bind(sdk);
  const controller = new AbortController();
  const reason = new Error('cancel during candidate verification');
  let candidate: Snapshot | undefined;
  vi.spyOn(sdk, 'update').mockImplementationOnce(async (params) => {
    assert.ok(params.ensurePrograms);
    candidate = await native(params);
    controller.abort(reason);
    return candidate;
  });
  await assert.rejects(
    session.update([{fileName: app, text: changed}], {
      signal: controller.signal,
    }),
    (error) => error === reason
  );
  assert.ok(candidate && candidate !== parent && candidate.isDisposed());
  assert.equal(current(session), parent);
  assert.equal(parent.isDisposed(), false);
  assert.equal(await session.collect(), original);
  assert.notEqual(
    (await edit(session, changed)).view.snapshotId,
    original.snapshotId
  );
});

for (const enriched of [false, true]) {
  test(
    'an import can move an alias between two registered classes, enriched=' +
      enriched,
    async (t) => {
      const owners = ['a', 'b'].map((key) => ({
        fileName: '/virtual/' + key + '.ts',
        text:
          "export class Card extends HTMLElement { value = '" +
          key +
          "'; } customElements.define('x-" +
          key +
          "',Card);",
      }));
      const register = (key: string) =>
        "import {Card} from './" +
        key +
        ".js'; customElements.define('x-alias',Card);";
      const hydrate = (session: LazyDiscoverySession, view: DiscoveryResult) =>
        enriched
          ? session.enrich(view.components.map((c) => c.declarationEvidence.id))
          : Promise.resolve(view);
      const {session, view} = await open(t, register('a'), owners);
      const initial = await hydrate(session, view);
      const original = structuredClone(registrations(initial));
      for (const owner of ['b', 'a']) {
        const text = register(owner);
        const next = await edit(session, text);
        const fresh = await open(t, text, owners);
        assert.deepEqual(registrations(next.view), registrations(fresh.view));
        const actual = await hydrate(session, next.view);
        const expected = await hydrate(fresh.session, fresh.view);
        assert.deepEqual(registrations(actual), registrations(expected));
        assert.deepEqual(
          actual.components
            .filter((c) => c.registrations.some((r) => r.tagName === 'x-alias'))
            .map((c) => c.declarationEvidence.fileName),
          ['/virtual/' + owner + '.ts']
        );
        assert.deepEqual(
          actual.components.map((c) => c.declaration.members),
          expected.components.map((c) => c.declaration.members)
        );
        assert.deepEqual(registrations(initial), original);
        assert.equal(actual.components[0], initial.components[0]);
      }
    }
  );
}

test('an eager rebuild cannot publish or dispose its parent on a native no-op', async (t) => {
  const session = await createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    eagerness: 'eager',
    rootFiles: [app, cards.fileName],
    files: [cards, {fileName: app, text: plain}],
  });
  t.onTestFinished(() => session.dispose());
  const parent = current(session);
  const old = await session.collect();
  const sdk: {update(params: CreateSnapshotParams): Promise<Snapshot>} = parent;
  const update = vi.spyOn(sdk, 'update').mockResolvedValueOnce(parent);
  const changes = [{fileName: app, text: changed}];
  await assert.rejects(
    session.update(changes),
    /independent discovery snapshot/
  );
  assert.equal(update.mock.calls.length, 1);
  assert.ok(update.mock.calls[0][0].createPrograms);
  assert.equal(current(session), parent);
  assert.equal(parent.isDisposed(), false);
  assert.equal(await session.collect(), old);
  assert.notEqual((await session.update(changes)).snapshotId, old.snapshotId);
});

test('empty updates and a restored independent virtual overlay retain registrations', async (t) => {
  const {session, view} = await open(t);
  const entry = view.components[0].declarationEvidence.id;
  const warm = await session.enrich([entry]);
  for (const run of [
    () => session.update([]),
    () => session.update([{fileName: app, text: changed}]),
    () => session.removeOverlays([app]),
  ]) {
    const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
    const next = await withAnalyzerWork(work, run);
    assert.equal(next.components[0], warm.components[0]);
    assert.equal(work.counts.indexFiles, 0, JSON.stringify(work.counts));
    assert.ok(
      work.counts.sourceLookups! < registered.length,
      JSON.stringify(work.counts)
    );
    assert.ok(
      work.counts.metadataChecks! < registered.length,
      JSON.stringify(work.counts)
    );
  }
  assert.deepEqual((await session.collect()).overlayFiles, []);
});

for (const size of [10, 500]) {
  test(
    'growing the virtual scope preserves an independent index beside ' +
      size +
      ' sources',
    async (t) => {
      const extra = Array.from({length: size}, (_, i) => ({
        fileName: '/virtual/independent' + i + '.ts',
        text: 'export const choice=1;',
      }));
      const {session, view} = await open(t, plain, extra);
      const id = view.components[0].declarationEvidence.id;
      const warm = await session.enrich([id]);
      const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
      const scope = await withAnalyzerWork(work, () =>
        session.collectScope([extra[0].fileName])
      );
      assert.equal(scope.components[0], warm.components[0]);
      assert.equal(work.counts.indexFiles, 0);
      assert.equal(work.counts.strategyFiles, 0);
      const next = await edit(session, changed);
      assert.equal(next.counts.indexFiles, 0);
      assert.ok(next.counts.sourceLookups! <= 16, JSON.stringify(next.counts));
      assert.ok(next.counts.metadataChecks! <= 8, JSON.stringify(next.counts));
      const fresh = await open(t, changed, extra);
      const full = await fresh.session.collectScope([extra[0].fileName]);
      assert.deepEqual(registrations(next.view), registrations(full));
    }
  );
}

test('eager independent edits retain registrations and match a fresh session', async (t) => {
  async function eager(text: string) {
    const files = [...registered, cards, {fileName: app, text}];
    const session = await createDiscoverySession({
      mode: 'standalone',
      eagerness: 'eager',
      currentDirectory: '/virtual',
      files,
      rootFiles: files.map((f) => f.fileName),
    });
    t.onTestFinished(() => session.dispose());
    return session;
  }
  const session = await eager(plain);
  const old = await session.collect();
  const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
  const next = await withAnalyzerWork(work, () =>
    session.update([{fileName: app, text: changed}])
  );
  const fresh = await eager(changed);
  assert.deepEqual(registrations(next), registrations(await fresh.collect()));
  assert.equal(next.components.length, registered.length);
  assert.ok(next.components.every((item, i) => item === old.components[i]));
  assert.equal(work.counts.classCollections, 0);
});
