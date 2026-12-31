import {execFileSync, spawnSync} from 'node:child_process';
import {basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {API, ModuleKind, ModuleResolutionKind} from 'typescript/async';
import {withTemporaryProject} from '../../../tests/project-builder.ts';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../../../packages/analyzer-core/dist/index.js';
import {connectToServer} from '../../../packages/analyzer-core/dist/server/connection.js';
import {SessionConfiguration} from '../../../packages/cem-analyzer/dist/session/configuration.js';

const cli = fileURLToPath(
  new URL('../../../packages/analyzer-cli/dist/bin.js', import.meta.url)
);
const tsc = fileURLToPath(
  new URL('../../../node_modules/typescript/bin/tsc', import.meta.url)
);
const options = {
  htmlTemplateTags: ['html'],
  rules: {'no-unknown-tag-name': 'warn', 'no-missing-import': 'warn'},
};
const text = 'export const view = html`<ui-button></ui-button>`;';
const start = text.indexOf('ui-button');

async function observe(session, file) {
  const analysis = await session.analyzeFile(file);
  const items = await session.complete(file, start + 3, {
    dependencyTag: 'ui-button',
  });
  return {
    tags: items.filter((i) => i.label.startsWith('ui-')).map((i) => i.label),
    edit: items
      .find((i) => i.label === 'ui-button')
      ?.registration?.edit?.newText.trim(),
    rules: analysis.diagnostics.map((d) => d.source),
  };
}

async function inspect(program, file) {
  const declaration = (await program.getSourceFile(file)).statements[0];
  const mode = await program.getModeForUsageLocation(
    file,
    declaration.moduleSpecifier
  );
  const resolved = await program.getResolvedModuleFromModuleSpecifier(
    declaration.moduleSpecifier,
    file
  );
  return [
    ModuleResolutionKind[program.getCompilerOptions().moduleResolution] ??
      'omitted',
    ModuleKind[mode],
    resolved && basename(resolved.resolvedFileName),
  ];
}

async function compare(
  {write, root},
  module,
  moduleResolution,
  type,
  branches
) {
  const file = write('app.ts', text);
  const witness = write('import.ts', "import 'ui-kit';");
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module,
        moduleResolution,
        types: [],
        plugins: [{name: 'ts7-lit-analyzer', ...options}],
      },
      files: ['app.ts'],
    })
  );
  write('package.json', JSON.stringify({type, dependencies: {'ui-kit': '1'}}));
  const lib = 'node_modules/ui-kit/';
  const entries =
    branches === 'node-first'
      ? {node: {types: './other.d.cts', default: './other.cjs'}}
      : {};
  entries.import = {types: './button.d.mts', default: './button.mjs'};
  if (branches !== 'import-only')
    entries.require = {types: './other.d.cts', default: './other.cjs'};
  write(
    lib + 'package.json',
    JSON.stringify({name: 'ui-kit', type: 'module', exports: {'.': entries}})
  );
  for (const [name, extension] of [
    ['button', 'mts'],
    ['other', 'cts'],
  ]) {
    write(lib + name + '.d.' + extension, 'export {};');
    write(
      lib + name + '.' + extension.replace('ts', 'js'),
      "class Element extends HTMLElement {} customElements.define('ui-" +
        name +
        "',Element);"
    );
  }
  const owned = {
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness: 'lazy',
  };
  const api = new API({cwd: root, runExternalCode: false});
  const result = {
    module,
    moduleResolution: moduleResolution ?? 'omitted',
    type: type ?? 'omitted',
    branches,
  };
  const probe = write(
    'witness.json',
    JSON.stringify({extends: './tsconfig.json', files: ['import.ts']})
  );
  const trace = spawnSync(
    process.execPath,
    [tsc, '--project', probe, '--noEmit', '--traceResolution'],
    {cwd: root, encoding: 'utf8'}
  );
  if (trace.error) throw trace.error;
  if (trace.status !== 0 && !trace.stdout.includes('TS5110')) {
    throw new Error(trace.stderr || trace.stdout);
  }
  result.trace = trace.stdout
    .split('\n')
    .filter((line) => /resolution kind|conditions |TS5110/i.test(line))
    .slice(0, 4);
  try {
    const config = new SessionConfiguration(owned, root);
    await config.read(api);
    const original = await api.createSnapshot({
      openProjects: [configFileName],
      ensurePrograms: true,
    });
    const raw =
      original.getConfiguredProject(configFileName).parsedCommandLine.options;
    const synthetic = await api.createSnapshot({
      createPrograms: [raw, config.compiler].map((compilerOptions) => ({
        rootFiles: [witness],
        compilerOptions,
      })),
    });
    [result.raw, result.derived] = await Promise.all(
      synthetic.operation.createdPrograms.map((program) =>
        inspect(program, witness)
      )
    );
    await synthetic.dispose();
    await original.dispose();
    const registry = await createRegistrySession(owned);
    try {
      result.consumer = await observe(
        createTemplateAnalysisSession(registry, options),
        file
      );
    } finally {
      await registry.dispose();
    }
    const report = execFileSync(
      process.execPath,
      [cli, '--project', 'tsconfig.json', '--no-color', 'app.ts'],
      {cwd: root, encoding: 'utf8'}
    );
    result.cli = report.match(/no-(?:unknown-tag-name|missing-import)/g) ?? [];
    if (moduleResolution === undefined) {
      // Isolate the default in this process only. Leave the user's file untouched.
      const read = SessionConfiguration.prototype.read;
      try {
        SessionConfiguration.prototype.read = async function (
          client,
          supplied
        ) {
          await read.call(this, client, supplied);
          if (!supplied) delete this.compiler.moduleResolution;
        };
        const control = await createRegistrySession(owned);
        try {
          result.withoutOverride = await observe(
            createTemplateAnalysisSession(control, options),
            file
          );
        } finally {
          await control.dispose();
        }
      } finally {
        SessionConfiguration.prototype.read = read;
      }
    }
    // Supply a configured TS7 snapshot at the transport boundary used by serverFixture.
    const connect = API.fromLSPConnection;
    try {
      api.getCurrentLanguageServerSnapshot = () =>
        api.createSnapshot({
          openProjects: [configFileName],
          openFiles: [file],
          ensurePrograms: true,
        });
      API.fromLSPConnection = async () => api;
      const connection = await connectToServer('probe');
      try {
        const owner = await connection.defaultProject(file);
        const project = await connection.openProject(owner, [file]);
        result.supplied = await observe(project.templates, file);
      } finally {
        await connection.dispose();
      }
    } finally {
      API.fromLSPConnection = connect;
    }
    console.log(JSON.stringify(result));
  } finally {
    await api.close();
  }
}

for (const args of [
  ['Preserve', undefined, undefined, 'import-only'],
  ['Preserve', undefined, undefined, 'dual'],
  ['Preserve', 'Bundler', undefined, 'dual'],
  ['Preserve', undefined, 'module', 'dual'],
  ['Preserve', undefined, 'module', 'node-first'],
  ['Preserve', 'NodeNext', undefined, 'dual'],
  ['ESNext', undefined, undefined, 'dual'],
  ['NodeNext', undefined, undefined, 'dual'],
])
  await withTemporaryProject((project) => compare(project, ...args));
