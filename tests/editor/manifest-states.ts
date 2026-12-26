import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  symlink,
  writeFile,
} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture, sampleManifest} from '../helpers/declaration-metadata.js';
import {
  configure,
  extensionRoot,
  installExtensions,
  nativePreview,
  releaseDesktopRoot,
  repository,
  runSourceTests,
  testHost,
} from '../../packages/vscode-extension/test/helpers/native-preview.js';

const states = [
  'absent',
  'complete',
  'partial',
  'stale',
  'malformed',
  'manifest-only',
] as const;
const modules = ['base', 'cards', 'extra', 'index'];
type State = (typeof states)[number];
type Project = {state: State; app: string; dependency: string};

// Put a surrogate pair before each diagnostic to distinguish UTF-16 columns.
const source = [
  "import {html} from 'lit';",
  "import 'metadata-kit/cards';",
  'export const view = html`',
  '  🎨 <x-direct appearance="compact"></x-direct>',
  '  🎨 <x-direct appearance="invalid"></x-direct>',
  '  🎨 <x-direct .variant=${"wrong"}></x-direct>',
  '  🎨 <x-direct old-variant="compact"></x-direct>',
  '  🎨 <x-direct .phantom=${true}></x-direct>',
  '  <x-direct ></x-direct>',
  '`;',
].join('\n');

function manifest(state: State) {
  if (state === 'absent') {
    return undefined;
  }

  if (state === 'malformed') {
    return '{"schemaVersion":';
  }

  const cem = sampleManifest(state === 'stale' ? 'old-variant' : 'appearance');
  const base = cem.modules[0].declarations[0];
  if (state === 'partial') {
    base.attributes = [];
  }

  if (state === 'manifest-only') {
    base.members.push({
      kind: 'field',
      name: 'phantom',
      description: 'Unmatched field',
      type: {text: 'string'},
    });
  } else {
    base.members[0].type = {text: '"compact" | "wide"'};
  }

  return JSON.stringify(cem);
}

async function checkPackage({state, dependency}: Project) {
  const metadata = JSON.parse(
    await readFile(join(dependency, 'package.json'), 'utf8')
  );

  const advertised = state !== 'absent';
  assert.equal(
    metadata.customElements,
    advertised ? './custom-elements.json' : undefined
  );

  const files = await readdir(dependency);
  assert.deepEqual(
    files.sort(),
    advertised
      ? ['custom-elements.json', 'dist', 'package.json']
      : ['dist', 'package.json']
  );

  const output = await readdir(join(dependency, 'dist'));
  const declarations = modules.map((name) => name + '.d.ts');
  const scripts =
    state === 'manifest-only' ? [] : modules.map((name) => name + '.js');

  assert.deepEqual(output.sort(), [...declarations, ...scripts].sort(), state);
  if (!advertised) {
    return;
  }

  const text = await readFile(
    join(dependency, metadata.customElements),
    'utf8'
  );

  if (state === 'malformed') {
    assert.throws(() => JSON.parse(text), SyntaxError);
    return;
  }

  const cem = JSON.parse(text);
  assert.equal(cem.schemaVersion, '1.0.0');
  assert.equal(cem.modules.length, 1);
  const [module] = cem.modules;
  assert.equal(module.kind, 'javascript-module');
  assert.equal(module.path, 'dist/base.js');
  assert.equal(module.declarations.length, 1);
  const [base] = module.declarations;
  assert.equal(base.kind, 'class');
  assert.equal(base.name, 'Base');
  const name = state === 'stale' ? 'old-variant' : 'appearance';
  assert.deepEqual(
    base.attributes,
    state === 'partial' ? [] : [{name, fieldName: 'variant'}]
  );

  const members = [
    {
      kind: 'field',
      name: 'variant',
      description: 'Display mode',
      type: {text: state === 'manifest-only' ? 'never' : '"compact" | "wide"'},
    },
  ];

  if (state === 'manifest-only') {
    members.push({
      kind: 'field',
      name: 'phantom',
      description: 'Unmatched field',
      type: {text: 'string'},
    });
  }

  assert.deepEqual(base.members, members, state);
}

async function prepare(root: string) {
  const seed = await fixture(join(root, 'build'));
  const pkg = join(seed, '../library');
  const read = (file: string) => readFile(file, 'utf8');
  const config = JSON.parse(await read(join(seed, 'tsconfig.json')));
  config.compilerOptions.plugins = [{name: 'ts7-lit-analyzer', strict: true}];
  const appPackage = await read(join(seed, 'package.json'));
  const metadata = JSON.parse(await read(join(pkg, 'package.json')));
  const dist = new Map<string, string>();
  for (const name of modules) {
    for (const suffix of ['.d.ts', '.js']) {
      const file = name + suffix;
      dist.set(file, await read(join(pkg, 'dist', file)));
    }
  }

  const declaration = dist.get('base.d.ts')!;
  assert.ok(declaration.includes("variant: 'compact' | 'wide';"));
  assert.doesNotMatch(declaration, /appearance|old-variant|phantom/);
  assert.ok(dist.get('cards.d.ts')!.includes('class Direct extends Base'));
  assert.ok(
    dist
      .get('base.js')!
      .includes("property({ type: String, attribute: 'appearance' })")
  );

  const inputs = new Map<string, string>();
  const projects: Project[] = [];
  for (const state of states) {
    const app = join(root, state);
    const dependency = join(app, 'node_modules/metadata-kit');
    await mkdir(join(dependency, 'dist'), {recursive: true});
    await symlink(
      join(seed, '../node_modules/lit'),
      join(app, 'node_modules/lit'),
      'dir'
    );

    const cem = manifest(state);
    inputs.set(join(app, 'view.ts'), source);
    inputs.set(join(app, 'package.json'), appPackage);
    inputs.set(join(app, 'tsconfig.json'), JSON.stringify(config));
    inputs.set(
      join(dependency, 'package.json'),
      JSON.stringify({
        ...metadata,
        ...(cem ? {customElements: './custom-elements.json'} : {}),
      })
    );

    if (cem) {
      inputs.set(join(dependency, 'custom-elements.json'), cem);
    }

    for (const [file, text] of dist) {
      if (state !== 'manifest-only' || file.endsWith('.d.ts')) {
        inputs.set(join(dependency, 'dist', file), text);
      }
    }

    projects.push({state, app, dependency});
  }

  for (const [file, text] of inputs) {
    await writeFile(file, text);
  }

  async function checkInputs() {
    for (const [file, text] of inputs) {
      assert.deepEqual(await readFile(file), Buffer.from(text), file);
    }

    for (const project of projects) {
      await checkPackage(project);
    }
  }

  return {projects, checkInputs};
}

function checkCli({state, app, dependency}: Project) {
  const cli = spawnSync(
    process.execPath,
    [
      join(repository, 'packages/analyzer-cli/dist/bin.js'),
      '--format',
      'list',
      '--no-color',
      '--show-incomplete',
      'view.ts',
    ],
    {cwd: app, encoding: 'utf8', timeout: 30000, killSignal: 'SIGKILL'}
  );

  assert.ifError(cli.error);
  assert.equal(cli.status, 1, cli.stderr);
  assert.equal(cli.stderr, '');
  const manifestOnly = state === 'manifest-only';
  const expected = [
    `view.ts:6:17–6:24  error  Type '"wrong"' is not assignable to '"compact" | "wide"'.  (no-incompatible-type-binding)`,
    "view.ts:8:17–8:24  warning  Unknown property 'phantom' on <x-direct>.  (no-unknown-property)",
  ];

  const issues = [
    "view.ts:8:17–8:24  issue  Cannot establish property semantics for 'phantom'.  (unknown-template-member)",
  ];

  if (manifestOnly) {
    issues.unshift(
      "view.ts:4:16–4:26  issue  Cannot establish attribute semantics for 'appearance'.  (attribute-conversion-unavailable)",
      "view.ts:5:16–5:26  issue  Cannot establish attribute semantics for 'appearance'.  (attribute-conversion-unavailable)",
      "view.ts:7:16–7:27  issue  Cannot establish attribute semantics for 'old-variant'.  (unknown-template-member)"
    );
  } else {
    expected.push(
      "view.ts:5:16–5:26  error  Incompatible attribute value for 'appearance'.  (no-incompatible-type-binding)",
      "view.ts:7:16–7:27  warning  Unknown attribute 'old-variant' on <x-direct>.  (no-unknown-attribute)"
    );
  }

  const lines = cli.stdout.trimEnd().split(/\r?\n/);
  const problems = lines.splice(0, expected.length);
  assert.deepEqual(problems.sort(), expected.sort(), state);
  assert.deepEqual(
    lines,
    [
      '',
      manifestOnly
        ? 'Incomplete coverage — 4 issues'
        : 'Incomplete coverage — 1 issue',
      '',
      ...issues,
      '',
      manifestOnly
        ? 'Checked 1 file. 1 error. 1 warning.'
        : 'Checked 1 file. 2 errors. 2 warnings.',
    ],
    state
  );

  return {state, app, dependency, source, problems, issues};
}

export type ManifestProject = ReturnType<typeof checkCli>;

const root = await realpath(await mkdtemp(join(tmpdir(), 'lit-cem-')));
try {
  const {projects, checkInputs} = await prepare(root);
  await checkInputs();
  const reports = projects.map(checkCli);
  await checkInputs();
  const workspace = join(root, 'manifests.code-workspace');
  await writeFile(
    workspace,
    JSON.stringify({
      folders: projects.map(({app}) => ({path: app})),
    })
  );

  const native = await nativePreview();
  const flags = await installExtensions(root, native);
  await configure(
    join(root, 'profile'),
    join(repository, 'node_modules/typescript')
  );

  await runSourceTests({
    ...testHost(native.executable, [workspace, ...flags], false),
    extensionDevelopmentPath: extensionRoot,
    extensionTestsPath: join(import.meta.dirname, 'manifest-driver.ts'),
    extensionTestsEnv: {MANIFEST_PROJECTS: JSON.stringify(reports)},
  });

  await checkInputs();
} finally {
  await releaseDesktopRoot(root);
}
