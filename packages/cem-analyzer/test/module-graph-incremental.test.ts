import assert from 'node:assert/strict';
import {test} from 'vitest';

import dedent from 'ts-dedent';
import {ScriptTarget} from 'typescript/ast';
import {createFileSystemLayer} from 'typescript/fs';
import {
  API,
  ModuleKind,
  ModuleResolutionKind,
  type Project,
  type RawCompilerOptions,
  type Snapshot,
} from 'typescript/async';

import {
  buildModuleGraph,
  type ModuleGraph,
  type ProjectSnapshot,
} from '../dist/graph/index.js';

type BuiltGraph = ProjectSnapshot & {graph: ModuleGraph};

const consumerFileName = '/virtual/consumer.ts';
const componentFileName = '/virtual/component.js';
const consumerSource = "import './component.js';\n";
const componentSource = dedent`
  export class AddedElement extends HTMLElement {
    count = 0;
  }
  customElements.define('x-added', AddedElement);
`;
const compilerOptions: RawCompilerOptions = {
  strict: true,
  target: ScriptTarget.ESNext,
  module: ModuleKind.NodeNext,
  moduleResolution: ModuleResolutionKind.NodeNext,
  types: [],
  skipLibCheck: true,
  allowJs: true,
  checkJs: false,
  maxNodeModuleJsDepth: 0,
};

test('reuses unchanged importer resolutions during a graph update', async () => {
  const api = new API({cwd: '/virtual', runExternalCode: false});
  const overlays = new Map<string, string>();
  const resolutionCalls: string[] = [];
  let initial: BuiltGraph | undefined;
  let successor: BuiltGraph | undefined;

  try {
    initial = await buildGraph(api, overlays, resolutionCalls);
    const consumer = initial.graph.modules.find(
      (module) => module.fileName === consumerFileName
    );
    assert.ok(consumer);
    assert.deepEqual(resolutionCalls, ['./component.js']);
    resolutionCalls.length = 0;
    overlays.set(
      componentFileName,
      componentSource.replace('count = 0', "count = 'zero'")
    );

    successor = await buildGraph(api, overlays, resolutionCalls, initial, [
      componentFileName,
    ]);
    const successorConsumer = successor.graph.modules.find(
      (module) => module.fileName === consumerFileName
    );
    assert.ok(successorConsumer);
    assert.deepEqual(resolutionCalls, []);
    assert.strictEqual(successorConsumer.dependencies, consumer.dependencies);
    assert.deepEqual(successorConsumer.provenance, consumer.provenance);
  } finally {
    await successor?.snapshot.dispose();
    await initial?.snapshot.dispose();
    await api.close();
  }
});

async function buildGraph(
  api: API,
  overlays: ReadonlyMap<string, string>,
  resolutionCalls: string[],
  previous?: BuiltGraph,
  changedFiles: readonly string[] = []
) {
  const initialProgramRoots = previous
    ? previous.graph.modules.map((module) => module.fileName)
    : [consumerFileName];
  const initial = await createProgramSnapshot(
    api,
    overlays,
    initialProgramRoots,
    previous
  );
  return buildModuleGraph({
    api,
    initial,
    rootFiles: [consumerFileName],
    initialProgramRoots,
    compilerOptions,
    fileExists: (fileName) =>
      [consumerFileName, componentFileName].includes(fileName),
    reload: (rootFiles, base) =>
      createProgramSnapshot(api, overlays, rootFiles, base),
    ...(previous ? {previous: {graph: previous.graph, changedFiles}} : {}),
    createResolver: async () => {
      const resolver = await api.createModuleResolver(compilerOptions);
      const resolveModuleName = resolver.resolveModuleName.bind(resolver);
      resolver.resolveModuleName = async (
        moduleName,
        containingDirectory,
        resolutionMode,
        options
      ) => {
        resolutionCalls.push(moduleName);
        return resolveModuleName(
          moduleName,
          containingDirectory,
          resolutionMode,
          options
        );
      };
      return resolver;
    },
  });
}

async function createProgramSnapshot(
  api: API,
  overlays: ReadonlyMap<string, string>,
  rootFiles: readonly string[],
  base?: ProjectSnapshot,
  options: RawCompilerOptions = compilerOptions
): Promise<ProjectSnapshot> {
  const files = new Map([
    [consumerFileName, consumerSource],
    [componentFileName, componentSource],
  ]);
  for (const [fileName, text] of overlays) files.set(fileName, text);
  const params = {
    fileSystem: createFileSystemLayer([...files]),
    createPrograms: [{rootFiles, compilerOptions: options}],
  };
  const snapshot: Snapshot = base
    ? await base.snapshot.update(params)
    : await api.createSnapshot(params);
  const program = snapshot.operation.createdPrograms?.[0];
  assert.ok(program, 'TypeScript must create the test program');
  const project: Project = program.getProject();
  return {snapshot, project};
}

test('screening does not hide a missing semantic root after promotion', async () => {
  const api = new API({cwd: '/virtual', runExternalCode: false});
  const absent = '/virtual/missing.d.ts';
  const leaves = new Map([
    [absent, 'declare namespace Missing {} export = Missing;'],
  ]);
  try {
    const initial = await createProgramSnapshot(api, new Map(), [
      consumerFileName,
    ]);
    await assert.rejects(
      buildModuleGraph({
        api,
        initial: {...initial, leaves},
        rootFiles: [absent],
        initialProgramRoots: [consumerFileName, absent],
        compilerOptions,
        fileExists: () => true,
        reload: async (_roots, base) => ({
          ...(await createProgramSnapshot(
            api,
            new Map(),
            [consumerFileName],
            base
          )),
          leaves,
        }),
      }),
      /Semantic root was not included: .*missing.d.ts/
    );
  } finally {
    await api.close();
  }
});

for (const noResolve of [false, true]) {
  test(
    'cold expansion promotes known dependencies together and admits missing inputs before reading, noResolve=' +
      noResolve,
    async () => {
      const api = new API({cwd: '/virtual', runExternalCode: false});
      const options = {...compilerOptions, noResolve};
      const middle = '/virtual/middle.js';
      const leaf = '/virtual/leaf.ts';
      const paths = [consumerFileName, componentFileName, middle, leaf];
      const overlays = new Map([
        [componentFileName, "export * from './middle.js';"],
        [middle, "export * from './leaf.js';"],
        [leaf, "import './absent.js';\nexport const current = 42;"],
      ]);
      const reloads: string[][] = [];
      let built: BuiltGraph | undefined;
      try {
        const initial = await createProgramSnapshot(
          api,
          overlays,
          [consumerFileName],
          undefined,
          options
        );
        assert.equal(
          (await initial.project.program.getSourceFileNames()).some(
            (path) => path === leaf
          ),
          !noResolve
        );
        built = await buildModuleGraph({
          api,
          initial,
          compilerOptions: options,
          rootFiles: [consumerFileName],
          fileExists: (name) => paths.includes(name),
          reload: async (roots, base) => {
            reloads.push([...roots]);
            return createProgramSnapshot(api, overlays, roots, base, options);
          },
        });
        assert.deepEqual(
          built.graph.modules.map((m) => m.fileName),
          paths
        );
        assert.deepEqual(built.graph.unresolvedModules, [
          {fileName: leaf, moduleSpecifier: './absent.js'},
        ]);
        assert.deepEqual(built.project.program.getRootFileNames(), paths);
        assert.equal(
          (await built.project.program.getSourceFile(leaf))?.text,
          overlays.get(leaf)
        );
        assert.ok(initial.snapshot.isDisposed());
        assert.equal(built.snapshot.isDisposed(), false);
        assert.deepEqual(
          reloads,
          noResolve ? [paths.slice(0, 2), paths.slice(0, 3), paths] : [paths]
        );
      } finally {
        await built?.snapshot.dispose();
        await api.close();
      }
    }
  );
}

test('cold membership does not invent resolutions to unrelated configured roots', async () => {
  const api = new API({cwd: '/virtual', runExternalCode: false});
  const options = {...compilerOptions, noResolve: true};
  const other = '/virtual/other/component.js';
  const overlays = new Map([
    [other, componentSource],
    [
      consumerFileName,
      "import './component.js';\nimport './missing/component.js';",
    ],
  ]);
  const roots = [consumerFileName, other, componentFileName];
  let built: BuiltGraph | undefined;
  try {
    const initial = await createProgramSnapshot(
      api,
      overlays,
      roots,
      undefined,
      options
    );
    built = await buildModuleGraph({
      api,
      initial,
      compilerOptions: options,
      rootFiles: [consumerFileName],
      initialProgramRoots: roots,
      fileExists: (name) => roots.includes(name),
      reload: (files, base) =>
        createProgramSnapshot(api, overlays, files, base, options),
    });
    const files = [consumerFileName, componentFileName];
    assert.deepEqual(
      built.graph.modules.map((m) => m.fileName),
      files
    );
    assert.equal(
      built.graph.modules[0].dependencies[0].resolvedFileName,
      componentFileName
    );
    assert.deepEqual(built.graph.unresolvedModules, [
      {fileName: consumerFileName, moduleSpecifier: './missing/component.js'},
    ]);
    assert.deepEqual(built.project.program.getRootFileNames(), files);
  } finally {
    await built?.snapshot.dispose();
    await api.close();
  }
});

for (const noResolve of [false, true]) {
  test(
    'the index and its retries promote only missing groups before final roots, noResolve=' +
      noResolve,
    async () => {
      const api = new API({cwd: '/virtual', runExternalCode: false});
      const options = {...compilerOptions, noResolve};
      const app = '/virtual/active.ts';
      const middle = '/virtual/middle.ts';
      const leaf = '/virtual/leaf.ts';
      const roots = [app, consumerFileName];
      const paths = [...roots, componentFileName, middle, leaf];
      const files = new Map([
        [app, 'export const active = true;'],
        [componentFileName, "import './middle.js'; import './missing-a.js';"],
        [middle, "import './leaf.js'; import './missing-b.js';"],
        [leaf, "import './missing-c.js'; export const value=1;"],
      ]);
      let previous: BuiltGraph | undefined;
      try {
        for (const edit of [false, true]) {
          const reloads: string[][] = [];
          if (edit) {
            files.set(app, 'export const active = false;');
          }

          const initial = await createProgramSnapshot(
            api,
            files,
            roots,
            previous,
            options
          );
          const input = {
            api,
            initial,
            compilerOptions: options,
            initialProgramRoots: roots,
            fileExists: (name: string) => paths.includes(name),
            reload: async (names: readonly string[], base: ProjectSnapshot) => {
              reloads.push([...names]);
              return createProgramSnapshot(api, files, names, base, options);
            },
          };
          const priorIndex =
            previous ??
            (await buildModuleGraph({
              ...input,
              rootFiles: [app],
              retainProgramRoots: roots,
            }));
          const current: BuiltGraph = await buildModuleGraph({
            ...input,
            rootFiles: roots,
            previous: {
              graph: priorIndex.graph,
              changedFiles: edit ? [app] : [],
            },
          });
          const prior = previous;
          previous = current;
          await prior?.snapshot.dispose();
          assert.deepEqual(current.project.program.getRootFileNames(), paths);
          assert.deepEqual(
            current.graph.modules.map((m) => m.fileName),
            paths
          );
          assert.deepEqual(current.graph.unresolvedModules, [
            {fileName: componentFileName, moduleSpecifier: './missing-a.js'},
            {fileName: middle, moduleSpecifier: './missing-b.js'},
            {fileName: leaf, moduleSpecifier: './missing-c.js'},
          ]);
          assert.deepEqual(
            reloads,
            noResolve ? [paths.slice(0, 3), paths.slice(0, 4), paths] : [paths]
          );
          assert.ok(initial.snapshot.isDisposed());
          assert.equal(current.snapshot.isDisposed(), false);
        }
      } finally {
        await previous?.snapshot.dispose();
        await api.close();
      }
    }
  );
}

test('a replayed ambient sibling is present before a later fresh checker fallback', async () => {
  const api = new API({cwd: '/virtual', runExternalCode: false});
  const declaration = '/virtual/globals.d.ts';
  const globals = '/virtual/globals.js';
  const settings = '/virtual/settings.d.ts';
  const probe = '/virtual/probe.ts';
  const files = new Map([
    [consumerFileName, "import './component.js'; import './globals.js';"],
    [componentFileName, "import './probe.js';"],
    [declaration, 'export declare const marker: number;'],
    [globals, '/// <reference path="./settings.d.ts" />\nexport {};'],
    [settings, "declare module 'virtual:settings';"],
    [probe, "import 'virtual:settings';"],
  ]);
  const paths = [
    consumerFileName,
    componentFileName,
    declaration,
    globals,
    probe,
  ];
  const partial = [consumerFileName];
  const reload = (roots: readonly string[], base?: ProjectSnapshot) =>
    createProgramSnapshot(api, files, roots, base);
  const input = {
    api,
    compilerOptions,
    rootFiles: [consumerFileName],
    fileExists: (name: string) => files.has(name),
    collectModuleResolutionFallbackCount: true,
    reload,
  };
  let before: BuiltGraph | undefined;
  let next: BuiltGraph | undefined;
  try {
    before = await buildModuleGraph({
      ...input,
      initial: await reload(paths),
      initialProgramRoots: paths,
    });
    const ambient = (graph: ModuleGraph) =>
      graph.modules.find((m) => m.fileName === probe)?.dependencies[0].ambient;
    assert.equal(ambient(before.graph), true);
    const control = await buildModuleGraph({
      ...input,
      initial: await reload([probe]),
      rootFiles: [probe],
    });
    try {
      assert.deepEqual(control.graph.unresolvedModules, [
        {fileName: probe, moduleSpecifier: 'virtual:settings'},
      ]);
    } finally {
      await control.snapshot.dispose();
    }
    const initial = await reload(partial, before);
    const names: readonly string[] =
      await initial.project.program.getSourceFileNames();
    assert.ok(names.includes(probe) && names.includes(declaration));
    assert.ok(!names.includes(globals) && !names.includes(settings));
    next = await buildModuleGraph({
      ...input,
      initial,
      initialProgramRoots: partial,
      previous: {graph: before.graph, changedFiles: [probe]},
    });
    assert.equal(next.graph.moduleResolutionFallbackCount, 1);
    assert.deepEqual(next.project.program.getRootFileNames(), paths);
    assert.equal(ambient(next.graph), true);
    assert.deepEqual(next.graph, before.graph);
  } finally {
    await next?.snapshot.dispose();
    await before?.snapshot.dispose();
    await api.close();
  }
});

test('deferred roots promote a missing implementation and resume checks on its successor', async () => {
  const api = new API({cwd: '/virtual', runExternalCode: false});
  const declaration = '/virtual/middle.d.ts';
  const runtime = '/virtual/middle.js';
  const tail = '/virtual/tail.ts';
  const leaf = '/virtual/leaf.ts';
  const files = new Map([
    [consumerFileName, consumerSource],
    [componentFileName, "import './middle.js';"],
    [declaration, 'export declare const sample: number;'],
    [runtime, "import './tail.js'; export const sample=1;"],
    [tail, "import './leaf.js';"],
    [leaf, 'export const end = true;'],
  ]);
  const paths = [...files.keys()];
  const reloads: string[][] = [];
  let built: BuiltGraph | undefined;
  try {
    const initial = await createProgramSnapshot(api, files, [consumerFileName]);
    const native: readonly string[] =
      await initial.project.program.getSourceFileNames();
    assert.ok(
      native.includes(componentFileName) && native.includes(declaration)
    );
    assert.ok(!native.includes(runtime) && !native.includes(tail));
    built = await buildModuleGraph({
      api,
      initial,
      compilerOptions,
      rootFiles: [consumerFileName],
      fileExists: (name) => files.has(name),
      reload: async (roots, base) => {
        reloads.push([...roots]);
        return createProgramSnapshot(api, files, roots, base);
      },
    });
    assert.deepEqual(reloads, [paths.slice(0, 4), paths]);
    assert.deepEqual(
      built.graph.modules.map((m) => m.fileName),
      paths
    );
    assert.deepEqual(built.graph.unresolvedModules, []);
    assert.deepEqual(built.project.program.getRootFileNames(), paths);
  } finally {
    await built?.snapshot.dispose();
    await api.close();
  }
});

test('a depth-limited JavaScript dependency can supply ambient declarations after promotion', async () => {
  const api = new API({cwd: '/virtual', runExternalCode: false});
  const options = {...compilerOptions, maxNodeModuleJsDepth: 1};
  const pkg = '/virtual/node_modules/pkg';
  const entry = pkg + '/index.d.ts';
  const js = pkg + '/ambient.js';
  const globals = pkg + '/globals.d.ts';
  const files = new Map([
    [consumerFileName, "import 'pkg';"],
    [
      pkg + '/package.json',
      '{"name":"pkg","type":"module","types":"index.d.ts"}',
    ],
    [entry, "import './ambient.js'; import 'virtual:settings';"],
    [js, '/// <reference path="./globals.d.ts" />\nexport {};'],
    [globals, "declare module 'virtual:settings';"],
  ]);
  let built: BuiltGraph | undefined;
  try {
    const initial = await createProgramSnapshot(
      api,
      files,
      [consumerFileName],
      undefined,
      options
    );
    const names: readonly string[] =
      await initial.project.program.getSourceFileNames();
    assert.ok(names.includes(entry) && !names.includes(globals));
    built = await buildModuleGraph({
      api,
      initial,
      compilerOptions: options,
      rootFiles: [consumerFileName],
      fileExists: (name) => files.has(name),
      reload: (roots, base) =>
        createProgramSnapshot(api, files, roots, base, options),
    });
    const dependency = built.graph.modules
      .find((m) => m.fileName === entry)
      ?.dependencies.find((d) => d.moduleSpecifier === 'virtual:settings');
    assert.equal(dependency?.ambient, true);
    assert.deepEqual(built.graph.unresolvedModules, []);
  } finally {
    await built?.snapshot.dispose();
    await api.close();
  }
});
