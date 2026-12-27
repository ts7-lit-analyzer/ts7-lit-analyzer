import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, lstatSync, readFileSync} from 'node:fs';
import {
  link,
  stat,
  symlink,
  readlink,
  readdir,
  rename,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import type {
  DiscoveryResult,
  DiscoverySession,
  DocumentationEvidence,
  RegistryView,
} from '../packages/cem-analyzer/dist/index.js';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const release = process.env.LIT_RELEASE_DIR;
const packageNames = [
  'analyzer-core',
  'cem-analyzer',
  'analyzer-cli',
  ...(release ? [] : ['vscode-extension']),
];

const temporaryDirectory = await mkdtemp(join(tmpdir(), 'ts7-lit-pack-'));
try {
  const archiveDirectory = join(temporaryDirectory, 'archives');
  const consumerDirectory = join(temporaryDirectory, 'consumer');
  await mkdir(archiveDirectory, {recursive: true});
  await mkdir(consumerDirectory, {recursive: true});
  await writeFile(
    join(consumerDirectory, 'package.json'),
    JSON.stringify(
      {
        name: 'ts7-lit-analyzer-standalone-fixture',
        private: true,
        type: 'module',
      },
      null,
      2
    )
  );

  const expectedVersion: string = JSON.parse(
    readFileSync(
      join(workspaceRoot, 'packages/analyzer-core/package.json'),
      'utf8'
    )
  ).version;
  const published = process.argv[5];
  assert.ok(published);
  const hashes = release
    ? JSON.parse(readFileSync(join(release, 'hashes.json'), 'utf8'))
    : {};
  if (release) {
    assert.deepEqual(
      (await readdir(published)).sort(),
      packageNames
        .map(
          (name) => 'ts7-lit-analyzer-' + name + '-' + expectedVersion + '.tgz'
        )
        .sort()
    );
  }

  const archives = packageNames.map((packageName) => {
    if (packageName !== 'vscode-extension') {
      const filename =
        'ts7-lit-analyzer-' + packageName + '-' + expectedVersion + '.tgz';
      const archive = join(published, filename);
      assert.ok(lstatSync(archive).isFile());
      if (release) {
        assert.equal(
          createHash('sha256').update(readFileSync(archive)).digest('hex'),
          hashes['npm/' + filename]
        );
      }
      const pkg = JSON.parse(
        execFileSync('tar', ['-xOf', archive, 'package/package.json'], {
          encoding: 'utf8',
        })
      );
      assert.equal(pkg.name, '@ts7-lit-analyzer/' + packageName);
      assert.equal(pkg.version, expectedVersion);
      return archive;
    }

    const output = execFileSync(
      'pnpm',
      ['pack', '--pack-destination', archiveDirectory],
      {
        cwd: join(workspaceRoot, 'packages', packageName),
        encoding: 'utf8',
      }
    );
    return output.trim().split('\n').at(-1)!;
  });

  const discoveryRequire = createRequire(
    join(workspaceRoot, 'packages/cem-analyzer/package.json')
  );
  const coreRequire = createRequire(
    join(workspaceRoot, 'packages/analyzer-core/package.json')
  );
  const parse5Require = createRequire(
    join(dirname(dirname(coreRequire.resolve('parse5'))), 'package.json')
  );
  const cliRequire = createRequire(
    join(workspaceRoot, 'packages/analyzer-cli/package.json')
  );
  const extensionRequire = createRequire(
    join(workspaceRoot, 'packages/vscode-extension/package.json')
  );
  const typeScriptRequire = createRequire(
    discoveryRequire.resolve('typescript/package.json')
  );
  const cssRequire = createRequire(
    coreRequire.resolve('vscode-css-languageservice')
  );
  const productionDependencies = {
    commander: cliRequire,
    'jsonc-parser': coreRequire,
    '@jridgewell/sourcemap-codec': coreRequire,
    ...(release ? {} : {semver: extensionRequire}),
    'custom-elements-manifest': discoveryRequire,
    parse5: coreRequire,
    'vscode-css-languageservice': coreRequire,
    'vscode-languageserver-textdocument': coreRequire,
    'vscode-languageserver-types': cssRequire,
    '@vscode/l10n': cssRequire,
    'vscode-uri': cssRequire,
    entities: parse5Require,
    typescript: discoveryRequire,
    [`@typescript/typescript-${process.platform}-${process.arch}`]:
      typeScriptRequire,
  };
  for (const [dependencyName, dependencyRequire] of Object.entries(
    productionDependencies
  )) {
    const dependencyManifest = dependencyName.startsWith('@typescript/')
      ? dependencyRequire.resolve(`${dependencyName}/package.json`)
      : findPackageManifest(dependencyRequire.resolve(dependencyName));
    // These are already published files. Repacking through npm can invoke
    // package-specific build steps that require the unpublished source tree.
    const directory = dirname(dependencyManifest);
    const archive = join(
      archiveDirectory,
      'dependency-' + archives.length + '.tgz'
    );
    execFileSync('tar', [
      '-czf',
      archive,
      '--exclude=node_modules',
      '-C',
      dirname(directory),
      basename(directory),
    ]);
    archives.push(archive);
  }

  execFileSync(
    'npm',
    [
      'install',
      '--offline',
      '--cache',
      join(temporaryDirectory, 'npm-cache'),
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      ...archives,
    ],
    {cwd: consumerDirectory, encoding: 'utf8'}
  );

  // Exercise the standalone public entry point before any core module is
  // loaded and with core absent from the disposable installation.
  const corePath = join(
    consumerDirectory,
    'node_modules/@ts7-lit-analyzer/analyzer-core'
  );
  const heldCore = join(temporaryDirectory, 'analyzer-core');
  await rename(corePath, heldCore);

  async function example(name: string) {
    const readme = await readFile(
      join(
        consumerDirectory,
        'node_modules/@ts7-lit-analyzer',
        name,
        'README.md'
      ),
      'utf8'
    );
    const snippet = readme.match(/```js\n([\s\S]*?)\n```/);
    assert.ok(snippet, 'Missing executable quick start for ' + name);
    return execFileSync(
      process.execPath,
      ['--input-type=module', '-e', snippet[1]],
      {cwd: consumerDirectory, encoding: 'utf8', timeout: 30000}
    );
  }

  if (release) {
    assert.match(await example('cem-analyzer'), /ui-counter/);
  }
  function checkDeclarations(...sources: string[]) {
    const checked = spawnSync(
      process.execPath,
      [
        join(consumerDirectory, 'node_modules/.bin/tsc'),
        '--noEmit',
        '--strict',
        '--module',
        'NodeNext',
        '--target',
        'esnext',
        ...sources,
      ],
      {cwd: consumerDirectory, encoding: 'utf8'}
    );

    assert.ifError(checked.error);
    assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  }

  const registryQueries = [
    'createRegistryView',
    'findMember',
    'findProperty',
    'resolveAttribute',
    'findEvent',
    'findSlot',
    'memberDeclaration',
    'superclassReference',
    'capabilityStatus',
    'optionalMetadataCoverage',
  ] as const;

  const discoveryProbe = join(consumerDirectory, 'discovery.mts');
  await writeFile(
    discoveryProbe,
    `import * as engine from '@ts7-lit-analyzer/cem-analyzer';
export * from '@ts7-lit-analyzer/cem-analyzer';

export function query(result: engine.DiscoveryResult) {
  const view: engine.RegistryView = engine.createRegistryView(result);
  // @ts-expect-error A view cannot change its record membership.
  const mutable: engine.WebComponentRecord[] = view.components();
  const card = view.byTagName('x-direct');
  if (card) {
    const alias: engine.AttributeResolution | undefined = engine.resolveAttribute(card, 'appearance');
    const status: engine.CapabilityStatus = engine.capabilityStatus(card, engine.AnalysisCapability.semantics);
    const coverage: engine.MetadataCoverage = engine.optionalMetadataCoverage(card, engine.AnalysisCapability.events);
    return {view, alias, status, coverage};
  }
}`
  );

  checkDeclarations(discoveryProbe);
  const discoveryPackage = await import(pathToFileURL(discoveryProbe).href);
  assert.equal(discoveryPackage.cemAnalyzerTs7PackageVersion, expectedVersion);
  assert.ok(!('registrationLayout' in discoveryPackage));
  assert.ok(!('successorView' in discoveryPackage));
  assert.ok(!('componentEntry' in discoveryPackage));
  assert.ok(!('ProjectContext' in discoveryPackage));
  assert.ok(!('createEmbeddedDiscovery' in discoveryPackage));
  assert.ok(!('hasExposedErrorType' in discoveryPackage));
  assert.ok(!('isResolvedSetterType' in discoveryPackage));
  assert.ok(!('isResolvedWriteType' in discoveryPackage));
  assert.ok(!('findDeepestNodeAtPosition' in discoveryPackage));
  const discoverySession = await discoveryPackage.createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    rootFiles: ['/virtual/index.ts'],
    files: [
      {
        fileName: '/virtual/index.ts',
        text: `export class PackedElement extends HTMLElement { value: number = 0; }
customElements.define('packed-element', PackedElement);
declare function size(text: string): number;
html\`<packed-element .value=\${size("hello")}></packed-element>\`;`,
      },
    ],
  });
  try {
    assert.ok(!('getTemplateBindingSemantics' in discoverySession));
    const discoveryResult = await discoverySession.collect();
    assert.equal(
      discoveryResult.components[0].declaration.members[0].type.text,
      'number'
    );
    assert.equal(
      discoveryResult.components[0].declaration.tagName,
      'packed-element'
    );

    const [template] =
      await discoverySession.extractTaggedTemplates('index.ts');
    const {range} = template.expressions[0];
    const helper = await discoverySession.getTypeAtPosition(
      'index.ts',
      range.start
    );
    const expression = await discoverySession.getTypeAtRange('index.ts', range);
    const target = discoveryResult.components[0].members[0].writeType;
    assert.ok(helper && expression && target);
    assert.equal(await discoverySession.getTypeText(expression), 'number');
    assert.equal(await discoverySession.isAssignable(helper, target), false);
    assert.equal(await discoverySession.isAssignable(expression, target), true);
  } finally {
    await discoverySession.dispose();
  }

  const [compatible, incompatible, registryApp] = process.argv.slice(2);
  assert.ok(compatible && incompatible && registryApp);
  await checkInstalledRegistry(discoveryPackage, registryApp);
  for (const currentDirectory of [compatible, incompatible]) {
    const session: DiscoverySession =
      await discoveryPackage.createDiscoverySession({
        mode: 'consumer',
        currentDirectory,
        configFileName: 'tsconfig.json',
      });

    try {
      const {components} = await session.collect();
      const registered = components.some(
        (record) => record.declaration.tagName === 'x-button'
      );
      assert.equal(registered, currentDirectory === compatible);
    } finally {
      await session.dispose();
    }
  }

  const fileName = '/virtual/register.ts';
  const registrationSource = [
    "import './missing.js';",
    'class Primary extends HTMLElement { value = 1; }',
    "class Other extends HTMLElement { value = 'x'; }",
    "customElements.define('x-contested', Primary);",
    "customElements.define('x-contested', Other);",
    "customElements.define('x-alternate', Primary);",
    'const scope = new CustomElementRegistry();',
    "scope.define('x-scoped', Other);",
    'html`<x-contested .value=${false}></x-contested>',
    '<x-alternate .value=${false}></x-alternate>',
    '<x-scoped .value=${false}></x-scoped>`;',
  ].join('\n');

  const registrationOptions = {
    mode: 'standalone' as const,
    currentDirectory: '/virtual',
    rootFiles: [fileName],
    files: [{fileName, text: registrationSource}],
  };

  const registrations: DiscoverySession =
    await discoveryPackage.createDiscoverySession(registrationOptions);
  const conflictResult = await registrations
    .collect()
    .finally(() => registrations.dispose());

  checkRegistrations(
    discoveryPackage.createRegistryView(conflictResult),
    conflictResult
  );

  await rename(heldCore, corePath);

  const cliManifest = JSON.parse(
    await readFile(
      join(
        consumerDirectory,
        'node_modules/@ts7-lit-analyzer/analyzer-cli/package.json'
      ),
      'utf8'
    )
  );
  assert.equal(
    cliManifest.dependencies['@ts7-lit-analyzer/analyzer-core'],
    expectedVersion
  );

  assert.equal(cliManifest.dependencies.commander, '14.0.3');
  assert.equal(
    cliManifest.dependencies['@commander-js/extra-typings'],
    undefined
  );
  assert.ok(
    !existsSync(
      join(consumerDirectory, 'node_modules/@commander-js/extra-typings')
    )
  );

  const coreManifest = JSON.parse(
    await readFile(
      join(
        consumerDirectory,
        'node_modules/@ts7-lit-analyzer/analyzer-core/package.json'
      ),
      'utf8'
    )
  );
  assert.equal(
    coreManifest.dependencies['@ts7-lit-analyzer/cem-analyzer'],
    expectedVersion
  );
  assert.equal(coreManifest.dependencies['custom-elements-manifest'], '2.1.0');
  assert.equal(
    coreManifest.dependencies['@jridgewell/sourcemap-codec'],
    '1.6.0'
  );
  assert.equal(coreManifest.dependencies.parse5, '8.0.1');

  const settingsClient = join(consumerDirectory, 'settings.mts');
  await writeFile(
    settingsClient,
    `import type {RuleLevel} from '@ts7-lit-analyzer/analyzer-core';
import {ruleLevel} from '@ts7-lit-analyzer/analyzer-core/project-settings';
import * as settings from '@ts7-lit-analyzer/analyzer-core/project-settings';

// @ts-expect-error The list of retired switches is no longer public.
settings.ruleAliases;
export {settings};

const id = 'no-unknown-event';
const scalars = new Map<string, number | boolean>([
  ['0', 0], ['1', 1], ['2', 2], ['true', true], ['false', false],
]);

export function migrated(token: string): RuleLevel {
  return ruleLevel(id, scalars.get(token) ?? token);
}

export function previous(input: unknown): RuleLevel {
  // @ts-expect-error The public validator no longer has a host switch.
  return ruleLevel(id, input, true);
}

export {ruleLevel};`
  );

  const coreProbe = join(consumerDirectory, 'core.mts');
  await writeFile(
    coreProbe,
    `import * as core from '@ts7-lit-analyzer/analyzer-core';
import * as engine from '@ts7-lit-analyzer/cem-analyzer';
export * from '@ts7-lit-analyzer/analyzer-core';

export function folds(documents: readonly core.LitTemplateDocument[], text: string): readonly core.SourceRange[] {
  return core.markupFoldingBounds(documents, text);
}

type Queries = ${registryQueries.map((name) => JSON.stringify(name)).join(' | ')};
const compatible: Pick<typeof engine, Queries> = core;
const original: Pick<typeof core, Queries> = engine;

export function query(result: engine.DiscoveryResult) {
  const current: core.RegistryView = compatible.createRegistryView(result);
  const prior: engine.RegistryView = original.createRegistryView(result);
  const card = prior.byTagName('x-direct');
  if (card) {
    const alias: core.AttributeResolution | undefined = engine.resolveAttribute(card, 'appearance');
    const status: core.CapabilityStatus = engine.capabilityStatus(card, engine.AnalysisCapability.semantics);
    const coverage: core.MetadataCoverage = engine.optionalMetadataCoverage(card, engine.AnalysisCapability.events);
    return {current, alias, status, coverage};
  }
}`
  );

  const indexClient = join(consumerDirectory, 'markup-index.mts');
  await writeFile(
    indexClient,
    `import {
  createRegistrySession,
  createTemplateAnalysisSession,
  type DiscoveryOperationOptions,
  type MarkupCodeAction,
  type MarkupIndexEntry,
  type MarkupIndexResult,
} from '@ts7-lit-analyzer/analyzer-core';

export async function collect(currentDirectory: string, fileName: string, text: string) {
  const registry = await createRegistrySession({
    mode: 'consumer', currentDirectory, configFileName: 'tsconfig.json', eagerness: 'lazy',
  });
  try {
    const templates = createTemplateAnalysisSession(registry, {strict: true});
    const reason = new Error('cancelled');
    const options: DiscoveryOperationOptions = {signal: AbortSignal.abort(reason)};
    const cancelled = await templates.indexFile(fileName, options).catch(error => error);
    if (cancelled !== reason) throw new Error('Expected the original abort reason');
    const index: MarkupIndexResult = await templates.indexFile(fileName);
    const entries: readonly MarkupIndexEntry[] = index.entries;
    // @ts-expect-error References belong to the immutable index.
    const mutable: MarkupIndexEntry[] = entries;
    await registry.update([{fileName, text}]);
    // The existing appearance attribute already writes the variant field.
    const conflicting = await templates.codeActions(fileName, {start: 0, end: text.length});
    text = text.replace(' appearance="compact"', '');
    await registry.update([{fileName, text}]);
    const actions: readonly MarkupCodeAction[] = await templates.codeActions(fileName, {start: 0, end: text.length});
    // @ts-expect-error An issued edit cannot be mutated.
    if (false) actions[0].edits[0].newText = '';
    return {index, actions, conflicting};
  } finally {
    await registry.dispose();
  }
}`
  );

  const navigationClient = join(consumerDirectory, 'navigation.mts');
  await writeFile(
    navigationClient,
    `import type {
  NavigationHost,
  ResolvedDefinition,
  ServerProject,
} from '@ts7-lit-analyzer/analyzer-core/server';
import type {MarkupDefinition} from '@ts7-lit-analyzer/analyzer-core';

export async function navigate(project: ServerProject, file: string, host: NavigationHost, signal: AbortSignal) {
  const finish = await project.resolveDefinition(file, 1, host, signal);
  const result: ResolvedDefinition | undefined = finish?.();
  return result?.targets[0]?.identifierRange.start.character;
}

export function replay(project: ServerProject, old: MarkupDefinition, host: NavigationHost, signal: AbortSignal) {
  // @ts-expect-error A saved definition cannot authorize navigation on another view.
  return project.resolveDefinition(old, 1, host, signal);
}`
  );
  checkDeclarations(settingsClient, coreProbe, indexClient, navigationClient);
  const client = await import(pathToFileURL(indexClient).href);
  const consumer = join(registryApp, 'view.ts');
  const sourceText = await readFile(consumer, 'utf8');
  const typo = sourceText.replace('.variant', '.varinat');
  const {
    index: savedIndex,
    actions,
    conflicting,
  } = await client.collect(registryApp, consumer, typo);
  const typoStart = typo.indexOf('.varinat') + 1;
  assert.ok(typoStart > 0);
  assert.deepEqual(conflicting, []);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].source, 'no-unknown-property');
  assert.deepEqual(actions[0].edits, [
    {range: {start: typoStart, end: typoStart + 7}, newText: 'variant'},
  ]);
  const index: import('../packages/analyzer-core/dist/index.js').MarkupIndexResult =
    JSON.parse(JSON.stringify(savedIndex));
  assert.deepEqual(index, savedIndex);
  const references = index.entries.filter(
    ({tagName}) => tagName === 'x-direct'
  );
  assert.deepEqual(
    references.map(({name}) => name),
    ['x-direct', 'variant', 'appearance', 'x-direct']
  );
  for (const {kind, name, originRange, target} of references) {
    assert.equal(sourceText.slice(originRange.start, originRange.end), name);
    const tag = kind === 'tag';
    const file = join(
      registryApp,
      '../node_modules/metadata-kit/dist',
      tag ? 'cards.d.ts' : 'base.d.ts'
    );
    assert.equal(target.fileName, file);
    const text = await readFile(file, 'utf8');
    const selection = target.identifierRange!;
    assert.equal(
      text.slice(selection.start, selection.end),
      tag ? 'Direct' : 'variant'
    );
    assert.ok(
      target.range.start <= selection.start && target.range.end >= selection.end
    );
  }

  const settings = await import(pathToFileURL(settingsClient).href);
  const installed = settings.settings;
  assert.equal('ruleAliases' in installed, false);
  assert.equal(new Set(installed.ruleIds).size, 24);
  assert.equal(installed.ruleIds.length, 24);
  assert.throws(
    () => installed.ruleProfile({skipUnknownTags: false}),
    /skipUnknownTags.*rules/
  );

  assert.throws(
    () => installed.ruleProfile({rules: {unknown: true}}),
    /Unsupported rule/
  );

  const invalidLevel = /Invalid level for rules\.no-unknown-event/;
  for (const [value, level] of [
    [false, 'off'],
    [0, 'off'],
    [true, 'warn'],
    [1, 'warn'],
    [2, 'error'],
  ] as const) {
    const token = String(value);
    assert.equal(settings.migrated(token), level);
    assert.equal(settings.ruleLevel('no-unknown-event', [value]), level);
    for (const input of [token, [token]]) {
      assert.throws(
        () => settings.ruleLevel('no-unknown-event', input),
        invalidLevel
      );

      assert.throws(() => settings.previous(input), invalidLevel);
    }
  }

  const probe = join(consumerDirectory, 'embedded.mjs');
  await writeFile(
    probe,
    "export * from '@ts7-lit-analyzer/cem-analyzer/embedded';"
  );
  const embedded = await import(pathToFileURL(probe).href);
  assert.equal(typeof embedded.createEmbeddedDiscovery, 'function');
  assert.equal(typeof embedded.findDeepestNodeAtPosition, 'function');
  assert.equal(typeof embedded.hasExposedErrorType, 'function');
  assert.equal(typeof embedded.isResolvedSetterType, 'function');
  assert.equal(typeof embedded.isResolvedWriteType, 'function');
  assert.equal(typeof embedded.ProjectContext, 'function');
  const serverProbe = join(consumerDirectory, 'server.mjs');
  await writeFile(
    serverProbe,
    "export * from '@ts7-lit-analyzer/analyzer-core/server';"
  );
  const server = await import(pathToFileURL(serverProbe).href);
  assert.deepEqual(Object.keys(server), [
    'ServerSynchronizationError',
    'connectToServer',
  ]);
  assert.ok(new server.ServerSynchronizationError() instanceof Error);
  assert.equal(coreManifest.exports['./editor'], undefined);
  assert.equal(coreManifest.dependencies.vscode, undefined);

  const engineManifest = JSON.parse(
    await readFile(
      join(
        consumerDirectory,
        'node_modules/@ts7-lit-analyzer/cem-analyzer/package.json'
      ),
      'utf8'
    )
  );
  assert.equal(
    coreManifest.dependencies.typescript,
    engineManifest.dependencies.typescript
  );
  assert.ok(coreManifest.dependencies.typescript);
  assert.equal(
    engineManifest.dependencies['@ts7-lit-analyzer/analyzer-core'],
    undefined
  );

  for (const packageName of packageNames) {
    const installedName =
      packageName === 'vscode-extension'
        ? 'ts7-lit-extension'
        : `@ts7-lit-analyzer/${packageName}`;
    await readFile(
      join(consumerDirectory, 'node_modules', installedName, 'package.json'),
      'utf8'
    );
  }

  const data = await readFile(
    join(
      consumerDirectory,
      'node_modules/@ts7-lit-analyzer/analyzer-core/dist/template/html-data.js'
    ),
    'utf8'
  );
  assert.match(data, /@vscode\/web-custom-data@0\.4\.13/);
  assert.match(data, /A space-separated list of the classes/);
  if (!release) {
    const extension = join(consumerDirectory, 'node_modules/ts7-lit-extension');
    for (const file of ['index.js', 'index.d.ts', 'THIRD_PARTY_NOTICES.txt']) {
      await readFile(join(extension, 'dist', file));
    }

    for (const directory of [
      '.test-dist',
      '.vscode-test',
      'src',
      'test',
      'fixtures',
    ]) {
      assert.equal(existsSync(join(extension, directory)), false, directory);
    }
  } else {
    assert.ok(
      !existsSync(join(consumerDirectory, 'node_modules/ts7-lit-extension'))
    );
  }

  const corePackage = await import(pathToFileURL(coreProbe).href);
  assert.ok(!('registrationLayout' in corePackage));
  assert.ok(!('successorView' in corePackage));
  for (const name of registryQueries) {
    assert.equal(typeof corePackage[name], 'function');
    assert.equal(corePackage[name], discoveryPackage[name]);
  }

  checkRegistrations(
    corePackage.createRegistryView(conflictResult),
    conflictResult
  );

  const conflictSession =
    await corePackage.createRegistrySession(registrationOptions);
  try {
    const analysis = corePackage.createTemplateAnalysisSession(
      conflictSession,
      {
        htmlTemplateTags: ['html'],
      }
    );

    const output = await analysis.analyzeFile(fileName);
    const valueStart = (tag: string) =>
      registrationSource.indexOf(
        '.value',
        registrationSource.indexOf('<' + tag)
      ) + 1;

    const [diagnostic] = output.diagnostics;
    assert.equal(output.diagnostics.length, 1);
    assert.equal(diagnostic.source, 'no-incompatible-type-binding');
    assert.equal(diagnostic.range.start, valueStart('x-alternate'));
    assert.equal(output.issues.length, 2);
    for (const [index, tag] of ['x-contested', 'x-scoped'].entries()) {
      const issue = output.issues[index];
      assert.equal(issue.code, 'unknown-template-component');
      assert.equal(issue.range.start, valueStart(tag));
    }
  } finally {
    await conflictSession.dispose();
  }

  assert.equal(corePackage.analyzerPackageVersion, expectedVersion);
  const unfinished = 'html`<x-ca';
  assert.equal(
    corePackage.possibleTemplate(unfinished, unfinished.length),
    true
  );
  assert.equal(corePackage.possibleTemplate('"plain"', 3), false);
  const registration = "customElements.define(/* name */ 'x-tile', Tile);";
  assert.equal(
    corePackage.possibleTagRename(registration, registration.indexOf('x-tile')),
    true
  );
  assert.equal(
    corePackage.possibleTagRename(registration, registration.indexOf('Tile')),
    false
  );
  await checkInstalledRegistry(corePackage, registryApp);
  const {isMarkupCompletionName} = corePackage;
  assert.equal(isMarkupCompletionName('élève_1.ready'), true);
  assert.equal(isMarkupCompletionName('@ready'), false);
  assert.equal(isMarkupCompletionName('é', 'initial'), true);
  assert.equal(isMarkupCompletionName('.', 'initial'), false);
  assert.equal(isMarkupCompletionName('.item_1', 'continuation'), true);
  assert.equal(isMarkupCompletionName(' ', 'continuation'), false);
  const {markupCompletionPrefix, isMarkupCompletionContinuation} = corePackage;
  const line = '😀 <x-card @item.ch';
  const start = line.indexOf('@') + 1;
  assert.deepEqual(markupCompletionPrefix(line, start, start + 1), {
    kind: 'event',
    start,
  });

  assert.ok(isMarkupCompletionContinuation('.ch'));
  assert.equal(isMarkupCompletionContinuation('ch='), false);
  assert.deepEqual(markupCompletionPrefix('size=""', 6), {
    kind: 'value',
    start: 6,
  });
  assert.equal(markupCompletionPrefix('.size=""', 7), undefined);

  const packedMarkup = [
    'export class PackedElement extends HTMLElement {',
    '  static properties={mode:{attribute:"draggable",type:String}};',
    '  declare mode: "freeze"|"move";',
    '  value:number=0;',
    '}',
    "customElements.define('packed-element', PackedElement);",
    'html`<p>`;',
    'html`<button class="action" type="submit">\nSave\n</button><packed-element draggable="move">\nMove\n</packed-element>`;',
  ].join('\n');
  const registrySession = await corePackage.createRegistrySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    rootFiles: ['/virtual/index.ts'],
    files: [
      {
        fileName: '/virtual/index.ts',
        text: packedMarkup,
      },
    ],
  });
  try {
    assert.ok(!('getTemplateBindingSemantics' in registrySession));
    assert.ok(!('contextFor' in corePackage));
    const view = await registrySession.collect();
    const analysis = corePackage.createTemplateAnalysisSession(
      registrySession,
      {htmlTemplateTags: ['html']}
    );
    const prefix = (name: string) => packedMarkup.indexOf(name) + name.length;
    const file = '/virtual/index.ts';
    const output = await analysis.analyzeFile(file);
    assert.deepEqual(output.diagnostics, []);
    assert.deepEqual(corePackage.folds(output.documents, packedMarkup), [
      {start: prefix('type="submit">'), end: packedMarkup.indexOf('</button>')},
      {
        start: prefix('draggable="move">'),
        end: packedMarkup.indexOf('</packed-element>'),
      },
    ]);

    const offset = prefix('<p>');
    assert.deepEqual(await analysis.closingTag(file, offset), {
      range: {start: offset, end: offset},
      newText: '</p>',
    });
    assert.match(
      (await analysis.hover(file, prefix('<bu'))).documentation,
      /button element/
    );
    assert.match(
      (await analysis.hover(file, prefix('<button cl'))).documentation,
      /classes/
    );
    for (const [name, expected] of [
      ['type="su', ['button', 'reset', 'submit']],
      ['draggable="mo', ['freeze', 'move']],
    ] as const) {
      const values = await analysis.complete(file, prefix(name));
      assert.deepEqual(
        values.map((item: {label: string}) => item.label),
        expected
      );
    }
    const declarations = async (path: string) =>
      readFile(
        join(
          consumerDirectory,
          'node_modules/@ts7-lit-analyzer',
          path + '.d.ts'
        ),
        'utf8'
      );
    const coreExports = await declarations('analyzer-core/dist/index');
    assert.match(coreExports, /BooleanBindingCompatibility/);
    assert.match(coreExports, /EventListenerCompatibility/);
    for (const path of [
      'analyzer-core/dist/index',
      'analyzer-core/dist/session',
      'analyzer-core/dist/server/connection',
      'analyzer-core/dist/server/declaration-navigation',
      'analyzer-core/dist/server/types',
      'analyzer-core/dist/template/analysis',
      'cem-analyzer/dist/index',
      'cem-analyzer/dist/registry/view',
    ]) {
      assert.doesNotMatch(
        await declarations(path),
        /TemplateBindingSemantics|SnapshotAccess|ProjectContext|typescript\/async|typescript\/ast/
      );
    }
    assert.doesNotMatch(
      await declarations('cem-analyzer/dist/index'),
      /BindingCompatibility|EventListenerCompatibility|BindingValueClassification/
    );
    const packed = view.byTagName('packed-element');
    assert.equal(packed?.declaration.name, 'PackedElement');
    assert.equal(
      corePackage.findProperty(packed, 'value')?.type?.text,
      'number'
    );
  } finally {
    await registrySession.dispose();
  }

  const lazySession = await discoveryPackage.createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    eagerness: 'lazy',
    retentionBound: 1,
    rootFiles: ['/virtual/index.ts'],
    files: [
      {
        fileName: '/virtual/index.ts',
        text: `export class PackedElement extends HTMLElement { value: number = 0; }
customElements.define('packed-element', PackedElement);`,
      },
    ],
  });
  try {
    assert.deepEqual((await lazySession.collect()).components, []);
    const scoped = await lazySession.collectScope(['/virtual/index.ts']);
    const indexed = scoped.components[0];
    assert.equal(indexed.declaration.tagName, 'packed-element');
    assert.equal(
      indexed.analysis.complete,
      discoveryPackage.AnalysisCapability.registration
    );
    const componentId = indexed.declarationEvidence.id;
    const enriched = await lazySession.enrich([componentId]);
    assert.equal(enriched.components[0].declaration.members[0].type, undefined);
    const query = await lazySession.getMemberType(componentId, 'value');
    assert.equal(query.text, 'number');
    const materialized = await lazySession.materializeTypes();
    assert.equal(
      materialized.components[0].declaration.members[0].type.text,
      'number'
    );
    const updated = await lazySession.update([]);
    assert.ok(updated.generation > materialized.generation);
  } finally {
    await lazySession.dispose();
  }

  const bin = join(consumerDirectory, 'node_modules/.bin/ts7-lit-analyzer');
  function runCli(...args: string[]) {
    const result = spawnSync(process.execPath, [bin, ...args], {
      cwd: consumerDirectory,
      encoding: 'utf8',
      timeout: 30000,
    });
    assert.ifError(result.error);
    assert.equal(result.stderr, '');
    return result;
  }

  const version = runCli('--version');
  assert.equal(version.status, 0);
  assert.equal(version.stdout, 'ts7-lit-analyzer ' + expectedVersion + '\n');

  const lit = join(consumerDirectory, 'node_modules/lit-html');
  await mkdir(lit);
  await writeFile(
    join(lit, 'package.json'),
    '{"name":"lit-html","types":"./index.d.ts"}'
  );
  await writeFile(
    join(lit, 'index.d.ts'),
    'export declare function html(parts: TemplateStringsArray, ...values: unknown[]): unknown;'
  );
  await writeFile(
    join(consumerDirectory, 'tsconfig.json'),
    '{"include":["*.ts"]}'
  );
  await writeFile(
    join(consumerDirectory, 'counter.ts'),
    "export class Counter extends HTMLElement { count = 0; }\ncustomElements.define('ui-counter', Counter);"
  );
  const prelude = "import {html} from 'lit-html';\nimport './counter.js';";

  for (const [name, expression] of [
    ['valid', '1'],
    ['invalid', "'bad'"],
  ] as const) {
    await writeFile(
      join(consumerDirectory, name + '.ts'),
      prelude +
        '\nhtml`<ui-counter .count=${' +
        expression +
        '}></ui-counter>`;'
    );
    if (release && name === 'valid') {
      assert.match(await example('analyzer-core'), /ui-counter/);
      const quickStart = runCli();
      assert.equal(quickStart.status, 0, quickStart.stdout);
      assert.match(quickStart.stdout, /0 problems/);
    }
  }
  const valid = runCli('valid.ts');
  assert.equal(valid.status, 0);
  assert.match(
    valid.stdout,
    /✔ 0 problems \(0 errors, 0 warnings\)\nChecked 1 file\. 0 affected files\./
  );
  const invalid = runCli('invalid.ts', '--no-color');
  assert.equal(invalid.status, 1, invalid.stdout);
  assert.match(
    invalid.stdout,
    /Errors\n\ninvalid\.ts\n  3:19–3:24.*no-incompatible-type-binding/
  );
  assert.match(
    invalid.stdout,
    /✖ 1 problem \(1 error, 0 warnings\)\nChecked 1 file\. 1 affected file\./
  );
  const eventFile = 'event.ts';
  await writeFile(
    join(consumerDirectory, eventFile),
    prelude + '\nhtml`<button @mystery=${() => {}}>Test</button>`;'
  );

  for (const [value, level] of [
    ['0', 'off'],
    ['false', 'off'],
    ['1', 'warning'],
    ['true', 'warning'],
    ['2', 'error'],
  ]) {
    const report = runCli(
      eventFile,
      '--format',
      'list',
      '--no-color',
      '--rules.no-unknown-event',
      value
    );

    assert.equal(report.status, level === 'error' ? 1 : 0, report.stdout);
    if (level === 'off') {
      assert.doesNotMatch(report.stdout, /no-unknown-event/);
    } else {
      assert.ok(
        report.stdout.includes('  ' + level + "  Unknown event 'mystery'"),
        report.stdout
      );
      assert.match(report.stdout, /no-unknown-event/);
    }
  }

  const root = consumerDirectory;
  const config = join(root, 'tsconfig.json');
  const shared = join(root, 'shared.json');
  const older = join(root, 'older.json');
  const dataFile = join(root, 'names.json');
  const first = join(root, 'a.ts');
  const last = join(root, 'z.ts');
  const pluginDir = join(root, 'node_modules', 'inert-plugin');
  await mkdir(pluginDir);
  await writeFile(
    join(pluginDir, 'index.js'),
    "require('node:fs').writeFileSync(__dirname+'/loaded','loaded');"
  );
  const options = {
    name: 'ts7-lit-analyzer',
    htmlTemplateTags: ['view'],
    customHtmlData: './names.json',
    rules: {'no-incompatible-type-binding': 'warn'},
  };
  await writeFile(
    older,
    JSON.stringify({
      compilerOptions: {plugins: [{name: 'ts7-lit-analyzer', disable: true}]},
    })
  );
  await writeFile(
    shared,
    '// inherited\n' +
      JSON.stringify({
        extends: './older',
        compilerOptions: {plugins: [{name: 'inert-plugin'}, options]},
      })
  );
  await writeFile(
    config,
    JSON.stringify({extends: './shared', include: ['*.ts']})
  );
  await writeFile(
    dataFile,
    JSON.stringify({
      version: 1.1,
      tags: [
        {
          name: 'button',
          attributes: [{name: 'tone', values: [{name: 'dark'}]}],
        },
      ],
    })
  );
  const source = prelude + '\r\nview`🙂<button tone="other"></button>`;';
  await writeFile(first, source);
  await writeFile(last, source);
  const args = [
    '--max-warnings',
    '0',
    '--fail-fast',
    '--fail-on-incomplete',
    '--format',
    'list',
    'a.ts',
    'z.ts',
  ];
  const direct = await corePackage.createRegistrySession({
    mode: 'consumer',
    eagerness: 'lazy',
    configFileName: config,
    currentDirectory: root,
  });
  try {
    const result = await corePackage
      .createTemplateAnalysisSession(direct, {
        htmlTemplateTags: options.htmlTemplateTags,
        rules: options.rules,
        htmlData: [
          {tag: 'button', attributes: [{name: 'tone', values: ['dark']}]},
        ],
      })
      .analyzeFile(first);
    assert.deepEqual(result.issues, []);
    assert.equal(result.diagnostics.length, 1);
    const diagnostic = result.diagnostics[0];
    assert.equal(diagnostic.source, 'no-incompatible-type-binding');
    assert.equal(diagnostic.severity, 'warning');
    assert.equal(diagnostic.range.start, source.indexOf('tone'));
    const check = runCli(...args, '--no-color');
    assert.equal(check.status, 1);
    assert.ok(check.stdout.includes(diagnostic.message));
    assert.match(
      check.stdout,
      /a.ts:3:16–3:20.*warning.*no-incompatible-type-binding/
    );
    assert.match(check.stdout, /Checked 1 of 2/);
    const out = join(root, 'ci.txt');
    await writeFile(out, 'old');
    const saved = runCli(...args, '--out-file', out);
    assert.equal(saved.stdout, '');
    assert.equal(saved.status, 1);
    assert.equal(await readFile(out, 'utf8'), check.stdout);
  } finally {
    await direct.dispose();
  }
  const nested = join(root, 'nested');
  await mkdir(nested);
  const runNested = (argv: string[], preload: string[] = []) =>
    spawnSync(process.execPath, [...preload, bin, '--project', '..', ...argv], {
      cwd: nested,
      encoding: 'utf8',
    });
  const nestedReport = runNested(['../a.ts', '--no-color', '--format', 'list']);
  assert.equal(nestedReport.status, 0, nestedReport.stderr);
  assert.match(
    nestedReport.stdout,
    /\.\.\/a.ts:3:16–3:20.*warning.*no-incompatible-type-binding/
  );
  assert.equal(existsSync(join(pluginDir, 'loaded')), false);
  const ci = [
    '../a.ts',
    '--max-warnings',
    '0',
    '--quiet',
    '--out-file',
    'result.md',
    '--format',
    'markdown',
    '--debug',
  ];
  const result = runNested(ci);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /profile default/);
  const saved = await readFile(join(nested, 'result.md'), 'utf8');
  assert.match(saved, /--max-warnings 0/);
  assert.match(saved, /0 errors. 1 warning/);
  assert.doesNotMatch(saved, /debug|no-incompatible-type-binding/);
  await writeFile(
    join(root, 'issue.ts'),
    prelude + '\nview`<div>${missing}</div>`;'
  );
  for (const enforce of [false, true]) {
    const args = ['../issue.ts', ...(enforce ? ['--fail-on-incomplete'] : [])];
    const summary = runNested(args);
    assert.equal(summary.status, enforce ? 1 : 0, summary.stderr);
    assert.match(summary.stdout, /· 1 incomplete\nChecked 1 file/);
    assert.ok(summary.stdout.endsWith('Use --show-incomplete for details.\n'));
    assert.doesNotMatch(summary.stdout, /binding-type-unavailable/);

    const gap = runNested([...args, '--show-incomplete']);
    assert.equal(gap.status, summary.status, gap.stderr);
    assert.match(gap.stdout, /binding-type-unavailable/);
    assert.match(gap.stdout, /· 1 incomplete/);
    assert.doesNotMatch(gap.stdout, /--show-incomplete|Incomplete coverage —/);
  }
  const injection = join(nested, 'fail-replace.mjs');
  await writeFile(
    injection,
    "import fs from 'node:fs/promises';import {syncBuiltinESMExports} from 'node:module';fs.rename=async()=>{throw new Error('injected rename failure')};syncBuiltinESMExports();"
  );
  const rejected = runNested(ci, ['--import', injection]);
  assert.equal(rejected.status, 2, rejected.stderr);
  assert.match(rejected.stderr, /injected rename failure/);
  assert.equal(rejected.stdout, '');
  assert.equal(await readFile(join(nested, 'result.md'), 'utf8'), saved);
  assert.equal(
    (await readdir(nested)).some((name) => name.startsWith('.lit-')),
    false
  );
  await writeFile(
    first,
    prelude + '\nview`<style>a { wrong-ink: red }</style>`;'
  );
  const css = runCli(
    'a.ts',
    '--rules.no-invalid-css=error',
    '--format',
    'list',
    '--no-color'
  );
  assert.equal(css.status, 1, css.stderr);
  assert.match(css.stdout, /wrong-ink.*no-invalid-css/);
  await writeFile(first, source);
  const original = await readFile(shared);
  await writeFile(
    shared,
    JSON.stringify({
      compilerOptions: {plugins: [{...options, skipCssChecks: false}]},
    })
  );
  const unsupported = runNested(ci);
  assert.equal(unsupported.status, 2);
  assert.match(unsupported.stderr, /skipCssChecks.*rules/);
  assert.equal(unsupported.stdout, '');
  assert.equal(await readFile(join(nested, 'result.md'), 'utf8'), saved);
  await writeFile(shared, original);
  const parentLink = join(temporaryDirectory, 'linked');
  await symlink(root, parentLink, 'dir');
  for (const file of [first, last, config, shared, older, dataFile]) {
    const bytes = await readFile(file);
    const hard = file + '.hard';
    const soft = file + '.link';
    await link(file, hard);
    await symlink(file, soft);
    for (const output of [
      file,
      './node_modules/../' + basename(file),
      soft,
      hard,
      join(parentLink, basename(file)),
    ]) {
      const rejected = spawnSync(
        process.execPath,
        [
          bin,
          ...args,
          '--rules.no-incompatible-type-binding=error',
          '--out-file',
          output,
        ],
        {cwd: root, encoding: 'utf8'}
      );
      assert.equal(rejected.status, 2, rejected.stderr);
      assert.equal(rejected.stdout, '');
      assert.match(rejected.stderr, /--out-file.*conflicts/);
      assert.deepEqual(await readFile(file), bytes);
      assert.equal(await readlink(soft), file);
      assert.equal((await stat(hard)).ino, (await stat(file)).ino);
    }
  }
  assert.equal(
    (await readdir(root)).some((path) => path.startsWith('.lit-')),
    false
  );
  await writeFile(config, '{"include":["*.ts"]}');
  assert.equal(runCli('valid.ts').stdout, valid.stdout);
  assert.equal(runCli('invalid.ts', '--no-color').stdout, invalid.stdout);
  for (const flag of ['--version', '--help'])
    assert.equal(
      spawnSync(process.execPath, [bin, flag], {cwd: temporaryDirectory})
        .status,
      0
    );
} finally {
  await rm(temporaryDirectory, {recursive: true, force: true});
}

function findPackageManifest(entryPoint: string): string {
  let directory = dirname(entryPoint);
  while (true) {
    const manifest = join(directory, 'package.json');
    if (
      existsSync(manifest) &&
      JSON.parse(readFileSync(manifest, 'utf8')).name
    ) {
      return manifest;
    }
    const parent = dirname(directory);
    if (parent === directory) {
      throw new Error(`Cannot locate package manifest for ${entryPoint}`);
    }
    directory = parent;
  }
}

type Discovery = typeof import('../packages/cem-analyzer/dist/index.js');
type Core = typeof import('../packages/analyzer-core/dist/index.js');

/** Use only the package loaded by the temporary installation. */
async function checkInstalledRegistry(api: Discovery | Core, app: string) {
  const dist = join(app, '../node_modules/metadata-kit/dist');
  const js = join(dist, 'base.js');
  const declaration = join(dist, 'base.d.ts');
  const original = await readFile(js, 'utf8');
  const rebuilt = original.replace("'appearance'", "'display-mode'");
  assert.notEqual(rebuilt, original);

  function view(result: DiscoveryResult | RegistryView) {
    return 'byTagName' in result ? result : api.createRegistryView(result);
  }

  function verify(current: RegistryView, alias: string, missing: string) {
    const card = current.byTagName('x-direct');
    assert.ok(card);
    assert.equal(current.byDeclarationId(card.declarationEvidence.id), card);
    const variant = api.findProperty(card, 'variant');
    assert.ok(variant);
    assert.equal(api.resolveAttribute(card, alias)?.property, variant);
    assert.equal(api.resolveAttribute(card, missing), undefined);
    assert.equal(api.memberDeclaration(card, 'variant')?.fileName, declaration);
    assert.equal(api.findProperty(card, 'amount')?.type?.text, 'number');
    assert.equal(api.superclassReference(card)?.name, 'Base');
    assert.equal(api.superclassReference(card)?.package, 'metadata-kit');
    assert.equal(api.superclassReference(card)?.module, declaration);
    assert.equal(api.findEvent(card, 'changed')?.description, 'Value changed.');
    assert.equal(
      api.findSlot(card, 'heading')?.description,
      'Heading content.'
    );

    for (const name of ['changed', 'heading']) {
      const evidence: DocumentationEvidence | undefined =
        card.documentationEvidence?.find((item) => item.name === name);

      assert.equal(evidence?.fileName, declaration);
      assert.equal(evidence?.inheritanceDepth, 1);
    }

    return card;
  }

  const options = {
    mode: 'consumer' as const,
    currentDirectory: app,
    configFileName: 'tsconfig.json',
    retentionBound: 0,
  };

  const create =
    'createDiscoverySession' in api
      ? api.createDiscoverySession
      : api.createRegistrySession;

  function openLazy() {
    const input = {...options, eagerness: 'lazy' as const};
    return 'createDiscoverySession' in api
      ? api.createDiscoverySession(input)
      : api.createRegistrySession(input);
  }

  for (const eagerness of ['eager', 'lazy'] as const) {
    const lazy = eagerness === 'lazy' ? await openLazy() : undefined;
    const session = lazy ?? (await create(options));

    async function collect() {
      if (lazy) {
        const scope = view(await lazy.collectScope([join(app, 'view.ts')]));
        const card = scope.byTagName('x-direct');
        assert.ok(card);
        await lazy.enrich([card.declarationEvidence.id]);
        return view(await lazy.materializeTypes());
      }

      return view(await session.collect());
    }

    try {
      const first = await collect();
      const prior = verify(first, 'appearance', 'display-mode');
      const peer = first.byTagName('x-peer');
      assert.ok(peer);

      await writeFile(js, rebuilt);
      await session.update([]);
      const next = await collect();
      const current = verify(next, 'display-mode', 'appearance');
      assert.notEqual(current, prior);
      assert.equal(
        current.declarationEvidence.id,
        prior.declarationEvidence.id
      );

      const refreshedPeer = next.byTagName('x-peer');
      assert.ok(refreshedPeer);
      assert.deepEqual(refreshedPeer.declaration, peer.declaration);
      assert.deepEqual(
        refreshedPeer.declarationEvidence,
        peer.declarationEvidence
      );

      assert.deepEqual(next.project, first.project);
      assert.notEqual(next.snapshotId, first.snapshotId);
      assert.ok(next.generation > first.generation);
      assert.equal(verify(first, 'appearance', 'display-mode'), prior);

      // A supplemental rebuild can invalidate the entire recovery proof.
      // An edit confined to the consumer preserves both installed records.
      const fileName = join(app, 'view.ts');
      const text = await readFile(fileName, 'utf8');
      const edited = view(
        await session.update([{fileName, text: text + '\n'}])
      );

      assert.equal(edited.byTagName('x-peer'), refreshedPeer);
      assert.equal(edited.byTagName('x-direct'), current);
      assert.deepEqual(edited.overlayFiles, [fileName]);
      assert.deepEqual(next.overlayFiles, []);

      const fresh = await create(options);
      try {
        const freshView = view(await fresh.collect());
        const rebuiltCard = verify(freshView, 'display-mode', 'appearance');

        assert.deepEqual(current.bindingEvidence, rebuiltCard.bindingEvidence);
        assert.deepEqual(
          current.declarationEvidence,
          rebuiltCard.declarationEvidence
        );
        assert.deepEqual(
          current.documentationEvidence,
          rebuiltCard.documentationEvidence
        );
        assert.deepEqual(current.analysis, rebuiltCard.analysis);
      } finally {
        await fresh.dispose();
      }
    } finally {
      await session.dispose();
      await writeFile(js, original);
    }
  }
}

function checkRegistrations(view: RegistryView, input: DiscoveryResult) {
  const [first, second] = input.components;
  assert.equal(view.components().length, 2);
  assert.equal(view.components()[0], first);
  assert.equal(view.components()[1], second);
  assert.equal(first.declaration.name, 'Primary');
  assert.equal(second.declaration.name, 'Other');
  assert.equal(first.declaration.tagName, 'x-contested');
  assert.equal(second.declaration.tagName, 'x-contested');
  assert.equal(view.byTagName('x-contested'), first);
  assert.equal(view.byTagName('x-alternate'), first);
  assert.equal(view.byTagName('x-scoped'), second);
  assert.equal(view.byTagName('x-missing'), undefined);
  assert.equal(view.byDeclarationId('missing'), undefined);

  for (const record of input.components) {
    assert.equal(view.byDeclarationId(record.declarationEvidence.id), record);
    assert.equal(record.registrations[0].scope, 'global');
    assert.equal(record.registrations[0].fileName, '/virtual/register.ts');
  }

  assert.equal(second.registrations[1].scope, 'custom');
  assert.equal(
    second.registrations[1].registryDeclarationId,
    '/virtual/register.ts#scope'
  );

  assert.equal(view.issues[0], input.issues[0]);
  assert.equal(view.issues[0].moduleSpecifier, './missing.js');
}
