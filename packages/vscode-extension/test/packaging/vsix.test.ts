import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import {isBuiltin} from 'node:module';
import {tmpdir} from 'node:os';
import {basename, join} from 'node:path';
import {createHash} from 'node:crypto';
import {afterAll, beforeAll, describe, test} from 'vitest';
import {parseSync, Visitor} from 'rolldown/utils';
import {ruleIds} from '@ts7-lit-analyzer/analyzer-core/project-settings';

import {assertContained} from './installed.js';
import {installedTest, runDesktopDriver} from '../helpers/desktop-driver.js';
import {extensionRoot} from '../helpers/native-preview.js';

const notices = 'THIRD_PARTY_NOTICES.txt';
const schemaFile = 'project-settings.schema.json';
const analyzeCommand = 'ts7LitAnalyzer.analyzeActiveFile';

function verifyImports(code: string) {
  const parsed = parseSync('index.js', code);
  assert.deepEqual(parsed.errors, []);
  function check(id: unknown) {
    assert.ok(
      typeof id === 'string' && (id === 'vscode' || isBuiltin(id)),
      'Unexpected external module: ' + String(id)
    );
  }
  new Visitor({
    ImportDeclaration(node) {
      check(node.source.value);
    },
    ExportNamedDeclaration(node) {
      if (node.source) check(node.source.value);
    },
    ExportAllDeclaration(node) {
      check(node.source.value);
    },
    ImportExpression(node) {
      check(node.source.type === 'Literal' && node.source.value);
    },
    CallExpression(node) {
      if (
        node.callee.type === 'Identifier' &&
        ['require', '__require'].includes(node.callee.name)
      ) {
        const arg = node.arguments[0];
        check(arg?.type === 'Literal' && arg.value);
      }
    },
  }).visit(parsed.program);
}

async function verifyRuntime(root: string) {
  await assertContained(root);
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  assert.ok(
    pkg.extensionDependencies?.includes('TypeScriptTeam.native-preview'),
    'Missing native-preview extension dependency'
  );

  const matches = (item: {command: string}) => item.command === analyzeCommand;
  assert.deepEqual(
    pkg.contributes.commands?.filter(matches),
    [
      {
        command: analyzeCommand,
        category: 'TypeScript 7 Lit Analyzer',
        title: 'Analyze Active File',
      },
    ],
    'Missing or duplicate active file command'
  );

  const palette = pkg.contributes.menus.commandPalette.filter(matches);
  assert.equal(palette.length, 1);
  assert.match(palette[0].when, /resourceScheme == file/);
  for (const language of [
    'typescript',
    'typescriptreact',
    'javascript',
    'javascriptreact',
  ]) {
    assert.match(
      palette[0].when,
      new RegExp('resourceLangId == ' + language + '\\b')
    );
  }

  assert.deepEqual(pkg.contributes.jsonValidation, [
    {
      fileMatch: [
        'tsconfig.json',
        'tsconfig.*.json',
        'jsconfig.json',
        'jsconfig.*.json',
      ],
      url: './dist/' + schemaFile,
    },
  ]);

  const packagedSchema = await readFile(join(root, 'dist', schemaFile));
  assert.deepEqual(
    packagedSchema,
    await readFile(join(extensionRoot, 'src', schemaFile)),
    'Packaged project settings schema differs from its source'
  );

  const schema = JSON.parse(packagedSchema.toString('utf8'));
  const plugin = schema.properties.compilerOptions.properties.plugins.items;
  assert.deepEqual(plugin.if, {
    type: 'object',
    required: ['name'],
    properties: {name: {const: 'ts7-lit-analyzer'}},
  });

  const settings = plugin.then.properties;
  assert.equal(settings.rules.$ref, '#/definitions/rules');
  assert.deepEqual(
    schema.definitions.rules.properties,
    Object.fromEntries(ruleIds.map((id) => [id, {$ref: '#/definitions/level'}]))
  );

  const scalar = {$ref: '#/definitions/scalar'};
  assert.deepEqual(schema.definitions.level.anyOf, [
    scalar,
    {type: 'array', minItems: 1, maxItems: 1, items: scalar},
  ]);

  assert.deepEqual(schema.definitions.scalar.enum, [
    'off',
    'warn',
    'error',
    'warning',
    'on',
    false,
    true,
    0,
    1,
    2,
  ]);

  const [pattern] = Object.keys(plugin.then.patternProperties);
  assert.deepEqual(plugin.then.patternProperties[pattern].not, {});
  const invalid = new RegExp(pattern);
  for (const key of [
    'skipCssChecks',
    'skipMissingImports',
    'skipUnknownTags',
    'skipUnknownAttributes',
    'skipUnknownProperties',
    'skipUnknownSlots',
    'skipTypeChecking',
    'checkUnknownEvents',
  ]) {
    assert.equal(Object.hasOwn(settings, key), false);
    assert.match(key, invalid);
  }

  const grammars = ['ts', 'tsx', 'js', 'js.jsx'].flatMap((host) => [
    'lit.templates.' + host,
    'lit.substitutions.' + host,
  ]);
  assert.deepEqual(
    pkg.contributes.grammars.map(
      (entry: {scopeName: string}) => entry.scopeName
    ),
    grammars,
    'Missing grammar contribution'
  );
  for (const entry of pkg.contributes.grammars) {
    assert.equal(entry.path, './dist/' + entry.scopeName + '.json');
    const grammar = await readFile(join(root, entry.path), 'utf8');
    assert.equal(
      grammar,
      await readFile(join(extensionRoot, entry.path), 'utf8'),
      'Broken grammar'
    );
    assert.equal(JSON.parse(grammar).scopeName, entry.scopeName);
  }

  const assets = [
    'NOTICE.md',
    'vscode-lit-html.LICENSE',
    'vscode-styled-components.LICENSE',
  ];
  assert.deepEqual((await readdir(join(root, 'syntaxes'))).sort(), assets);
  for (const file of assets) {
    const text = await readFile(join(root, 'syntaxes', file), 'utf8');
    assert.equal(
      text,
      await readFile(join(extensionRoot, 'syntaxes', file), 'utf8'),
      'Missing grammar attribution'
    );
    assert.match(text, file === 'NOTICE.md' ? /a518bf7/ : /Copyright/);
  }

  assert.equal(pkg.main, './dist/index.js');
  assert.equal(pkg.icon, 'icon.png');
  const imageBase =
    'https://raw.githubusercontent.com/ts7-lit-analyzer/ts7-lit-analyzer/main/packages/vscode-extension/';
  const guide = await readFile(join(extensionRoot, 'MARKETPLACE.md'), 'utf8');
  const readme = await readFile(join(root, 'readme.md'), 'utf8');
  assert.ok(
    readme.includes(`src="${imageBase}media/live-bindings.gif"`),
    'Missing live bindings demo'
  );
  assert.doesNotMatch(
    readme,
    /icon\.png/,
    'Duplicate extension icon in README'
  );
  assert.equal(
    readme.replaceAll(imageBase, ''),
    guide,
    'Packaged README differs from the Marketplace description'
  );
  assert.deepEqual(
    await readFile(join(root, pkg.icon)),
    await readFile(join(extensionRoot, pkg.icon)),
    'Packaged icon differs from the extension icon'
  );
  assert.deepEqual((await readdir(root)).map((s) => s.toLowerCase()).sort(), [
    'dist',
    'icon.png',
    'license.txt',
    'package.json',
    'readme.md',
    'syntaxes',
  ]);
  assert.deepEqual(
    (await readdir(join(root, 'dist'))).sort(),
    [
      notices,
      'index.js',
      schemaFile,
      ...grammars.map((name) => name + '.json'),
    ].sort()
  );
  assert.equal(
    await readFile(join(root, 'LICENSE.txt'), 'utf8'),
    await readFile(join(extensionRoot, 'LICENSE'), 'utf8')
  );
  const text = await readFile(join(root, 'dist', notices), 'utf8');
  for (const name of [
    '@jridgewell/sourcemap-codec',
    '@vscode/web-custom-data',
    'entities',
    'parse5',
    'rolldown',
    'semver',
    'typescript',
    'vscode-jsonrpc',
    'vscode-css-languageservice',
    'vscode-languageserver-textdocument',
    '@vscode/l10n',
  ]) {
    assert.ok(text.includes(name + '@'), 'Missing license for ' + name);
  }
  assert.ok(text.includes('typescript@7.1.0-beta'));
  assert.equal(
    text,
    await readFile(join(extensionRoot, 'dist', notices), 'utf8')
  );
  const code = await readFile(join(root, pkg.main), 'utf8');
  assert.doesNotMatch(
    code,
    /^\/\/# sourceMappingURL=/m,
    'Unexpected source map'
  );
  verifyImports(code);
  assert.ok(
    code.includes('A space-separated list of the classes'),
    'Missing offline HTML data'
  );
  assert.ok(
    code === (await readFile(join(extensionRoot, 'dist/index.js'), 'utf8')),
    'Packaged code differs from the built entry'
  );
}

describe('VSIX verification rejects incomplete artifacts and installs the original', () => {
  let temp: string;
  let archive: string;
  let root: string;

  beforeAll(async () => {
    temp = await mkdtemp(join(tmpdir(), 'lit-package-test-'));
    const release = process.env.LIT_RELEASE_DIR;
    const manifest = JSON.parse(
      await readFile(join(extensionRoot, 'package.json'), 'utf8')
    );
    archive = release
      ? join(release, manifest.name + '-' + manifest.version + '.vsix')
      : join(temp, 'release.vsix');
    await assertContained(join(extensionRoot, 'dist'));
    if (release) {
      const hashes = JSON.parse(
        await readFile(join(release, 'hashes.json'), 'utf8')
      );
      assert.equal(
        createHash('sha256')
          .update(await readFile(archive))
          .digest('hex'),
        hashes[basename(archive)]
      );
    } else {
      execFileSync('pnpm', ['run', 'package:vsix', '--out', archive], {
        cwd: extensionRoot,
        stdio: 'inherit',
      });
    }
    execFileSync('unzip', ['-q', archive, '-d', temp]);
    root = join(temp, 'extension');
    assert.equal(
      JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version,
      manifest.version
    );
    await verifyRuntime(root);
    assert.match(
      await readFile(join(temp, 'extension.vsixmanifest'), 'utf8'),
      /Id="Microsoft\.VisualStudio\.Code\.ExtensionDependencies" Value="TypeScriptTeam\.native-preview"/
    );
  });

  afterAll(async () => {
    if (temp) await rm(temp, {recursive: true, force: true});
  });

  async function corrupt(
    path: string,
    change: (text: string) => string,
    error: RegExp
  ) {
    const file = join(root, path);
    const original = await readFile(file, 'utf8');
    try {
      await writeFile(file, change(original));
      await assert.rejects(verifyRuntime(root), error);
    } finally {
      await writeFile(file, original);
    }
  }

  test('reject a missing project settings schema', async () => {
    const file = join(root, 'dist', schemaFile);
    const backup = join(temp, schemaFile);
    await rename(file, backup);
    try {
      await assert.rejects(verifyRuntime(root), {code: 'ENOENT', path: file});
    } finally {
      await rename(backup, file);
    }
  });

  test('reject a missing active file command', () =>
    corrupt(
      'package.json',
      (text) => {
        const pkg = JSON.parse(text);
        pkg.contributes.commands = pkg.contributes.commands.filter(
          (item: {command: string}) => item.command !== analyzeCommand
        );

        return JSON.stringify(pkg);
      },
      /Missing or duplicate active file command/
    ));

  test('reject missing injections', () =>
    corrupt(
      'package.json',
      (text) => {
        const pkg = JSON.parse(text);
        pkg.contributes.grammars.pop();
        return JSON.stringify(pkg);
      },
      /Missing grammar contribution/
    ));
  test('reject broken includes', () =>
    corrupt(
      'dist/lit.templates.ts.json',
      (text) => text.replace('source.css', 'missing.language'),
      /Broken grammar/
    ));
  test('reject missing grammar licenses', () =>
    corrupt(
      'syntaxes/vscode-lit-html.LICENSE',
      () => '',
      /Missing grammar attribution/
    ));
  test('reject an omitted source map reference', () =>
    corrupt(
      'dist/index.js',
      (text) => text + '\n//# sourceMappingURL=index.js.map',
      /Unexpected source map/
    ));
  test('reject external runtime imports', () =>
    corrupt(
      'dist/index.js',
      (text) => text + "\nimport 'typescript/async';",
      /Unexpected external module: typescript\/async/
    ));
  test('reject missing attribution', () =>
    corrupt(
      join('dist', notices),
      (text) => text.split('vscode-jsonrpc@')[0]!,
      /Missing license for vscode-jsonrpc/
    ));
  test('require Native Preview', () =>
    corrupt(
      'package.json',
      (text) => {
        const pkg = JSON.parse(text);
        delete pkg.extensionDependencies;
        return JSON.stringify(pkg);
      },
      /Missing native-preview extension dependency/
    ));
  test('reject links outside the deployment', async () => {
    const link = join(root, 'link');
    await symlink(archive, link);
    try {
      await assert.rejects(verifyRuntime(root), /Unexpected link/);
    } finally {
      await rm(link);
    }
  });
  test('exercise installed production entry', installedTest, (context) =>
    runDesktopDriver(context, {
      script: join(import.meta.dirname, 'installed.ts'),
      args: [archive],
    })
  );
});
