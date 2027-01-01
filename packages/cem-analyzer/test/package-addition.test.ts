import assert from 'node:assert/strict';
import {readFileSync, unlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, sep} from 'node:path';
import {API} from 'typescript/async';
import {createFileSystemLayer} from 'typescript/fs';
import {afterAll, beforeAll, describe, test, vi} from 'vitest';
import {createTemporaryProject} from '../../../tests/project-builder.js';
import {
  createEmbeddedDiscovery,
  ProjectContext,
  withAnalyzerWork,
  type AnalyzerWork,
} from '../dist/embedded.js';
import {
  createDiscoverySession,
  type DiscoveryResult,
  type LazyDiscoverySession,
} from '../dist/index.js';
import {RegistrationIndex} from '../dist/registry/registration-index.js';
import {ComponentCollector} from '../dist/semantics/collector.js';

type Project = ReturnType<typeof createTemporaryProject>;

function install({write}: Project, name: string, prefix: string, size: number) {
  const dir = 'node_modules/' + name + '/';
  write(
    dir + 'package.json',
    JSON.stringify({
      name,
      version: '1.0.0',
      type: 'module',
      customElements: './custom-elements.json',
      exports: {
        '.': {types: './index.d.ts', default: './index.js'},
        './alternate': {types: './alternate.d.ts', default: './alternate.js'},
      },
    })
  );
  write(
    dir + 'custom-elements.json',
    JSON.stringify({schemaVersion: '1.0.0', modules: []})
  );
  const alternate = 'export {' + prefix + "0 as Secondary} from './0.js';";
  write(dir + 'alternate.d.ts', alternate);
  write(dir + 'alternate.js', alternate);
  const exports = [];
  // Keep the 1,000 component control below the installed declaration limit.
  for (let i = 0; i < size; i += 5) {
    const declarations = [],
      implementations = [],
      tags = [];
    for (let n = i; n < Math.min(size, i + 5); n++) {
      const id = prefix + n;
      declarations.push(
        'export declare class ' + id + ' extends HTMLElement {count:number}'
      );
      implementations.push(
        'export class ' +
          id +
          ' extends HTMLElement {static properties={count:{attribute:"item-count"}}}'
      );
      tags.push("'x-" + id.toLowerCase() + "':" + id);
    }
    declarations.push(
      'declare global { interface HTMLElementTagNameMap {' +
        tags.join(';') +
        '} }'
    );
    write(dir + i + '.d.ts', declarations.join('\n'));
    write(dir + i + '.js', implementations.join('\n'));
    exports.push("export * from './" + i + ".js';");
  }
  exports.push(
    'export {' + prefix + '0 as Featured' + prefix + "} from './0.js';"
  );
  write(dir + 'index.d.ts', exports.join('\n'));
  write(dir + 'index.js', exports.join('\n'));
}

const controls = ['x-card0', 'x-card5'];
const tags = [...controls, 'x-button0'];
function record(view: DiscoveryResult, tag: string) {
  const item = view.components.find((c) => c.declaration.tagName === tag);
  assert.ok(item, tag);
  return item;
}

async function enrich(session: LazyDiscoverySession, names: string[]) {
  const view = await session.collect();
  return session.enrich(
    names.map((name) => record(view, name).declarationEvidence.id)
  );
}

async function results(session: LazyDiscoverySession, names = tags) {
  const view = await enrich(session, names);
  const types = [];
  for (const name of names) {
    const id = record(view, name).declarationEvidence.id;
    types.push((await session.getMemberType(id, 'count'))?.text);
  }
  return {
    records: JSON.stringify(view.components, (key, value) =>
      key === 'snapshotId' || value === view.project.id ? undefined : value
    ),
    aliases: record(view, controls[0]).consumerProvenance?.map(
      (item) => item.exportName
    ),
    importers: view.observedImporters,
    metadata: view.metadataFiles?.slice().sort(),
    resolutions: view.resolutionFiles?.slice().sort(),
    directories: view.lookupDirectories?.slice().sort(),
    issues: view.issues,
    types,
  };
}

async function addition(project: Project, size: number) {
  const {root, write} = project;
  install(project, 'cards', 'Card', size + 2);
  install(project, 'buttons', 'Button', 1);
  const config = write(
    'tsconfig.json',
    JSON.stringify({
      files: ['app.ts'],
      compilerOptions: {
        types: [],
        module: 'esnext',
        moduleResolution: 'bundler',
      },
    })
  );
  const previousText = "import 'cards';";
  const entry = write('app.ts', previousText);
  const text = "import 'buttons';\n" + previousText;
  const api = new API({cwd: root, runExternalCode: false});
  async function acquire(content: string) {
    const snapshot = await api.createSnapshot({
      fileSystem: createFileSystemLayer([[entry, content]]),
      openProjects: [config],
      openFiles: [entry],
      ensurePrograms: true,
    });
    const current = snapshot.getConfiguredProject(config);
    assert.ok(current);
    return {snapshot, project: current, scope: [entry]};
  }
  async function open(content: string) {
    const context = new ProjectContext(api, 0, await acquire(content));
    const session = await createEmbeddedDiscovery(
      {
        mode: 'consumer',
        configFileName: config,
        currentDirectory: root,
        eagerness: 'lazy',
      },
      context
    );
    return {context, session};
  }
  const {context, session} = await open(previousText);
  try {
    const before = await enrich(session, controls);
    assert.equal(before.components.length, size + 2);
    if (size === 10) {
      const owner = new AbortController();
      await assert.rejects(
        context.refresh(
          async () => ({
            ...(await acquire(text)),
            documentEdit: {
              fileName: entry,
              baseSnapshotId: before.snapshotId,
              previousText,
              text,
              observation: owner.signal,
            },
            assertCurrent() {
              owner.signal.throwIfAborted();
            },
            async validate() {
              owner.abort();
            },
          }),
          {observedEdit: true}
        ),
        {name: 'AbortError'}
      );
      assert.equal(await session.collect(), before);
      assert.ok(
        !before.metadataFiles?.some((file) => file.includes('/buttons/'))
      );
    }
    const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
    const rootPrefix = join(root, 'node_modules', 'cards') + sep;
    const existing = (file: string | {uri: string}) =>
      (typeof file === 'string' ? file : fileURLToPath(file.uri)).startsWith(
        rootPrefix
      );
    const index = vi.spyOn(RegistrationIndex.prototype, 'read');
    const classes = vi.spyOn(ComponentCollector.prototype, 'collectClass');
    const parse = vi.spyOn(api, 'createSourceFile');
    const next = await acquire(text);
    const reads = vi.spyOn(next.project.program, 'getSourceFile');
    const metadata = vi.spyOn(next.project.program, 'getSourceFileMetadata');
    function retained(view: DiscoveryResult) {
      return controls.filter((tag) => record(before, tag) === record(view, tag))
        .length;
    }
    const atPublication = await withAnalyzerWork(work, async () => {
      await context.refresh(
        async () => ({
          ...next,
          documentEdit: {
            fileName: entry,
            baseSnapshotId: before.snapshotId,
            previousText,
            text,
            observation: new AbortController().signal,
          },
          assertCurrent() {},
          async validate() {},
        }),
        {observedEdit: true}
      );
      const atPublication = retained(await session.collect());
      const first = await enrich(session, ['x-button0']);
      const id = record(first, 'x-button0').declarationEvidence.id;
      assert.equal((await session.getMemberType(id, 'count'))?.text, 'number');
      return atPublication;
    });
    assert.ok(
      work.decisions.includes('independent-package'),
      work.decisions.join(',')
    );
    const after = await session.collect();
    const metrics = {
      atPublication,
      retained: retained(after),
      indexed: index.mock.calls.flatMap(([input]) =>
        input.sourceFiles.filter((f) => existing(f.fileName))
      ).length,
      collected: classes.mock.calls.filter(([target]) =>
        existing(target.declarationEvidence.fileName)
      ).length,
      parsed: parse.mock.calls.filter(([path]) => existing(path)).length,
      queries: reads.mock.calls.filter(([path]) => existing(path)).length,
      metadata: metadata.mock.calls.filter(([path]) => existing(path)).length,
      artifactChecks: work.counts.artifactChecks,
      framework: work.counts.strategyFiles,
    };
    vi.restoreAllMocks();
    const current = await results(session);
    async function compareFresh(content = text) {
      const fresh = await open(content);
      try {
        return await results(
          fresh.session,
          content === previousText ? controls : tags
        );
      } finally {
        await fresh.context.dispose();
      }
    }
    const expected = await compareFresh();
    if (size === 10) {
      const undone = await compareFresh(previousText);
      const alternate = "import 'buttons/alternate';\n";
      const both = alternate + text;
      const second = alternate + previousText;
      let from = text;
      for (const content of [
        previousText,
        text,
        previousText,
        text,
        both,
        second,
        previousText,
        second,
        both,
        text,
      ]) {
        const base = await session.collect();
        const trace: AnalyzerWork = {counts: {}, paths: [], decisions: []};
        await withAnalyzerWork(trace, async () => {
          await context.refresh(
            async () => ({
              ...(await acquire(content)),
              documentEdit: {
                fileName: entry,
                baseSnapshotId: base.snapshotId,
                previousText: from,
                text: content,
                observation: new AbortController().signal,
              },
              assertCurrent() {},
              async validate() {},
            }),
            {observedEdit: true}
          );
        });
        const result = await session.collect();
        if (
          (from === text && content === previousText) ||
          (from === previousText && content === text)
        ) {
          assert.equal(retained(result), 2, trace.decisions.join(','));
          assert.equal(trace.counts.dependencyParses, content === text ? 2 : 0);
        }
        const oracle =
          content === previousText
            ? undone
            : content === text
              ? expected
              : await compareFresh(content);
        assert.deepEqual(
          await results(session, content === previousText ? controls : tags),
          oracle
        );
        from = content;
      }
    }
    const declaration = 'node_modules/cards/0.d.ts';
    const contents = readFileSync(join(root, declaration), 'utf8');
    write(declaration, contents.replace('count:number', 'count:string'));
    await context.refresh(() => acquire(text));
    const updated = await results(session);
    return {
      metrics,
      current,
      expected,
      rootPrefix,
      updated,
      freshUpdated: await compareFresh(),
    };
  } finally {
    await context.dispose();
    await api.close();
  }
}

for (const size of [10, 500, 1000]) {
  describe(
    'adding an independent package beside ' + size + ' unrelated components',
    () => {
      let output: Awaited<ReturnType<typeof addition>>;
      let project: Project;
      beforeAll(async () => {
        project = createTemporaryProject();
        output = await addition(project, size);
      });
      afterAll(() => project.dispose());
      test('matches fresh discovery through the first member query', () => {
        assert.deepEqual(output.current, output.expected);
        assert.ok(output.current.aliases?.includes('FeaturedCard'));
        assert.deepEqual(output.current.types, ['number', 'number', 'number']);
        assert.ok(
          output.current.metadata?.includes(output.rootPrefix + '0.js')
        );
      });
      test('observes changes to the first package after adding the second', () => {
        assert.deepEqual(output.updated, output.freshUpdated);
        assert.deepEqual(output.updated.types, ['string', 'number', 'number']);
        assert.throws(
          () => assert.deepEqual(output.current, output.freshUpdated),
          assert.AssertionError
        );
      });
      test('keeps unrelated work bounded', () => {
        const {artifactChecks, framework, ...unrelated} = output.metrics;
        assert.deepEqual(unrelated, {
          atPublication: 2,
          retained: 2,
          indexed: 0,
          collected: 0,
          parsed: 0,
          queries: 0,
          metadata: 0,
        });
        // Only the two added modules and the consumer participate in both passes.
        assert.ok(framework !== undefined && framework <= 6);
        assert.ok(artifactChecks !== undefined && artifactChecks <= 16);
      });
    }
  );
}

test('empty refresh checks replaced, missing and repaired declarations against fresh discovery', async (t) => {
  const project = createTemporaryProject();
  t.onTestFinished(() => project.dispose());
  const {root, write} = project;
  install(project, 'cards', 'Card', 10);
  install(project, 'buttons', 'Button', 1);
  const entry = write('app.ts', "import 'cards';import 'buttons';");
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      files: ['app.ts'],
      compilerOptions: {
        types: [],
        module: 'esnext',
        moduleResolution: 'bundler',
      },
    })
  );
  async function open() {
    const session = await createDiscoverySession({
      mode: 'consumer',
      configFileName,
      currentDirectory: root,
      eagerness: 'lazy',
    });
    await session.collectScope([entry]);
    return session;
  }
  const session = await open();
  t.onTestFinished(() => session.dispose());
  const original = await results(session);
  const warm = await session.collect();
  const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
  const next = await withAnalyzerWork(work, () => session.update([]));
  assert.equal(record(next, controls[0]), record(warm, controls[0]));
  assert.equal(work.counts.indexFiles, 0);
  assert.equal(work.counts.dependencyParses, 0);
  assert.equal(work.counts.strategyFiles, 0);
  const path = 'node_modules/buttons/0.d.ts';
  const file = join(root, path);
  const initial = readFileSync(file, 'utf8');
  for (const contents of [
    initial.replace('count:number', 'count:string'),
    undefined,
    initial,
  ]) {
    if (contents === undefined) unlinkSync(file);
    else write(path, contents);
    await session.update([]);
    const fresh = await open();
    try {
      const names = contents === undefined ? controls : tags;
      const current = await results(session, names);
      assert.deepEqual(current, await results(fresh, names));
      if (contents === initial) assert.deepEqual(current, original);
      else assert.notDeepEqual(current.types, original.types);
    } finally {
      await fresh.dispose();
    }
  }

  const js = 'node_modules/buttons/0.js';
  const runtime = readFileSync(join(root, js), 'utf8');
  const manifest = 'node_modules/buttons/package.json';
  const pkg = JSON.parse(readFileSync(join(root, manifest), 'utf8')) as {
    exports: Record<string, unknown>;
  };
  const redirected = JSON.stringify({
    ...pkg,
    exports: {'.': pkg.exports['./alternate']},
  });
  for (const [name, value] of [
    [js, runtime.replace('item-count', 'new-count')],
    [js, runtime],
    [manifest, redirected],
    [manifest, JSON.stringify(pkg)],
  ]) {
    write(name, value);
    const refresh: AnalyzerWork = {counts: {}, paths: [], decisions: []};
    await withAnalyzerWork(refresh, () => session.update([]));
    const fresh = await open();
    try {
      const current = await results(session);
      assert.deepEqual(current, await results(fresh));
      if (name === js) assert.ok(refresh.counts.dependencyParses! > 0);
      if (value === redirected)
        assert.ok(current.records.includes('Secondary'));
    } finally {
      await fresh.dispose();
    }
  }
  // The disk version changed while the consumer had an active overlay.
  await session.update([
    {
      fileName: entry,
      text: "import 'cards';import 'buttons';export const x = 1;",
    },
  ]);
  write('app.ts', "import 'cards';");
  await session.removeOverlays([entry]);
  const fresh = await open();
  try {
    assert.deepEqual(
      await results(session, controls),
      await results(fresh, controls)
    );
    assert.ok(
      !(await session.collect()).components.some(
        (item) => item.declaration.tagName === 'x-button0'
      )
    );
  } finally {
    await fresh.dispose();
  }
});
