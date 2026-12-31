import {renameSync, symlinkSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {API, Program} from 'typescript/async';
import {
  connectToServer,
  type ServerProject,
} from '@ts7-lit-analyzer/analyzer-core/server';
import assert from 'node:assert/strict';
import {test, vi, type TestContext} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '@ts7-lit-analyzer/analyzer-core';
import {createTestProject} from '../../../tests/project-builder.js';

const lib = 'node_modules/ui-kit/';
const button =
  "export class Button extends HTMLElement {} customElements.define('ui-button',Button)";
const markup =
  "import './empty.js'; html`😀<ui-button></ui-button><ui-buton></ui-buton>`";
const entry = {types: './button.d.ts', import: './button.js'};
async function fixture(
  t: TestContext,
  eagerness: 'lazy' | 'eager' = 'lazy',
  extra = '',
  metadata?: {
    allowRead?: (file: string) => boolean;
    observe?: (kind: 'reads' | 'parses') => void;
  }
) {
  const {root, write} = createTestProject(t.onTestFinished);
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'esnext',
        moduleResolution: 'bundler',
        types: [],
      },
      files: ['app.ts', 'other.ts'],
    })
  );
  write(
    'package.json',
    JSON.stringify({type: 'module', devDependencies: {'ui-kit': '1'}})
  );
  const other = write('other.ts', 'export {}');
  write('empty.ts', 'export {}');
  const text = extra + markup;
  const file = write('app.ts', text);
  const pkg = (exports: Record<string, unknown>) =>
    write(
      lib + 'package.json',
      JSON.stringify({
        name: 'ui-kit',
        type: 'module',
        version: '1.0.0',
        exports,
        customElements: './custom-elements.json',
      })
    );
  pkg({'.': entry});
  write(
    lib + 'button.d.ts',
    "export declare class Button extends HTMLElement {} declare global {interface HTMLElementTagNameMap {'ui-button': Button}}"
  );
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness,
    ...(metadata && {metadata}),
  });
  t.onTestFinished(() => registry.dispose());
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
    rules: {'no-unknown-tag-name': 'warn', 'no-missing-import': 'warn'},
  });
  const start = text.indexOf('ui-button');
  const completion = async () =>
    (
      await session.complete(file, start + 3, {dependencyTag: 'ui-button'})
    ).find((item) => item.label === 'ui-button');
  const diagnostics = async () =>
    (await session.analyzeFile(file)).diagnostics.map((item) => item.source);
  return {
    root,
    other,
    write,
    pkg,
    completion,
    diagnostics,
    start,
    registry,
    file,
    session,
  };
}
const unknown = 'no-unknown-tag-name';
const missing = 'no-missing-import';
test('dependency batches preserve sorted suggestions and keep competing registrations ambiguous', async (t) => {
  const {write, file, start, session, completion} = await fixture(t, 'lazy');
  const names = ['z-kit', 'b-kit', 'c-kit', 'd-kit', 'a-kit'];
  write(
    'package.json',
    JSON.stringify({
      type: 'module',
      devDependencies: Object.fromEntries(names.map((name) => [name, '1'])),
    })
  );
  for (const name of names) {
    const dir = 'node_modules/' + name + '/';
    write(
      dir + 'package.json',
      JSON.stringify({name, type: 'module', exports: './index.js'})
    );
    write(
      dir + 'index.js',
      button +
        ";export class Other extends HTMLElement {} customElements.define('ui-" +
        name +
        "',Other)"
    );
  }
  const items = await session.complete(file, start + 3);
  assert.deepEqual(
    items
      .map((item) => item.label)
      .filter((label) => names.includes(label.slice(3))),
    names.toSorted().map((name) => 'ui-' + name)
  );
  const shared = await completion();
  assert.equal(shared?.dependency?.source, names.toSorted().join(', '));
  assert.equal(shared?.registration?.edit, undefined);
});

for (const mode of ['lazy', 'eager'] as const) {
  test(
    'separates package suggestions and confirmed registrations in ' + mode,
    async (t) => {
      const {write, pkg, completion, diagnostics, start} = await fixture(
        t,
        mode
      );
      write(lib + 'button.js', 'bootstrap()');
      write(lib + 'custom-elements.json', '{');
      assert.deepEqual(await diagnostics(), [unknown, unknown]);
      const suggestion = await completion();
      assert.deepEqual(suggestion?.range, {start, end: start + 9});
      assert.equal(suggestion?.dependency?.evidence, 'map');
      write(lib + 'button.js', 'export class Button extends HTMLElement {}');
      assert.equal((await completion())?.dependency?.specifier, undefined);
      write(lib + 'button.js', button);
      assert.deepEqual(await diagnostics(), [missing, unknown]);
      assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
      pkg({'.': entry, './alias': entry});
      assert.equal((await completion())?.dependency?.specifier, undefined);
      pkg({'.': entry});
      assert.equal((await completion())?.dependency?.evidence, 'registration');
      write(lib + 'button.js', 'const customElements = fake; ' + button);
      assert.deepEqual(await diagnostics(), [unknown, unknown]);
    }
  );
}
test('a large dependency cannot exhaust the next package’s file budget', async (t) => {
  const {write, completion, diagnostics} = await fixture(t);
  write(
    'package.json',
    JSON.stringify({
      peerDependencies: {huge: '1'},
      optionalDependencies: {'ui-kit': '1'},
    })
  );
  write(
    'node_modules/huge/package.json',
    JSON.stringify({
      name: 'huge',
      exports: Object.fromEntries(
        Array.from({length: 2050}, (_, i) => ['./' + i, './' + i + '.js'])
      ),
    })
  );
  write(lib + 'button.js', button);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
});
test('a static path through a cyclic barrel settles presence until its implementation disappears', async (t) => {
  const {write, pkg, diagnostics} = await fixture(
    t,
    'lazy',
    "import 'ui-kit/icon'; "
  );
  pkg({'.': entry, './icon': {types: './icon.d.ts', import: './icon.js'}});
  write(lib + 'icon.d.ts', 'export {}');
  write(lib + 'icon.js', "export * from './button.js'");
  write(lib + 'button.js', "import './icon.js'; " + button);
  assert.deepEqual(await diagnostics(), [unknown]);
  write(lib + 'icon.js', 'export {}');
  write(lib + 'button.js', button);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  write(lib + 'icon.js', 'import(name)');
  assert.deepEqual(await diagnostics(), [unknown]);
});

test('definition metadata names the bootstrap, while only JS registration changes diagnostics', async (t) => {
  const {write, pkg, completion, diagnostics} = await fixture(t);
  write(lib + 'button.js', "export * from './boot.js'");
  write(lib + 'boot.js', 'bootstrap()');
  write(
    lib + 'custom-elements.json',
    JSON.stringify({
      schemaVersion: '1.0.0',
      modules: [
        {
          kind: 'javascript-module',
          path: 'boot.js',
          exports: [
            {
              kind: 'custom-element-definition',
              name: 'ui-button',
              declaration: {name: 'Button', module: 'class.js'},
            },
          ],
        },
      ],
    })
  );
  assert.deepEqual(await diagnostics(), [unknown, unknown]);
  assert.equal((await completion())?.dependency?.specifier, undefined);
  write(lib + 'class.js', 'export class Button extends HTMLElement {}');
  write(lib + 'boot.js', "export {Button} from './class.js'; bootstrap()");
  const first = (await completion())?.dependency;
  assert.equal(first?.evidence, 'manifest');
  write(lib + 'button.js', "export * from './class.js'");
  write(lib + 'class.js', 'export class Button extends HTMLElement {}');
  assert.equal((await completion())?.dependency?.specifier, undefined);
  pkg({'.': {...entry, import: './boot.js'}});
  const next = (await completion())?.dependency;
  assert.equal(next?.specifier, first.specifier);
  assert.notEqual(next?.revision, first.revision);
  write(lib + 'boot.js', button);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
});
test('withholds uncertain paths and conditional registrations', async (t) => {
  const {write, pkg, completion, diagnostics} = await fixture(t);
  write(
    lib + 'button.js',
    "class Button extends HTMLElement {} if(enabled) customElements.define('ui-button',Button)"
  );
  assert.deepEqual(await diagnostics(), [unknown, unknown]);
  assert.equal((await completion())?.dependency?.specifier, undefined);
  write(lib + 'button.js', button);
  pkg({'.': entry, './*': './*.js'});
  assert.equal((await completion())?.dependency?.specifier, undefined);
  pkg({'.': entry, './alternate': './missing.js'});
  assert.equal((await completion())?.dependency?.specifier, undefined);
});
test('removing the final import restores only an external name', async (t) => {
  const {write, registry, file, diagnostics, completion} = await fixture(t);
  write(lib + 'button.js', button);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  assert.ok(!registry.current()?.byTagName('ui-button'));
  await registry.update([{fileName: file, text: "import 'ui-kit'; " + markup}]);
  assert.deepEqual(await diagnostics(), [unknown]);
  assert.ok(registry.current()?.byTagName('ui-button'));
  await registry.update([{fileName: file, text: markup}]);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  assert.ok(!registry.current()?.byTagName('ui-button'));
  assert.equal((await completion())?.dependency?.source, 'ui-kit');
});

test('partial enumeration and conflicting owners do not prove a missing import', async (t) => {
  const {write, pkg, completion, diagnostics} = await fixture(t);
  write(
    lib + 'button.js',
    button +
      ";class Other extends HTMLElement {} customElements.define('ui-button',Other)"
  );
  assert.deepEqual(await diagnostics(), [unknown]);
  write(lib + 'button.js', button);
  pkg({'.': entry, './hidden': './hidden.unsupported'});
  assert.deepEqual(await diagnostics(), [unknown]);
  pkg({
    '.': entry,
    ...Object.fromEntries(
      Array.from({length: 2050}, (_, i) => ['./' + i, './' + i + '.js'])
    ),
  });
  assert.deepEqual(await diagnostics(), [unknown]);
  assert.equal((await completion())?.dependency?.source, 'ui-kit');
  assert.equal((await completion())?.dependency?.specifier, undefined);
});

test('verified presence wins over unrelated incomplete branches', async (t) => {
  const {write, pkg, session, file} = await fixture(
    t,
    'lazy',
    "import 'ui-kit'; "
  );
  pkg({'.': entry, './unavailable': './missing.js'});
  write(lib + 'button.js', button);
  const result = await session.analyzeFile(file);
  assert.ok(
    !result.issues.some((issue) => issue.code === 'import-path-unavailable')
  );
  assert.deepEqual(
    result.diagnostics.map((item) => item.source),
    [unknown]
  );
});

test('resolves a linked conditional export without changing program membership', async (t) => {
  const {root, write, pkg, completion, registry, diagnostics} =
    await fixture(t);
  pkg({
    '.': {
      types: './button.d.ts',
      import: './button.js',
      require: './legacy.cjs',
    },
  });
  write(lib + 'button.js', button);
  write(lib + 'legacy.cjs', 'legacy()');
  const installed = join(root, lib);
  const target = join(root, 'linked');
  renameSync(installed, target);
  symlinkSync(target, join(root, 'node_modules/ui-kit'), 'junction');
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  const view = registry.current();
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
  assert.equal(registry.current(), view);
  assert.equal(view?.byTagName('ui-button'), undefined);
});

test('scopes names to direct packages of the nearest owner and respects denied reads', async (t) => {
  let denied = true;
  const {write, file, session, start, completion} = await fixture(
    t,
    'lazy',
    '',
    {allowRead: (file) => !denied || !file.endsWith('/button.js')}
  );
  write(lib + 'button.js', button);
  write(
    'package.json',
    JSON.stringify({
      dependencies: {'ui-kit': '1'},
      peerDependencies: {peer: '1'},
      optionalDependencies: {absent: '1'},
    })
  );
  for (const name of ['peer', 'transitive', 'sibling']) {
    const dir =
      name === 'sibling' ? 'packages/sibling/' : 'node_modules/' + name + '/';
    write(
      dir + 'package.json',
      JSON.stringify({name, main: 'index.js', dependencies: {transitive: '1'}})
    );
    write(dir + 'index.js', button.replace('ui-button', 'ui-' + name));
  }
  const names = (await session.complete(file, start + 3))
    .map((item) => item.label)
    .filter((name) => name.startsWith('ui-'));
  assert.deepEqual(names.sort(), ['ui-button', 'ui-peer']);
  assert.equal((await completion())?.dependency?.specifier, undefined);
  denied = false;
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
});

test('nested consumers select their own installation even at the same version', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const files = ['one', 'two'].map((name) => {
    write(
      name + '/package.json',
      JSON.stringify({dependencies: {'ui-kit': '1'}})
    );
    write(
      name + '/' + lib + 'package.json',
      JSON.stringify({
        name: 'ui-kit',
        version: '1.0.0',
        exports: {'.': './button.js'},
      })
    );
    write(
      name + '/' + lib + 'button.js',
      button.replace('ui-button', 'ui-' + name)
    );
    write(name + '/src/empty.ts', 'export {}');
    return write(name + '/src/app.ts', markup);
  });
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'ESNext',
        moduleResolution: 'Bundler',
        types: [],
      },
      files,
    })
  );
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness: 'lazy',
  });
  t.onTestFinished(() => registry.dispose());
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
  });
  await session.analyzeFiles(files);
  for (const [i, file] of files.entries()) {
    const items = await session.complete(file, markup.indexOf('ui-button') + 3);
    assert.deepEqual(
      items.filter((item) => item.dependency).map((item) => item.label),
      [i ? 'ui-two' : 'ui-one']
    );
  }
  const select = async () =>
    (
      await session.complete(files[0], markup.indexOf('ui-button') + 3, {
        dependencyTag: 'ui-one',
      })
    ).find((item) => item.label === 'ui-one');
  const before = await select();
  assert.ok(before?.registration?.edit);
  const nearer = 'one/src/' + lib;
  function install() {
    write(
      nearer + 'package.json',
      JSON.stringify({
        name: 'ui-kit',
        version: '1.0.0',
        exports: {'.': './button.js'},
      })
    );
    write(nearer + 'button.js', button.replace('ui-button', 'ui-one'));
  }
  install();
  const after = await select();
  assert.deepEqual(after?.registration?.edit, before.registration.edit);
  assert.notEqual(after?.registration?.identity, before.registration.identity);
  renameSync(join(root, nearer), join(root, 'previous'));
  install();
  const replaced = await select();
  assert.deepEqual(replaced?.registration?.edit, before.registration.edit);
  assert.notEqual(
    replaced?.registration?.identity,
    after?.registration?.identity
  );
});

test('keeps competing origins and never infers an import from a conflicting class', async (t) => {
  const {write, completion, diagnostics} = await fixture(t);
  write(lib + 'button.js', button);
  write(
    'package.json',
    JSON.stringify({dependencies: {'ui-kit': '1', other: '1'}})
  );
  write(
    'node_modules/other/package.json',
    JSON.stringify({name: 'other', main: 'index.js'})
  );
  write('node_modules/other/index.js', button);
  assert.equal((await completion())?.dependency?.source, 'other, ui-kit');
  assert.equal((await completion())?.dependency?.specifier, undefined);
  assert.deepEqual(await diagnostics(), [unknown]);
  write('node_modules/other/index.js', 'export {}');
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
  write(
    lib + 'button.d.ts',
    "export declare class Different extends HTMLElement {} declare global {interface HTMLElementTagNameMap {'ui-button': Different}}"
  );
  assert.equal((await completion())?.dependency?.specifier, undefined);
});

test('reuses one graph walk and the same package reads for repeated tags', async (t) => {
  let reads = 0;
  const {write, session, file, registry} = await fixture(t, 'lazy', '', {
    observe: (kind) => {
      if (kind === 'reads') reads++;
    },
  });
  write(lib + 'button.js', button);
  await registry.update([
    {fileName: file, text: markup + markup.slice(markup.indexOf('html'))},
  ]);
  await session.analyzeFile(file);
  const before = reads;
  const spy = vi.spyOn(
    Program.prototype,
    'getResolvedModuleFromModuleSpecifier'
  );
  try {
    const result = await session.analyzeFile(file);
    assert.equal(
      result.diagnostics.filter((d) => d.source === missing).length,
      2
    );
    assert.equal(
      spy.mock.calls.filter(([node]) => node.getText().includes('empty'))
        .length,
      1
    );
    assert.equal(reads, before);
  } finally {
    spy.mockRestore();
  }
});

test('a first package import preserves module scope and type-only headers', async (t) => {
  const {write, session, file, registry} = await fixture(t);
  write(lib + 'button.js', button);
  const text = markup.slice(markup.indexOf('html'));
  await registry.update([{fileName: file, text}]);
  await session.analyzeFile(file);
  const item = (
    await session.complete(file, text.indexOf('ui-') + 3, {
      dependencyTag: 'ui-button',
    })
  ).find((item) => item.label === 'ui-button');
  assert.equal(item?.dependency?.reason, 'unverified');
  assert.equal(item?.dependency?.specifier, undefined);
  assert.ok(
    !(await session.codeActions(file, item.range)).some(
      (a) => a.source === missing
    )
  );

  for (const [header, body] of [
    ['// 😀\r\n', 'export const view = '],
    ["import type {Button} from 'ui-kit';\r\n", ''],
  ] as const) {
    const source = header + body + text;
    await registry.update([{fileName: file, text: source}]);
    const selected = (
      await session.complete(file, source.indexOf('ui-button') + 3, {
        dependencyTag: 'ui-button',
      })
    ).find((entry) => entry.label === 'ui-button');
    assert.ok(selected);
    const edit = {
      range: {start: header.length, end: header.length},
      newText: "import 'ui-kit';\r\n",
    };
    assert.deepEqual(selected.registration?.edit, edit);
    const fixes = await session.codeActions(file, selected.range);
    assert.deepEqual(fixes.find((a) => a.source === missing)?.edits, [edit]);
  }
});

for (const module of ['preserve', 'esnext', 'nodenext']) {
  test(
    module + ' uses TS7 default conditions before and after the first import',
    async (t) => {
      const {root, write} = createTestProject(t.onTestFinished);
      const configFileName = write(
        'tsconfig.json',
        JSON.stringify({
          compilerOptions: {module, types: []},
          files: ['app.ts'],
        })
      );
      write(
        'package.json',
        JSON.stringify({type: 'module', dependencies: {'ui-kit': '1'}})
      );
      write(
        lib + 'package.json',
        JSON.stringify({
          name: 'ui-kit',
          type: 'module',
          exports: {
            '.': {
              types: './button.d.ts',
              node: './node.js',
              import: './browser.js',
            },
          },
        })
      );
      write(
        lib + 'button.d.ts',
        'export declare class Button extends HTMLElement {}'
      );
      for (const name of ['node', 'browser']) {
        write(lib + name + '.js', button.replace('ui-button', 'ui-' + name));
      }

      const tag = module === 'nodenext' ? 'ui-node' : 'ui-browser';
      const text = `export const view = html\`<${tag}></${tag}>\`;`;
      const file = write('app.ts', text);
      const registry = await createRegistrySession({
        mode: 'consumer',
        configFileName,
        currentDirectory: root,
        eagerness: 'lazy',
      });
      t.onTestFinished(() => registry.dispose());
      const session = createTemplateAnalysisSession(registry, {
        htmlTemplateTags: ['html'],
        rules: {'no-unknown-tag-name': 'warn', 'no-missing-import': 'warn'},
      });
      const items = await session.complete(file, text.indexOf(tag) + 3, {
        dependencyTag: tag,
      });
      const edit = items.find((item) => item.label === tag)?.registration?.edit;
      assert.equal(edit?.newText, "import 'ui-kit';\n");
      const diagnostics = async () =>
        (await session.analyzeFile(file)).diagnostics.map((d) => d.source);
      assert.deepEqual(await diagnostics(), [missing]);
      await registry.update([{fileName: file, text: edit.newText + text}]);
      assert.deepEqual(await diagnostics(), []);
      assert.ok(registry.current()?.byTagName(tag));
    }
  );
}

test('Bundler with Preserve accepts forced modules but excludes explicit CommonJS', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  write('package.json', JSON.stringify({dependencies: {'ui-kit': '1'}}));
  write(
    lib + 'package.json',
    JSON.stringify({name: 'ui-kit', type: 'module', exports: {'.': entry}})
  );
  write(lib + 'button.d.ts', 'export {}');
  write(lib + 'button.js', button);
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'preserve',
        moduleResolution: 'bundler',
        moduleDetection: 'force',
        types: [],
      },
      files: ['app.ts', 'other.cts'],
    })
  );
  const text = 'html`<ui-button></ui-button>`;';
  const files = [write('app.ts', text), write('other.cts', text)];
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness: 'lazy',
  });
  t.onTestFinished(() => registry.dispose());
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
  });
  for (const file of files) {
    const items = await session.complete(file, text.indexOf('ui-button') + 3, {
      dependencyTag: 'ui-button',
    });
    const item = items.find((i) => i.label === 'ui-button');
    assert.ok(item, file);
    assert.equal(
      item.registration?.edit?.newText,
      file.endsWith('.ts') ? "import 'ui-kit';\n" : undefined,
      JSON.stringify(item)
    );
  }
});

test('a private definition remains verifiable without granting a public import', async (t) => {
  const {write, completion, diagnostics} = await fixture(t);
  write(lib + 'button.js', 'export class Button extends HTMLElement {}');
  const manifest = (path: string) =>
    write(
      lib + 'custom-elements.json',
      JSON.stringify({
        schemaVersion: '1.0.0',
        modules: [
          {
            kind: 'javascript-module',
            path,
            exports: [
              {
                kind: 'custom-element-definition',
                name: 'ui-button',
                declaration: {name: 'Button', module: 'button.js'},
              },
            ],
          },
        ],
      })
    );
  manifest('private.js');
  assert.deepEqual(await diagnostics(), [unknown, unknown]);
  const bootstrap =
    "import {Button} from './button.js';customElements.define('ui-button',Button)";
  write(lib + 'other.js', button.replaceAll('Button', 'Other'));
  write(lib + 'private.js', "import './other.js';" + bootstrap);
  assert.deepEqual(await diagnostics(), [unknown]);
  write(lib + 'private.js', 'import(name);' + bootstrap);
  assert.deepEqual(await diagnostics(), [unknown]);
  write(lib + 'private.js', bootstrap);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  assert.equal((await completion())?.dependency?.specifier, undefined);
  write(lib + 'button.js', button);
  write(lib + 'private.jsx', button.replaceAll('Button', 'Other'));
  manifest('private.jsx');
  assert.deepEqual(await diagnostics(), [unknown]);
  assert.equal((await completion())?.dependency?.specifier, undefined);
});

test('accepts a Lit alias and a compiled tslib helper and rejects their lookalikes', async (t) => {
  const {write, pkg, diagnostics} = await fixture(t);
  const decorators =
    "import {customElement as element} from 'lit/decorators.js';";
  pkg({'.': {...entry, import: './button.ts'}});
  write(
    lib + 'button.ts',
    decorators +
      "@element('ui-button') export class Button extends HTMLElement {}"
  );
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  pkg({'.': entry});
  const compiled =
    decorators +
    "import {__decorate as apply} from 'tslib';let Button = class Button extends HTMLElement {}; Button=apply([element('ui-button')],Button);";
  write(lib + 'button.js', compiled);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  write(lib + 'button.js', compiled.replace('tslib', 'unrelated'));
  assert.deepEqual(await diagnostics(), [unknown, unknown]);
  write(lib + 'button.js', "import * as customElements from 'other';" + button);
  assert.deepEqual(await diagnostics(), [unknown, unknown]);
});

test('keeps strict, disabled, suppressed and SVG findings separate from external completion', async (t) => {
  const {registry, file, write} = await fixture(t);
  write(lib + 'button.js', button);
  const text =
    "import './empty.js';\r\nhtml`😀<ui-button .madeup=${1}></ui-button><ui-typo></ui-typo><!-- @ts-ignore --><ui-button></ui-button><svg><ui-button/></svg>`";
  await registry.update([{fileName: file, text}]);
  const off = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
  });
  const strict = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
    strict: true,
  });
  assert.deepEqual((await off.analyzeFile(file)).diagnostics, []);
  const result = await strict.analyzeFile(file);
  assert.deepEqual(
    result.diagnostics.map((item) => [
      item.source,
      text.slice(item.range.start, item.range.end),
      item.severity,
    ]),
    [
      [missing, 'ui-button', 'warning'],
      [unknown, 'ui-typo', 'warning'],
      [unknown, 'ui-button', 'warning'],
    ]
  );
  const offset = text.indexOf('ui-button') + 3;
  const items = await off.complete(file, offset);
  assert.equal(
    items.find((item) => item.label === 'ui-button')?.dependency?.source,
    'ui-kit'
  );
  assert.equal(await off.definition(file, offset), undefined);
  assert.ok(
    !(await off.complete(file, text.lastIndexOf('ui-button') + 3)).some(
      (item) => item.dependency
    )
  );
  assert.ok(
    !(await off.complete(file, text.indexOf('madeup') + 1)).some(
      (item) => item.label === 'active'
    )
  );
});

test('drops and restores a runtime edge while its declaration remains, matching a clean run', async (t) => {
  const {root, write, pkg, file, session} = await fixture(
    t,
    'lazy',
    "import 'ui-kit/icon'; import 'ui-kit/icon'; "
  );
  pkg({'.': entry, './icon': {types: './icon.d.ts', import: './icon.js'}});
  write(lib + 'button.js', button);
  write(lib + 'icon.d.ts', 'export {}');
  const icon = write(lib + 'icon.js', "export * from './button.js'");
  async function compare(expected: string[]) {
    const fresh = await createRegistrySession({
      mode: 'consumer',
      configFileName: join(root, 'tsconfig.json'),
      currentDirectory: root,
      eagerness: 'lazy',
    });
    try {
      const clean = createTemplateAnalysisSession(fresh, {
        htmlTemplateTags: ['html'],
        rules: {'no-unknown-tag-name': 'warn', 'no-missing-import': 'warn'},
      });
      const result = await session.analyzeFile(file);
      const reference = await clean.analyzeFile(file);
      assert.deepEqual(result.issues, reference.issues);
      assert.deepEqual(result.diagnostics, reference.diagnostics);
      assert.deepEqual(
        result.diagnostics.map((item) => item.source),
        expected
      );
      return result;
    } finally {
      await fresh.dispose();
    }
  }
  await compare([unknown]);
  write(lib + 'icon.js', "export type {Button} from './button.js'");
  await compare([missing, unknown]);
  unlinkSync(icon);
  assert.ok(
    (await compare([unknown])).issues.some(
      (issue) => issue.code === 'import-path-unavailable'
    )
  );
  write(lib + 'icon.js', "import './button.js'");
  await compare([unknown]);
});

test('rechecks JS and declaration overlays without persisting semantic records', async (t) => {
  const {registry, write, completion, diagnostics} = await fixture(t);
  const fileName = write(lib + 'button.js', button);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  await registry.update([{fileName, text: 'bootstrap()'}]);
  assert.deepEqual(await diagnostics(), [unknown, unknown]);
  assert.equal((await completion())?.dependency?.evidence, 'map');
  await registry.update([
    {fileName: join(fileName, '../button.d.ts'), text: 'export {}'},
  ]);
  assert.equal(await completion(), undefined);
});

test('a cancelled scan cannot publish and the next lookup rebuilds it', async (t) => {
  const controller = new AbortController();
  let armed = false;
  const {write, file, start, session} = await fixture(t, 'lazy', '', {
    observe: (kind) => {
      if (armed && kind === 'reads') controller.abort();
    },
  });
  write(lib + 'button.js', button);
  await session.analyzeFile(file);
  write(lib + 'button.js', 'bootstrap()');
  armed = true;
  await assert.rejects(
    session.complete(file, start + 3, {signal: controller.signal}),
    {name: 'AbortError'}
  );
  armed = false;
  const fresh = await session.complete(file, start + 3, {
    dependencyTag: 'ui-button',
  });
  assert.equal(
    fresh.find((item) => item.label === 'ui-button')?.dependency?.evidence,
    'map'
  );
});

test('rejects mixed revisions when a registration changes during a lookup', async (t) => {
  let change: (() => void) | undefined;
  const {write, session, file, start, registry} = await fixture(t, 'lazy', '', {
    observe: (kind) => {
      if (kind === 'reads') change?.();
    },
  });
  write(lib + 'button.js', button);
  const names = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
  });
  await names.analyzeFile(file);
  let changed = false;
  change = () => {
    if (changed) return;
    changed = true;
    write('package.json', JSON.stringify({type: 'module', dependencies: {}}));
  };
  await assert.rejects(names.complete(file, start + 3), {name: 'AbortError'});
  assert.ok(changed);
  assert.ok(
    !(await session.complete(file, start + 3)).some(
      (item) => item.label === 'ui-button'
    )
  );
});

async function serverFixture(
  t: TestContext,
  root: string,
  configFile: string,
  file: string
) {
  const api = new API<true>({cwd: root, runExternalCode: false});
  vi.spyOn(api, 'getCurrentLanguageServerSnapshot').mockImplementation(() =>
    api.createSnapshot({
      openProjects: [configFile],
      openFiles: [file],
      ensurePrograms: true,
    })
  );
  vi.spyOn(API, 'fromLSPConnection').mockResolvedValue(api);
  const connection = await connectToServer('test-pipe');
  t.onTestFinished(() => connection.dispose());
  const owner = await connection.defaultProject(file);
  assert.ok(owner);
  const project = await connection.openProject(owner, [file]);
  return {connection, owner, project};
}

test('rechecks competing providers before a watch notification for both actions', async (t) => {
  const {root, write, file, start} = await fixture(t);
  const configFile = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'ESNext',
        moduleResolution: 'Bundler',
        types: [],
        plugins: [
          {
            name: 'ts7-lit-analyzer',
            htmlTemplateTags: ['html'],
            rules: {'no-missing-import': 'warn'},
          },
        ],
      },
      files: ['app.ts'],
    })
  );
  write(
    'package.json',
    JSON.stringify({dependencies: {'ui-kit': '1', other: '1'}})
  );
  write(lib + 'button.js', button);
  write(
    'node_modules/other/package.json',
    JSON.stringify({
      name: 'other',
      type: 'module',
      exports: {'.': './other.js'},
    })
  );
  const other = 'node_modules/other/other.js';
  write(other, 'export {}');
  const {project} = await serverFixture(t, root, configFile, file);
  const {templates} = project;
  const completion = async () =>
    (
      await templates.complete(file, start + 3, {dependencyTag: 'ui-button'})
    ).some((i) => i.registration?.edit);
  const fix = async () =>
    (await templates.codeActions(file, {start, end: start + 9})).some(
      (a) => a.source === missing
    );
  for (const action of [completion, fix]) {
    await templates.analyzeFile(file);
    assert.ok(await action());
    const watcher = new AbortController();
    await project.prepareDependencyTags!([file], watcher.signal);
    project.observeDependencyTags!(watcher.signal);
    write(other, button);
    assert.equal(await action(), false);
    watcher.abort();
    assert.equal(await action(), false);
    write(other, 'export {}');
    assert.ok(await action());
  }
});

test('refreshed consumer conditions, redirected exports and manifest edits agree with new server sessions', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const conditions: string[] = [];
  const config = () =>
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {
          module: 'ESNext',
          moduleResolution: 'Bundler',
          customConditions: conditions,
          types: [],
          plugins: [{name: 'ts7-lit-analyzer', htmlTemplateTags: ['html']}],
        },
        files: ['app.ts'],
      })
    );
  const configFile = config();
  const file = write('app.ts', markup);
  write('empty.ts', 'export {}');
  write('package.json', JSON.stringify({dependencies: {'ui-kit': '1'}}));
  const pkg = (alternate: string) =>
    write(
      lib + 'package.json',
      JSON.stringify({
        name: 'ui-kit',
        version: '1.0.0',
        customElements: './custom-elements.json',
        exports: {
          '.': {alternate: './' + alternate + '.js', default: './button.js'},
        },
      })
    );
  pkg('other');
  write(lib + 'button.js', button);
  write(lib + 'other.js', button.replace('ui-button', 'ui-other'));
  const {connection, owner, project} = await serverFixture(
    t,
    root,
    configFile,
    file
  );
  async function names(current: ServerProject) {
    await current.templates.analyzeFile(file);
    const results = await current.templates.complete(
      file,
      markup.indexOf('ui-button') + 3
    );
    return results
      .filter((item) => item.dependency)
      .map((item) => item.label)
      .sort();
  }
  async function compare(expected: string[], path?: string) {
    await connection.refreshProject(
      project,
      [file],
      undefined,
      path ? {resolutionChanges: new Set([path])} : {}
    );
    const actual = await names(project);
    assert.deepEqual(actual, expected);
    const fresh = await connection.openProject(owner!, [file]);
    assert.deepEqual(actual, await names(fresh));
  }
  assert.deepEqual(await names(project), ['ui-button']);
  conditions.push('alternate');
  config();
  await compare(['ui-other']);
  await compare(['ui-button'], pkg('button'));
  const manifest = write(
    lib + 'custom-elements.json',
    JSON.stringify({
      schemaVersion: '1.0.0',
      modules: [
        {
          kind: 'javascript-module',
          path: 'x.js',
          declarations: [{kind: 'class', tagName: 'ui-meta', name: 'Meta'}],
        },
      ],
    })
  );
  await compare(['ui-button', 'ui-meta'], manifest);
  unlinkSync(manifest);
  await compare(['ui-button'], manifest);
  unlinkSync(join(root, 'package.json'));
  await compare([], join(root, 'package.json'));
  await project.prepareDependencyTags!([file], new AbortController().signal);
  const watched = project.inputs()?.metadataFiles ?? [];
  assert.ok(watched.includes(join(root, 'package.json')));
  assert.ok(!watched.includes(join(root, '../package.json')));
});

test('only a value export of the registered class qualifies alongside incidental imports', async (t) => {
  const {write, pkg, completion, diagnostics} = await fixture(t);
  const route = async () => (await completion())?.dependency?.specifier;
  pkg({'.': entry, './icon': './icon.js', './assets/*': './dist/assets/*.js'});
  write(lib + 'widget.js', "import 'other/helpers';" + button);
  write(lib + 'icon.js', "import './widget.js';export class Icon {}");
  write(
    lib + 'button.js',
    "import {Button as Local} from './widget.js'; export { Local as Primary }"
  );
  assert.equal(await route(), 'ui-kit');
  assert.deepEqual(await diagnostics(), [unknown]);
  write(
    lib + 'button.js',
    "export {type Foo, Button as Primary} from './widget.js'"
  );
  assert.equal(await route(), 'ui-kit');
  write(lib + 'icon.js', "export {Button} from './widget.js'");
  assert.equal(await route(), undefined);
  write(lib + 'icon.js', "import './widget.js'");
  write(lib + 'button.js', "export * from './widget.js'");
  assert.equal(await route(), 'ui-kit');
  write(lib + 'other.js', 'export class Button {}');
  write(
    lib + 'button.js',
    "export * from './widget.js'; export * from './other.js'"
  );
  assert.equal(await route(), undefined);
  for (const code of [
    "export type * from './widget.js'",
    "export {type Button} from './widget.js'",
    "import './widget.js'",
    "import './widget.js'; export {Button} from './other.js'",
    "import {Button} from './widget.js'; Button = Other; export {Button as Alias}",
  ]) {
    write(lib + 'button.js', code);
    assert.equal(await route(), undefined, code);
  }
  write(lib + 'button.js', "export * from './widget.js'");
  pkg({'.': entry, './other/*': './widget*.js'});
  assert.equal(await route(), undefined);
  write(lib + 'button.js', 'bootstrap()');
  pkg({'.': entry, './assets/*': './dist/assets/*.js'});
  assert.equal(await route(), undefined);
});

test('a side-effect barrel requires a definition on that module', async (t) => {
  const {write, completion} = await fixture(t);
  write(lib + 'button.js', "import './widget.js'");
  write(lib + 'widget.js', button);
  assert.equal((await completion())?.dependency?.specifier, undefined);
  write(
    lib + 'custom-elements.json',
    JSON.stringify({
      schemaVersion: '1.0.0',
      modules: [
        {
          kind: 'javascript-module',
          path: 'button.js',
          exports: [
            {
              kind: 'custom-element-definition',
              name: 'ui-button',
              declaration: {name: 'Button', module: 'widget.js'},
            },
          ],
        },
      ],
    })
  );
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
});

test('internal imports and re-exports of another package never replace or veto the owner route', async (t) => {
  const {write, completion, diagnostics} = await fixture(
    t,
    'lazy',
    "import 'utilities'; "
  );
  write(
    'package.json',
    JSON.stringify({dependencies: {'ui-kit': '1', utilities: '1'}})
  );
  write(
    'node_modules/utilities/package.json',
    JSON.stringify({
      name: 'utilities',
      type: 'module',
      exports: {'.': {types: './index.d.ts', import: './index.js'}},
    })
  );
  write('node_modules/utilities/index.d.ts', 'export {}');
  write('node_modules/utilities/index.js', "import 'other'");
  write(lib + 'button.js', button);
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
  assert.deepEqual(await diagnostics(), [unknown]);
  write(lib + 'button.js', 'bootstrap()');
  assert.equal((await completion())?.dependency?.reason, 'incomplete');
  write(lib + 'button.js', button);
  for (const statement of [
    "import 'ui-kit'",
    "export {Button} from 'ui-kit'",
  ]) {
    write('node_modules/utilities/index.js', statement);
    assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
    assert.deepEqual(await diagnostics(), [unknown]);
  }
});

test('direct and indirect target imports block edits even when other imports are opaque', async (t) => {
  const {write, pkg, completion} = await fixture(
    t,
    'lazy',
    "import 'ui-kit/icon'; "
  );
  pkg({'.': entry, './icon': {types: './icon.d.ts', import: './icon.js'}});
  write(lib + 'icon.d.ts', 'export {}');
  write(lib + 'icon.js', "import './button.js'; import 'other'");
  write(lib + 'button.js', button);
  assert.equal((await completion())?.dependency?.reason, 'reachable');
});

for (const [loader, blocked] of [
  ["void import('ui-kit');", true],
  ["const p = 'ui-kit'; const alias = p; void import(alias);", true],
  ["const p = 'ui-kit/button'; require(p);", true],
  ["declare const p: 'other' | 'ui-kit'; void import(p);", true],
  ["declare const p: 'other' | 'ui-kit-extra'; void import(p);", false],
  ["const p = 'other'; void import(p);", false],
  ['function load(p: string) { return import(p) }', false],
] as const) {
  test('selected package route with ' + loader, async (t) => {
    const {write, completion, file, session, start} = await fixture(
      t,
      'lazy',
      loader
    );
    write(lib + 'button.js', button);
    const list = await session.complete(file, start + 3);
    assert.ok(list.some((item) => item.label === 'ui-button'));
    const item = await completion();
    assert.equal(item?.label, 'ui-button');
    assert.equal(item.dependency?.specifier, blocked ? undefined : 'ui-kit');
    const result = await session.analyzeFile(file);
    assert.deepEqual(
      result.diagnostics.map((item) => item.source),
      [unknown]
    );
    assert.ok(
      result.issues.some((issue) => issue.code === 'import-path-unavailable')
    );
  });
}

test('a loader in a static dependency follows the current snapshot', async (t) => {
  const {write, completion, registry} = await fixture(t);
  write(lib + 'button.js', button);
  const loader = write(
    'empty.ts',
    "const name = 'ui-kit'; void import(name); export {}"
  );
  assert.equal((await completion())?.dependency?.reason, 'incomplete');
  await registry.update([
    {
      fileName: loader,
      text: "const name = 'other'; void import(name); export {}",
    },
  ]);
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
});

test('an agreeing private CEM definition does not veto an independent registration route', async (t) => {
  const {write, pkg, completion} = await fixture(t);
  write(lib + 'widget.js', button);
  write(lib + 'button.js', "export { Button } from './widget.js'");
  write(lib + 'metadata.js', 'export {}');
  const manifest = (name: string, module = 'widget.js') =>
    write(
      lib + 'custom-elements.json',
      JSON.stringify({
        schemaVersion: '1.0.0',
        modules: [
          {
            kind: 'javascript-module',
            path: 'metadata.js',
            exports: [
              {
                kind: 'custom-element-definition',
                name: 'ui-button',
                declaration: {name, module},
              },
            ],
          },
        ],
      })
    );
  manifest('Button');
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
  manifest('Other');
  assert.equal((await completion())?.dependency?.specifier, undefined);
  manifest('Button', 'other.js');
  assert.equal((await completion())?.dependency?.specifier, undefined);
  manifest('Button');
  pkg({'.': entry, './metadata': './metadata.js'});
  assert.equal((await completion())?.dependency?.specifier, undefined);
});

test('an unsafe explicit alias still shadows a valid star export', async (t) => {
  const {write, completion} = await fixture(t);
  write(lib + 'widget.js', button);
  write(lib + 'alias.js', "export {Button as Alias} from './widget.js'");
  const barrel =
    "import {Button} from './widget.js'; export {Button as Alias}; export * from './alias.js';";
  write(lib + 'button.js', barrel + 'Button=Other;');
  assert.equal((await completion())?.dependency?.specifier, undefined);
  write(lib + 'button.js', barrel);
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
});

test('tracks a re-exported class through registration aliases and cycles', async (t) => {
  const {write, completion} = await fixture(t);
  write(lib + 'class.js', 'export class Button extends HTMLElement {}');
  write(
    lib + 'boot.js',
    "import {Button as Local} from './class.js'; customElements.define('ui-button',Local)"
  );
  write(lib + 'button.js', "import './boot.js'; export * from './barrel.js'");
  write(
    lib + 'barrel.js',
    "export * from './button.js';export {Button as Primary} from './class.js'"
  );
  assert.equal((await completion())?.dependency?.specifier, 'ui-kit');
  write(
    lib + 'button.js',
    "import './boot.js';export {Button} from './wrong.js'"
  );
  write(lib + 'wrong.js', 'export class Button extends HTMLElement {}');
  assert.equal((await completion())?.dependency?.specifier, undefined);
});

for (const mode of ['lazy', 'eager'] as const) {
  test(
    'plans a separate import for the selected tag and current finding in ' +
      mode,
    async (t) => {
      const header =
        '// 😀\r\n"use strict";\r\nimport type {Button} from "ui-kit";\r\n';
      const {completion, session, file, start, write} = await fixture(
        t,
        mode,
        header
      );
      write(lib + 'button.js', button);
      const range = {start, end: start + 9};
      const items = await session.complete(file, start + 3);
      assert.ok(items.every((item) => !item.registration?.edit));
      const selected = await completion();
      const offset = header.length + "import './empty.js'; ".length;
      const edit = {
        range: {start: offset, end: offset},
        newText: "import 'ui-kit';\r\n",
      };
      assert.deepEqual(selected?.registration?.edit, edit);
      const actions = await session.codeActions(file, range);
      assert.deepEqual(
        actions.find((action) => action.source === 'no-missing-import')?.edits,
        [edit]
      );
      write(lib + 'button.js', 'bootstrap()');
      assert.equal((await completion())?.dependency?.evidence, 'map');
      assert.ok(
        !(await session.codeActions(file, range)).some(
          (action) => action.source === 'no-missing-import'
        )
      );
    }
  );
}

test('uses the executable local bootstrap and preserves a type import', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'esnext',
        moduleResolution: 'bundler',
        types: [],
      },
      include: ['src/**/*.ts'],
    })
  );
  write('package.json', '{"type":"module"}');
  write(
    'src/elements/card.ts',
    "export class Card extends HTMLElement {}\ndeclare global {interface HTMLElementTagNameMap {'x-card':Card}}"
  );
  const boot =
    "import {Card} from './card.js';\ncustomElements.define('x-card',Card);";
  const target = write('src/elements/register.ts', boot);
  write('src/views/empty.ts', 'export {}');
  const header =
    '#!/usr/bin/env node\n// 😀\n"use strict";\nimport type {Card} from "../elements/card.js";\nimport "./empty.js"; // trailing\n';
  const text = header + '// template\nhtml`<x-card></x-card>`;';
  const file = write('src/views/page.ts', text);
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness: 'lazy',
  });
  t.onTestFinished(() => registry.dispose());
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
    rules: {'no-missing-import': 'warn'},
  });
  const selected = async (source: string) =>
    (
      await session.complete(file, source.indexOf('x-card') + 2, {
        dependencyTag: 'x-card',
      })
    ).find((item) => item.label === 'x-card');
  const item = await selected(text);
  const edit = {
    range: {start: header.length, end: header.length},
    newText: 'import "../elements/register.js";\n',
  };
  assert.deepEqual(item?.registration?.edit, edit);
  const fixes = await session.codeActions(file, item!.range);
  assert.deepEqual(fixes.find((f) => f.source === 'no-missing-import')?.edits, [
    edit,
  ]);
  const duplicate = boot + "\ncustomElements.define('x-card', Card);";
  for (const unsafe of [
    duplicate,
    boot + "\nimport '../views/page.js';",
    boot.replace('customElements', 'if(enabled) customElements'),
    boot.replace('customElements', 'function later(){customElements') + '}',
  ]) {
    await registry.update([{fileName: target, text: unsafe}]);
    if (unsafe === duplicate)
      assert.ok(
        !(await session.analyzeFile(file)).diagnostics.some(
          (d) => d.source === missing
        )
      );
    assert.equal((await selected(text))?.registration?.edit, undefined, unsafe);
    assert.ok(
      !(await session.codeActions(file, item!.range)).some(
        (f) => f.source === missing
      )
    );
  }
  await registry.update([{fileName: target, text: boot}]);
  assert.deepEqual((await selected(text))?.registration?.edit, edit);
  const moduleOnly = 'export const view = html`<x-card></x-card>`;';
  await registry.update([{fileName: file, text: moduleOnly}]);
  const first = await selected(moduleOnly);
  assert.ok(first);
  const initialEdit = {
    range: {start: 0, end: 0},
    newText: "import '../elements/register.js';\n",
  };
  assert.deepEqual(first.registration?.edit, initialEdit);
  assert.deepEqual(
    (await session.codeActions(file, first.range)).find(
      (f) => f.source === missing
    )?.edits,
    [initialEdit]
  );
  const withImport = edit.newText + text.replace('#!/usr/bin/env node\n', '');
  await registry.update([{fileName: file, text: withImport}]);
  assert.equal((await selected(withImport))?.registration?.edit, undefined);
  await registry.update([{fileName: file, text}]);
  write('src/elements/package.json', '{"type":"module"}');
  assert.equal((await selected(text))?.registration?.edit, undefined);
});

test('keeps the public route when a sibling consumer admits the package', async (t) => {
  const {other, file, start, write, completion, registry, session, pkg} =
    await fixture(t);
  write(lib + 'button.js', button);
  const before = await completion();
  assert.ok(before?.registration?.edit);
  await registry.update([{fileName: other, text: "import 'ui-kit';"}]);
  await session.analyzeFiles([other, file]);
  const after = await completion();
  assert.equal(after?.dependency?.specifier, 'ui-kit');
  assert.deepEqual(after?.registration?.edit, before.registration.edit);
  const actions = () => session.codeActions(file, {start, end: start + 9});
  const fix = (await actions()).find((a) => a.source === missing);
  assert.deepEqual(fix?.edits, [before.registration.edit]);
  write(lib + 'redirect.js', button);
  pkg({'.': {...entry, import: './redirect.js'}});
  const changed = await completion();
  assert.equal(changed?.dependency?.specifier, 'ui-kit');
  assert.notEqual(
    changed?.registration?.identity,
    after?.registration?.identity
  );
  const fresh = (await actions()).find((a) => a.source === missing);
  assert.ok(fresh?.registrationRevision);
  assert.notEqual(fresh.registrationRevision, fix?.registrationRevision);
  pkg({});
  assert.equal((await completion())?.registration?.edit, undefined);
  assert.ok(!(await actions()).some((a) => a.source === missing));
  pkg({'.': entry});
  assert.deepEqual(
    (await completion())?.registration?.edit,
    before.registration.edit
  );
});

test('preserves nested templates, directives and avoids unsafe comments', async (t) => {
  const {file, session, registry, write} = await fixture(t);
  write(lib + 'button.js', button);
  const query = async (header: string) => {
    const text = header + 'html`<div>${html`<ui-button>`}</div>`';
    await registry.update([{fileName: file, text}]);
    const items = await session.complete(file, text.indexOf('ui-button') + 3, {
      dependencyTag: 'ui-button',
    });
    return items.find((i) => i.label === 'ui-button')?.registration?.edit;
  };
  const header = '"use strict";\nimport "./empty.js"; // 😀\n';
  assert.deepEqual(await query(header), {
    range: {start: header.length, end: header.length},
    newText: 'import "ui-kit";\n',
  });
  assert.equal(await query("import './empty.js'; /* comment */ "), undefined);
  assert.equal(await query(''), undefined);
});

test('offers imports without diagnostics only for an opening HTML tag', async (t) => {
  const {file, registry, write} = await fixture(t);
  write(lib + 'button.js', button);
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
    rules: {'no-missing-import': 'off', 'no-unknown-tag-name': 'off'},
  });
  const header = "import './empty.js';\n";
  for (const [body, eligible] of [
    ['<ui-button>', true],
    ['</ui-button>', false],
    ['<svg><ui-button></ui-button></svg>', false],
    ['<!-- <ui-button> -->', false],
    ['<div .ui-button>', false],
    ['${"ui-button"}', false],
  ] as const) {
    const text = header + 'html`' + body + '`';
    await registry.update([{fileName: file, text}]);
    const start = text.indexOf('ui-button');
    const items = await session.complete(file, start + 3, {
      dependencyTag: 'ui-button',
    });
    assert.equal(
      items.some((item) => !!item.registration?.edit),
      eligible,
      body
    );
    assert.ok(
      !(await session.codeActions(file, {start, end: start + 9})).some(
        (a) => a.source === missing
      )
    );
  }
});

test('a runtime import with a local binding alias prevents another import', async (t) => {
  const {completion, write, diagnostics} = await fixture(
    t,
    'lazy',
    "import {Button as Alias} from 'ui-kit'; "
  );
  write(lib + 'button.js', button);
  const item = await completion();
  assert.equal(item?.dependency?.reason, 'reachable');
  assert.equal(item?.registration?.edit, undefined);
  assert.deepEqual(await diagnostics(), [unknown]);
});

test('withholds uncertain local targets and keeps tag listing free of route resolution', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'esnext',
        moduleResolution: 'bundler',
        moduleSuffixes: ['.web', ''],
        jsx: 'preserve',
        types: [],
      },
      include: ['src/**/*'],
    })
  );
  write('package.json', '{"type":"module"}');
  const component = (tag: string) =>
    "export class Card extends HTMLElement {} customElements.define('" +
    tag +
    "',Card);";
  write('src/card.ts', component('x-card'));
  write('src/card.web.ts', 'export {};');
  write('src/ambiguous.tsx', component('x-ambiguous'));
  write(
    'src/scoped.ts',
    "class Card extends HTMLElement {} const scoped = new CustomElementRegistry(); scoped.define('x-scoped', Card);"
  );
  write('src/other.ts', component('x-other'));
  write('src/empty.ts', 'export {};');
  const tags = ['x-card', 'x-ambiguous', 'x-scoped', 'x-self', 'x-other'];
  const text =
    "import './empty.js';\n" +
    component('x-self') +
    '\nhtml`' +
    tags.map((tag) => '<' + tag + '></' + tag + '>').join('') +
    '`;';
  const file = write('src/page.ts', text);
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness: 'lazy',
  });
  t.onTestFinished(() => registry.dispose());
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
    rules: {'no-missing-import': 'warn'},
  });
  const offset = text.indexOf('<x-card') + 3;
  await registry.collectScope([file]);
  const resolver = vi.spyOn(API.prototype, 'createModuleResolver');
  try {
    const list = await session.complete(file, offset);
    assert.ok(list.some((i) => i.label === 'x-other'));
    assert.equal(resolver.mock.calls.length, 0);
    for (const tag of tags) {
      const start = text.indexOf('<' + tag) + 1;
      const items = await session.complete(file, start + 2, {
        dependencyTag: tag,
      });
      const item = items.find((i) => i.label === tag);
      const edits = await session.codeActions(file, {
        start,
        end: start + tag.length,
      });
      assert.equal(
        item?.registration?.edit?.newText,
        tag === 'x-other' ? "import './other.js';\n" : undefined,
        tag
      );
      assert.equal(
        edits.some((a) => a.source === missing),
        tag === 'x-other',
        tag
      );
    }
    assert.ok(resolver.mock.calls.length);
  } finally {
    resolver.mockRestore();
  }
});

test('suppressed and unrelated findings cannot authorize a registration fix', async (t) => {
  const {file, session, write, start, registry} = await fixture(t);
  write(lib + 'button.js', button);
  assert.deepEqual(await session.codeActions(file, {start: 0, end: 1}), []);
  const text = markup.replace('<ui-button>', '<!-- @ts-ignore --><ui-button>');
  await registry.update([{fileName: file, text}]);
  const actions = await session.codeActions(file, {start, end: text.length});
  assert.ok(!actions.some((a) => a.source === missing));
});

test('type inference rejects class-only barrels and retains opaque runtime behavior', async (t) => {
  const {write, completion, file, session, start} = await fixture(t);
  write(lib + 'button.js', "export * from './barrel.js'");
  write(lib + 'barrel.js', "export {Button} from './class.js'");
  for (const source of [
    'export class Button extends HTMLElement {}',
    'export const Button = class extends HTMLElement {};',
  ]) {
    write(lib + 'class.js', source);
    const item = await completion();
    assert.ok(item);
    assert.equal(item.registration?.edit, undefined);
    assert.ok(
      !(await session.codeActions(file, {start, end: start + 9})).some(
        (a) => a.source === missing
      )
    );
  }
  write(lib + 'class.js', 'bootstrap()');
  assert.equal((await completion())?.dependency?.evidence, 'map');
  write(lib + 'class.js', button);
  assert.equal((await completion())?.dependency?.evidence, 'registration');
});

test('same-file registrations conflict but repeated traversal of one call does not', async (t) => {
  const {write, completion, diagnostics, session, file, start, pkg} =
    await fixture(t);
  write(lib + 'panel.js', "import './button.js';export class Panel {}");
  pkg({'.': entry, './panel': './panel.js'});
  write(
    lib + 'button.js',
    button + "; customElements.define('ui-button',Button)"
  );
  assert.deepEqual(await diagnostics(), [unknown]);
  assert.equal((await completion())?.registration?.edit, undefined);
  const actions = async () =>
    (await session.codeActions(file, {start, end: start + 9})).filter(
      (a) => a.source === missing
    );
  assert.deepEqual(await actions(), []);
  write(lib + 'button.js', button);
  assert.deepEqual(await diagnostics(), [missing, unknown]);
  assert.ok((await completion())?.registration?.edit);
  assert.equal((await actions()).length, 1);
});

test('only map evidence can supply the inference label', async (t) => {
  const {write, completion} = await fixture(t);
  write(lib + 'button.js', 'bootstrap()');
  assert.equal((await completion())?.registration?.inferred, true);
  write(lib + 'button.d.ts', 'export {}');
  write(
    lib + 'custom-elements.json',
    JSON.stringify({
      schemaVersion: '1.0.0',
      modules: [
        {
          kind: 'javascript-module',
          path: 'button.js',
          declarations: [
            {
              kind: 'class',
              name: 'Button',
              tagName: 'ui-button',
              customElement: true,
            },
          ],
        },
      ],
    })
  );
  const name = await completion();
  assert.equal(name?.dependency?.source, 'ui-kit');
  assert.equal(name?.registration, undefined);
  write(
    lib + 'button.js',
    button.replace('customElements', 'if (enabled) customElements')
  );
  assert.equal((await completion())?.registration, undefined);
});

test('NodeNext chooses node and the actual consumer format even in a shared directory', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'nodenext',
        moduleResolution: 'nodenext',
        types: [],
      },
      include: ['*.ts', '*.mts', '*.cts'],
    })
  );
  write(
    'package.json',
    JSON.stringify({type: 'module', dependencies: {'ui-kit': '1'}})
  );
  write(
    lib + 'package.json',
    JSON.stringify({
      name: 'ui-kit',
      type: 'module',
      exports: {
        '.': {
          types: './button.d.ts',
          node: {import: './esm.js', require: './cjs.cjs'},
          default: './browser.js',
        },
      },
    })
  );
  write(lib + 'button.d.ts', 'export {}');
  for (const name of ['esm', 'cjs', 'browser'])
    write(
      lib + name + (name === 'cjs' ? '.cjs' : '.js'),
      button.replace('ui-button', 'ui-' + name)
    );
  const text =
    "import './empty.js';\nhtml`<ui-esm></ui-esm><ui-cjs></ui-cjs><ui-browser></ui-browser>`";
  write('empty.ts', 'export {}');
  const files = ['cts', 'mts', 'ts'].map((ext) => write('app.' + ext, text));
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: root,
    eagerness: 'lazy',
  });
  t.onTestFinished(() => registry.dispose());
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
    rules: {'no-unknown-tag-name': 'warn', 'no-missing-import': 'warn'},
  });
  for (const file of [...files, files[0]]) {
    const cjs = file.endsWith('.cts');
    const tag = cjs ? 'ui-cjs' : 'ui-esm';
    const items = await session.complete(file, text.indexOf(tag) + 3, {
      dependencyTag: tag,
    });
    assert.deepEqual(
      items.filter((i) => i.dependency).map((i) => i.label),
      [tag],
      file
    );
    assert.equal(
      items.find((i) => i.label === tag)?.dependency?.specifier,
      cjs ? undefined : 'ui-kit'
    );
    const diagnostics = (await session.analyzeFile(file)).diagnostics;
    assert.deepEqual(
      diagnostics.map((d) => d.source),
      cjs ? [unknown, missing, unknown] : [missing, unknown, unknown]
    );
  }
  const bare = text.slice(text.indexOf('html'));
  await registry.update(files.map((fileName) => ({fileName, text: bare})));
  for (const file of files) {
    const cjs = file.endsWith('.cts');
    const tag = cjs ? 'ui-cjs' : 'ui-esm';
    const items = await session.complete(file, bare.indexOf(tag) + 3, {
      dependencyTag: tag,
    });
    const item = items.find((i) => i.label === tag);
    assert.ok(item);
    assert.equal(
      item.registration?.edit?.newText,
      cjs ? undefined : "import 'ui-kit';\n"
    );
    const actions = await session.codeActions(file, item.range);
    assert.equal(
      actions.some((a) => a.source === missing),
      !cjs
    );
  }
});
