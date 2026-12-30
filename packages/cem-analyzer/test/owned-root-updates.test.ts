import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  createDiscoverySession,
  type DiscoveryResult,
  type DiscoverySession,
  type LazyDiscoverySession,
} from '../dist/index.js';
import {snapshotState} from './snapshot-state.js';

function topology(session: DiscoverySession) {
  const state = snapshotState(session);
  const full = state.indexGraph ?? state.graph;
  return {
    roots: state.project.program.getRootFileNames(),
    scoped: state.graph.modules.map((m) => m.fileName),
    modules: full.modules.map((m) => m.fileName),
    unresolved: full.unresolvedModules,
  };
}

const tags = (result: DiscoveryResult) =>
  result.components.map((c) => c.declaration.tagName).sort();

const app = {fileName: '/virtual/app.ts', text: "import './chain.js';"};
const chain = {fileName: '/virtual/chain.ts', text: "import './late.js';"};
const other = {fileName: '/virtual/other.ts', text: "import './extra.js';"};
const extra = {
  fileName: '/virtual/extra.ts',
  text: `export class Extra extends HTMLElement {}
    customElements.define('x-extra', Extra);`,
};
const late = {
  fileName: '/virtual/late.ts',
  text: `export class Late extends HTMLElement { count = 1; }
    customElements.define('x-late', Late);`,
};
const detached = {...app, text: 'export {};'};

function comparable(result: DiscoveryResult) {
  return result.components
    .map((c) => [
      c.declarationEvidence,
      c.declaration,
      c.registrations,
      c.consumerProvenance,
      c.analysis,
    ])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

for (const eagerness of ['eager', 'lazy'] as const) {
  test(
    eagerness +
      ' discoveries agree across new targets, loss of reachability and overlay removal',
    async (t) => {
      const config = {
        mode: 'standalone' as const,
        currentDirectory: '/virtual',
        eagerness,
        // Keep the retained subtree first so reattaching a dependency also
        // has the same root order as a brand-new eager program.
        rootFiles: [other.fileName, app.fileName],
        files: [app, chain, other, extra],
      };
      const read = async (session: DiscoverySession) => {
        if (eagerness === 'eager') return session.collect();
        const lazy = session as LazyDiscoverySession;
        const result = await lazy.collectScope([app.fileName]);
        return lazy.enrich(
          result.components.map((c) => c.declarationEvidence.id)
        );
      };
      const session = await createDiscoverySession(config);
      t.onTestFinished(() => session.dispose());

      async function compare(
        entry: typeof app,
        present: boolean,
        update?: DiscoveryResult
      ) {
        const published = update && topology(session);
        const current = await read(session);
        const fresh = await createDiscoverySession({
          ...config,
          files: [entry, chain, other, extra, ...(present ? [late] : [])],
        });
        try {
          const expected = await read(fresh);
          assert.deepEqual(comparable(current), comparable(expected));
          assert.deepEqual(current.issues, expected.issues);
          assert.deepEqual(topology(session), topology(fresh));
          if (update) {
            assert.deepEqual(tags(update), tags(expected));
            assert.deepEqual(update.issues, expected.issues);
            assert.deepEqual(published, topology(fresh));
          }
        } finally {
          await fresh.dispose();
        }
        const reachable = entry === app;
        assert.equal(
          topology(session).modules.includes(chain.fileName),
          reachable
        );
        assert.equal(
          topology(session).modules.includes(late.fileName),
          reachable && present
        );
        assert.deepEqual(
          tags(current),
          reachable && present ? ['x-extra', 'x-late'] : ['x-extra']
        );
        const missing = current.issues.filter(
          (i) => i.code === 'unresolved-module'
        );
        assert.equal(missing.length, reachable && !present ? 1 : 0);
        if (missing.length) assert.match(missing[0].message, /\.\/late\.js/);
        return current;
      }
      const initial = await compare(app, false);
      const loaded = await compare(app, true, await session.update([late]));
      assert.equal(
        loaded.components.find((c) => c.declaration.tagName === 'x-extra'),
        initial.components[0]
      );
      const record = loaded.components.find(
        (c) => c.declaration.tagName === 'x-late'
      )!;
      const count =
        eagerness === 'lazy'
          ? (
              await (session as LazyDiscoverySession).getMemberType(
                record.declarationEvidence.id,
                'count'
              )
            )?.reference
          : record.members.find((m) => m.memberName === 'count')?.type;
      assert.ok(count);
      assert.equal(await session.getTypeText(count), 'number');

      await compare(detached, true, await session.update([detached]));
      await assert.rejects(
        session.getTypeText(count),
        /different project or snapshot/
      );
      await compare(app, true, await session.update([app]));
      await compare(app, false, await session.removeOverlays([late.fileName]));
      assert.equal(record.declaration.tagName, 'x-late');
    }
  );
}
