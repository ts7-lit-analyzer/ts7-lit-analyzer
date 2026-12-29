import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {test, vi} from 'vitest';
import {
  createTemplateAnalysisSession,
  type LazyRegistrySession,
} from '../packages/analyzer-core/dist/index.js';
import {contextFor} from '../packages/analyzer-core/dist/project-context.js';
import {
  fileName,
  currentDirectory,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

// Spy on core's Snapshot prototype even when pnpm installs a separate root SDK.
const requireSDK = createRequire(
  new URL('../packages/analyzer-core/dist/index.js', import.meta.url)
);
const {Snapshot}: typeof import('typescript/async') = await import(
  requireSDK.resolve('typescript/async')
);

const mismatch = 'no-incompatible-type-binding';
const header =
  imports +
  `
type Icon = 'back' | 'search';
class MyHeader extends HTMLElement {
  leftIcons: Icon[] = [];
  readonlyIcons!: readonly Icon[];
  tuple!: [Icon, Icon];
  config!: {side: 'left' | 'right'};
  icons!: {name: Icon}[];
  arrays!: 'back'[] | 'search'[];
  pairs!: ['back', 'back'] | ['search', 'search'];
  records!: ({a: 'back', b: 'back'} | {a: 'search', b: 'search'})[];
}
customElements.define('my-header', MyHeader);
const typed: Icon[] = ['back'];
const wide = ['back'];
const frozen = ['back'] as const;
`;

const writes = [
  ['leftIcons', "['back']"],
  ['leftIcons', "['back', 'search']"],
  ['leftIcons', "['typo']", 'reject'],
  ['leftIcons', "['back', 'typo']", 'reject'],
  ['leftIcons', 'typed'],
  ['leftIcons', 'wide', 'reject'],
  ['leftIcons', "['back'] as const"],
  ['leftIcons', "['back'] satisfies Icon[]"],
  ['leftIcons', 'frozen', 'reject'],
  ['leftIcons', "[...typed, 'search']"],
  ['leftIcons', "[...wide, 'search']", 'reject'],
  ['readonlyIcons', 'frozen'],
  ['readonlyIcons', "['back']"],
  ['tuple', "['back', 'search']"],
  ['tuple', "['back']", 'reject'],
  ['config', "{side: 'left'}"],
  ['config', "{side: 'typo'}", 'reject'],
  ['icons', "[{name: 'back'}]"],
  ['icons', "[{name: 'typo'}]", 'reject'],
  ['arrays', "['back', 'search']", 'reject'],
  ['pairs', "['back', 'search']", 'reject'],
  ['records', "[{a: 'back', b: 'search'}]", 'reject'],
] as const;

test('strict TS7 rejects the expected direct writes in an isolated project', async (t) => {
  const direct = writes.map(
    ([name, expression]) => `header.${name} = ${expression};`
  );
  const control =
    header + 'declare const header: MyHeader;\n' + direct.join('\n') + '\n';
  const {registry} = await project(t, control, 'eager');
  const view = await registry.collect();
  await contextFor(registry).read(view, async ({program}) => {
    const diagnostics = await program.getSemanticDiagnostics(fileName);
    assert.deepEqual(
      new Set(
        diagnostics.map(({pos}) =>
          control.slice(
            control.lastIndexOf('\n', pos) + 1,
            control.indexOf('\n', pos)
          )
        )
      ),
      new Set(direct.filter((_, i) => writes[i][2] === 'reject'))
    );
  });
});

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} inline property writes agree with isolated strict TS7 assignments`, async (t) => {
    let source = header;
    const rejected = [];
    for (const [name, expression, expected] of writes) {
      const line = markup(`<my-header .${name}=\${${expression}}></my-header>`);
      if (expected === 'reject') {
        const start = source.length + line.indexOf('.' + name) + 1;
        rejected.push({
          source: mismatch,
          severity: 'error',
          range: {start, end: start + name.length},
        });
      }

      source += line + '\n';
    }

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.codes, []);
    assert.deepEqual(
      result.diagnostics.map(({source, severity, range}) => ({
        source,
        severity,
        range,
      })),
      rejected
    );

    const muted = await analyze({strict: true, rules: {[mismatch]: 'off'}});
    assert.deepEqual(muted.diagnostics, []);
    assert.deepEqual(muted.codes, []);
  });
}

function write(expression: string, name = 'leftIcons') {
  return markup(
    '😀<my-header .' + name + '=${' + expression + '}></my-header>'
  );
}

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} contextual writes retain narrowing, setter identity and shifted ranges`, async (t) => {
    const source = [
      imports,
      'const unrelated: number = "wrong";',
      write("(['back'])"),
      write("['back'] as const"),
      'function show(input: string) {',
      '  if (input === "back") {',
      write('[input]'),
      '  }',
      write('[input]'),
      '  {class MyHeader {leftIcons!: string[];}',
      write("['back']"),
      '  }',
      '}',
      'class MyHeader extends HTMLElement {',
      '  get leftIcons(): number {return 1;}',
      '  set leftIcons(value: ("back" | "search")[]) {}',
      '}',
      'customElements.define("my-header", MyHeader);',
      write("['back']"),
      write("['typo']"),
    ].join('\r\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    const offsets = [...source.matchAll(/\.leftIcons=/g)].map(
      (match) => match.index + 1
    );
    assert.deepEqual(result.codes, []);
    assert.deepEqual(
      result.diagnostics.map(({range, targetTypeText}) => [
        range,
        targetTypeText,
      ]),
      [3, 4, 6].map((index) => [
        {start: offsets[index], end: offsets[index] + 9},
        '("back" | "search")[]',
      ])
    );
  });

  test(`${mode} contextual success needs assignment-local compiler evidence`, async (t) => {
    const source = [
      header.replace(
        'leftIcons:',
        `indexed!: {1: Icon, [n: number]: Icon};
        branded!: Icon[] & {brand: 'tag'};
        optional!: {name: Icon, count?: number}[];
        leftIcons:`
      ),
      'const otherError: number = "bad";',
      write("['back']"),
      write("{side: 'left', side: 'left'}", 'config'),
      write("{side: 'left', extra: 1}", 'config'),
      write("[{name: 'back', count: unresolved}]", 'optional'),
      write("['back']", 'indexed'),
      write("['back']", 'branded'),
      write('{}', 'config'),
      write("{side: 'left'}", 'config'),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.names, [
      'config',
      'config',
      'optional',
      'indexed',
      'branded',
      'config',
    ]);
    assert.ok(result.ids.every((id) => id === mismatch));
  });

  test(`${mode} projecting a generator cannot change another file's inferred input`, async (t) => {
    const producer = [
      header.replace(
        "side: 'left' | 'right'",
        "side: 'left' | 'right', next: Icon"
      ),
      "declare global { interface HTMLElementTagNameMap {'my-header': MyHeader} }",
      'function *g() {',
      write("{side: 'left', next: yield 1}", 'config'),
      '}',
      'export type Next = ReturnType<typeof g> extends Generator<unknown, unknown, infer N> ? N : never;',
    ].join('\n');
    const consumer = [
      imports,
      "import type {Next} from './producer.js';",
      'declare const x: Next;',
      write("[x, 'back']"),
      write("['back']"),
    ].join('\n');

    const {registry} = await project(t, consumer, mode, {
      'producer.ts': producer,
    });
    const session = createTemplateAnalysisSession(registry);
    const other = join(currentDirectory, 'src/producer.ts');
    const files = [fileName, other];
    const separate = [
      (await session.analyzeFile(fileName)).diagnostics,
      (await session.analyzeFile(other)).diagnostics,
    ];
    assert.deepEqual(
      separate[0].map(({source}) => source),
      [mismatch]
    );

    for (const order of [files, files.toReversed()]) {
      const combined = await session.analyzeFiles(order);
      assert.deepEqual(
        combined.map(({diagnostics}) => diagnostics),
        order.map((file) => separate[files.indexOf(file)])
      );
    }

    assert.deepEqual(
      separate[1].map(({source}) => source),
      [mismatch]
    );
  });

  test(`${mode} optional property writes use the compiler's declared field type`, async (t) => {
    const source = [
      header.replace('leftIcons: Icon[] = [];', 'leftIcons?: Icon[];'),
      write("['back']"),
      write("['back'] as const"),
      write("['typo']"),
    ].join('\n');

    for (const exactOptionalPropertyTypes of [false, true]) {
      const {analyze} = await project(
        t,
        source,
        mode,
        {},
        {exactOptionalPropertyTypes}
      );
      const result = await analyze();
      assert.deepEqual(result.codes, []);
      assert.deepEqual(result.ids, [mismatch]);
      assert.equal(
        result.diagnostics[0].range.start,
        source.lastIndexOf('leftIcons')
      );
    }
  });

  test(`${mode} directive text inside strings and templates is not a suppression`, async (t) => {
    const source = [
      header,
      "const docs = '// @ts-ignore';",
      'const sample = `/* @ts-expect-error */ ${1} // @ts-nocheck`;',
      markup('<p>// @ts-ignore</p>'),
      write("['back']"),
      write("['typo']"),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [mismatch]);
    assert.equal(
      result.diagnostics[0].range.start,
      source.lastIndexOf('leftIcons')
    );
  });

  test(`${mode} overlapping substitutions and custom tags cannot change a sibling's inference`, async (t) => {
    const inner = 'html`<my-header .leftIcons=${["back"]}></my-header>`';
    const source = [
      header.replace(
        "side: 'left' | 'right'",
        "side: 'left' | 'right', child: unknown"
      ),
      write("{side: 'left', child: " + inner + '}', 'config'),
      'declare function custom<T>(strings: TemplateStringsArray, value: T): T;',
      'const prior = custom`<my-header .leftIcons=${["back"]}></my-header>`;',
      write('[...prior]'),
      write("['back']"),
      'declare const sameSignature: typeof html;',
      'sameSignature`<my-header .leftIcons=${["back"]}></my-header>`;',
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze({
      htmlTemplateTags: ['custom', 'sameSignature'],
    });
    assert.deepEqual(result.names, [
      'config',
      'leftIcons',
      'leftIcons',
      'leftIcons',
      'leftIcons',
    ]);
    assert.ok(result.ids.every((id) => id === mismatch));
  });

  test(`${mode} suppressed or unchecked assignments retain the existing failure`, async (t) => {
    for (const prefix of [
      '// @ts-nocheck',
      '/* @ts-ignore */',
      '// @ts-expect-error',
      '',
    ]) {
      const source = prefix + '\n' + header + write("['back']");
      const {analyze} = await project(t, source, mode, {}, {noCheck: !prefix});
      const result = await analyze();
      assert.deepEqual(result.names, ['leftIcons'], prefix);
    }
  });
}

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} imported aliases and namespace tags need canonical package evidence`, async (t) => {
    const literal = write("['back']");
    const source = [
      header,
      "import {html as h} from 'lit';",
      "import * as tags from 'lit';",
      "declare const borrowed: typeof import('lit');",
      "import {html as copy} from './node_modules/lit-html/lit-html.js';",
      literal.replace('html', 'h'),
      literal.replace('html', 'tags.html'),
      literal.replace('html', 'borrowed.html'),
      literal.replace('html', 'copy'),
    ].join('\n');

    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/lit-html.d.ts':
        'export declare const html: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;',
    });

    const result = await analyze({htmlTemplateTags: ['copy', 'borrowed.html']});
    assert.deepEqual(
      result.diagnostics.map(({range}) => range.start),
      ['borrowed.html', 'copy'].map((tag) =>
        source.indexOf('leftIcons', source.indexOf(tag + '`'))
      )
    );
  });

  test(`${mode} ineligible bindings perform no native update`, async (t) => {
    const source = [
      header,
      "import {live} from 'lit/directives/live.js';",
      'declare function custom<T>(strings: TemplateStringsArray, value: T): T;',
      'custom`<my-header .leftIcons=${["back"]}></my-header>`;',
      markup(
        '<!-- @ts-ignore --><my-header .leftIcons=${["back"]}></my-header>'
      ),
      write('typed'),
      write('wide'),
      write('frozen'),
      write("['back'] satisfies Icon[]"),
      write("['back'] as string[]"),
      write("live(['back'])"),
      write("['unknown']", 'unresolved'),
      markup('<div @input=${["back"]} ?hidden=${["back"]}></div>'),
    ].join('\n');

    const {analyze, registry} = await project(t, source, mode);
    const muted = await project(t, header + write("['back']"), mode);
    if (mode === 'lazy') {
      await (registry as LazyRegistrySession).collectScope([fileName]);
      await (muted.registry as LazyRegistrySession).collectScope([fileName]);
    }

    const update = vi.spyOn(Snapshot.prototype, 'update');
    t.onTestFinished(() => {
      update.mockRestore();
    });
    const result = await analyze({htmlTemplateTags: ['custom']});
    assert.deepEqual(result.names, [
      'leftIcons',
      'leftIcons',
      'leftIcons',
      'leftIcons',
      'leftIcons',
      'input',
      'hidden',
    ]);
    assert.equal(update.mock.calls.length, 0);

    assert.deepEqual(
      (await muted.analyze({rules: {[mismatch]: 'off'}})).diagnostics,
      []
    );
    assert.equal(update.mock.calls.length, 0);
  });

  test(`${mode} one layer across file groups, shared by identical requests only`, async (t) => {
    const content =
      imports +
      "import './header.js';\n" +
      write("['back']") +
      '\n' +
      write("['typo']");
    const extra = ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'];
    const {registry} = await project(t, content, mode, {
      'header.ts':
        header +
        'declare global { interface HTMLElementTagNameMap {"my-header": MyHeader} }',
      ...Object.fromEntries(extra.map((file) => [file, content])),
      'unrequested.ts': content,
    });

    const files = [
      fileName,
      ...extra.map((file) => join(currentDirectory, 'src', file)),
    ];
    if (mode === 'lazy') {
      await (registry as LazyRegistrySession).collectScope(files);
    }

    const session = createTemplateAnalysisSession(registry);
    const update = vi.spyOn(Snapshot.prototype, 'update');
    t.onTestFinished(() => {
      update.mockRestore();
    });
    const initial = await session.analyzeFiles(files);
    for (const [index, result] of initial.entries()) {
      assert.equal(result.fileName, files[index]);
      assert.deepEqual(result.issues, []);
      assert.deepEqual(
        result.diagnostics.map(({range}) => range.start),
        [content.lastIndexOf('leftIcons')]
      );
    }

    assert.equal(update.mock.calls.length, 1);
    const layer = update.mock.calls[0][0];
    assert.equal(layer.fileSystem?.kind, 'layer');
    assert.deepEqual(
      Object.keys(layer.fileSystem.files).sort(),
      files.toSorted()
    );
    assert.equal(layer.createPrograms, undefined);
    const other = createTemplateAnalysisSession(registry);
    const expected = initial.map((result) => result.diagnostics);
    const reversed = await other.analyzeFiles(files.toReversed());
    assert.deepEqual(
      reversed.map((result) => result.diagnostics),
      expected.toReversed()
    );
    assert.equal(update.mock.calls.length, 1);
    assert.deepEqual(
      (await session.analyzeFile(fileName)).diagnostics,
      expected[0]
    );
    assert.equal(update.mock.calls.length, 2);
    assert.deepEqual(Object.keys(update.mock.calls[1][0].fileSystem!.files), [
      fileName,
    ]);
    assert.deepEqual(
      (await session.analyzeFiles(files)).map((result) => result.diagnostics),
      expected
    );
    assert.equal(update.mock.calls.length, 3);
  });

  test(`${mode} editing a literal or its target agrees with a fresh project`, async (t) => {
    const valid = header + write("['back']");
    const {registry} = await project(t, valid, mode);
    const session = createTemplateAnalysisSession(registry);
    const initial = await session.analyzeFile(fileName);
    assert.deepEqual(initial.diagnostics, []);

    const typo = header + write("['typo']");
    const narrowed = valid.replace("'back' | 'search'", "'search'");
    for (const text of [typo, valid, narrowed, valid]) {
      await registry.update([{fileName, text}]);
      const next = await session.analyzeFile(fileName);
      const fresh = await project(t, text, mode);
      assert.deepEqual(next.diagnostics, (await fresh.analyze()).diagnostics);
      assert.equal(next.diagnostics.length, text === valid ? 0 : 1);
      assert.deepEqual(next.issues, []);
      assert.deepEqual(initial.diagnostics, []);
    }
  });
}

const surface = `
export declare class OptionsSurface {
  options?: {events: ('click' | 'view')[]};
}
type Constructor = new (...args: any[]) => HTMLElement;
export declare function mix<T extends Constructor>(base: T):
  T & (new (...args: any[]) => OptionsSurface);
`;

const derived = [
  imports,
  "import {mix} from './surface.js';",
  'class MyHeader extends mix(HTMLElement) {}',
  'customElements.define("my-header", MyHeader);',
  'declare global { interface HTMLElementTagNameMap {"my-header": MyHeader} }',
  'const stored = {events: ["click"]};',
].join('\n');

const options = ['{events: ["click"]}', '{events: ["typo"]}', 'stored'];

for (const exactOptionalPropertyTypes of [false, true]) {
  const settings = {exactOptionalPropertyTypes};
  const declarations = {'surface.d.ts': surface};
  test(`strict TS7 verifies the mixin surface with exact optional properties ${exactOptionalPropertyTypes}`, async (t) => {
    const direct = options.map(
      (value) => `document.createElement('my-header').options = ${value};`
    );
    const source = [derived, ...direct].join('\n') + '\n';
    const {registry} = await project(
      t,
      source,
      'eager',
      declarations,
      settings
    );
    const view = await registry.collect();
    await contextFor(registry).read(view, async ({program}) => {
      const errors = await program.getSemanticDiagnostics(fileName);
      assert.deepEqual(
        errors.map(({pos}) =>
          source.slice(
            source.lastIndexOf('\n', pos) + 1,
            source.indexOf('\n', pos)
          )
        ),
        direct.slice(1)
      );
    });
  });

  for (const mode of ['lazy', 'eager'] as const) {
    test(`${mode} respects a declared mixin field with exact optional properties ${exactOptionalPropertyTypes}`, async (t) => {
      const source = [
        derived,
        ...options.map((value) => write(value, 'options')),
      ].join('\n');
      const {analyze} = await project(t, source, mode, declarations, settings);
      const result = await analyze();
      assert.deepEqual(result.codes, []);
      assert.deepEqual(result.ids, [mismatch, mismatch]);
      assert.deepEqual(
        result.diagnostics.map(({range}) => range),
        [...source.matchAll(/\.options=/g)].slice(1).map(({index}) => ({
          start: index + 1,
          end: index + 8,
        }))
      );
    });
  }
}

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} maps inherited setters through their own projected file`, async (t) => {
    const base = [
      imports,
      write("['back']"),
      write("['search']"),
      'export class Base extends HTMLElement {',
      '  get leftIcons(): number { return 1; }',
      '  set leftIcons(value: ("back" | "search")[]) {}',
      '}',
    ].join('\n');
    const source = [
      imports,
      "import {Base} from './base.js';",
      write("['back']"),
      'class MyHeader extends Base {}',
      'customElements.define("my-header", MyHeader);',
      'declare global { interface HTMLElementTagNameMap {"my-header": MyHeader} }',
      write("['typo']"),
    ].join('\n');
    const {registry} = await project(t, source, mode, {'base.ts': base});
    const files = [fileName, join(currentDirectory, 'src/base.ts')];
    if (mode === 'lazy') {
      await (registry as LazyRegistrySession).collectScope(files);
    }

    const update = vi.spyOn(Snapshot.prototype, 'update');
    t.onTestFinished(() => {
      update.mockRestore();
    });
    const results =
      await createTemplateAnalysisSession(registry).analyzeFiles(files);
    assert.deepEqual(
      results.flatMap((result) => result.issues),
      []
    );
    assert.deepEqual(
      results.map((result) => result.diagnostics.map((d) => d.range.start)),
      [[source.lastIndexOf('leftIcons')], []]
    );
    assert.equal(update.mock.calls.length, 1);
    assert.deepEqual(
      Object.keys(update.mock.calls[0][0].fileSystem!.files).sort(),
      files.toSorted()
    );
  });

  test(`${mode} inherited fields follow edits and concrete overrides`, async (t) => {
    const valid = [
      imports,
      'class Base extends HTMLElement {leftIcons!: ("back" | "search")[];}',
      'class MyHeader extends Base {}',
      'customElements.define("my-header", MyHeader);',
      write("['back']"),
    ].join('\n');
    const {registry} = await project(t, valid, mode);
    const session = createTemplateAnalysisSession(registry);
    assert.deepEqual((await session.analyzeFile(fileName)).diagnostics, []);
    const narrow = valid.replace('"back" | ', '');
    const override = valid.replace(
      'Base {}',
      'Base {declare leftIcons: "search"[];}'
    );
    for (const text of [narrow, valid, override, valid]) {
      await registry.update([{fileName, text}]);
      const next = await session.analyzeFile(fileName);
      const fresh = await project(t, text, mode);
      assert.deepEqual(next.diagnostics, (await fresh.analyze()).diagnostics);
      assert.equal(next.diagnostics.length, text === valid ? 0 : 1);
      assert.deepEqual(next.issues, []);
    }
  });
}

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} refreshes an inherited field when only its declaration file changes`, async (t) => {
    const source = derived + '\n' + write(options[0], 'options');
    const {registry} = await project(t, source, mode, {
      'surface.d.ts': surface,
    });
    const session = createTemplateAnalysisSession(registry);
    assert.deepEqual((await session.analyzeFile(fileName)).diagnostics, []);

    const narrow = surface.replace("'click' | ", '');
    for (const text of [narrow, surface]) {
      await registry.update([
        {fileName: join(currentDirectory, 'src/surface.d.ts'), text},
      ]);
      const next = await session.analyzeFile(fileName);
      const fresh = await project(t, source, mode, {'surface.d.ts': text});
      assert.deepEqual(next.diagnostics, (await fresh.analyze()).diagnostics);
      assert.equal(next.diagnostics.length, text === narrow ? 1 : 0);
      assert.deepEqual(next.issues, []);
    }
  });

  test(`${mode} excludes ambiguous, structural and generic inherited declarations`, async (t) => {
    const source = [
      imports,
      'type Icons = ("back" | "search")[];',
      'declare class Field {leftIcons: Icons;}',
      'interface Shape {leftIcons: Icons;}',
      'type Mix<T> = new (...args: any[]) => T;',
      'declare const Combined: typeof HTMLElement & Mix<Field> & Mix<Shape>;',
      'declare const Structural: typeof HTMLElement & Mix<Shape>;',
      'class Generic<T> extends HTMLElement {leftIcons!: Icons;}',
      'class Inferred extends HTMLElement {leftIcons = [] as Icons;}',
      ...['Combined', 'Structural', 'Generic<string>', 'Inferred'].flatMap(
        (base, index) => [
          `class Item${index} extends ${base} {}`,
          `customElements.define("test-${index}", Item${index});`,
          write("['back']").replaceAll('my-header', 'test-' + index),
        ]
      ),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [mismatch, mismatch, mismatch, mismatch]);
    assert.deepEqual(
      result.diagnostics.map(({range}) => range),
      [...source.matchAll(/\.leftIcons=/g)].map(({index}) => ({
        start: index + 1,
        end: index + 10,
      }))
    );
  });

  test(`${mode} skips projection for inherited writes with no eligible failure`, async (t) => {
    const source = [
      derived,
      'const typed: OptionsSurface["options"] = {events: ["click"]};',
      'import type {OptionsSurface} from "./surface.js";',
      write('typed', 'options'),
      write('stored', 'options'),
      markup(
        '<!-- @ts-ignore --><my-header .options=${{events: ["click"]}}></my-header>'
      ),
    ].join('\n');
    const files = {'surface.d.ts': surface};
    const active = await project(t, source, mode, files);
    const off = await project(
      t,
      derived + '\n' + write(options[0], 'options'),
      mode,
      files
    );
    if (mode === 'lazy') {
      for (const {registry} of [active, off]) {
        await (registry as LazyRegistrySession).collectScope([fileName]);
      }
    }

    const update = vi.spyOn(Snapshot.prototype, 'update');
    t.onTestFinished(() => {
      update.mockRestore();
    });
    assert.deepEqual((await active.analyze()).ids, [mismatch]);
    assert.deepEqual((await off.analyze({rules: {[mismatch]: 'off'}})).ids, []);
    assert.equal(update.mock.calls.length, 0);
  });
}

test('private failures preserve ordinary diagnostics, cancellation publishes nothing', async (t) => {
  const {registry} = await project(t, header + write("['back']"), 'eager');
  const session = createTemplateAnalysisSession(registry);
  const update = vi.spyOn(Snapshot.prototype, 'update');
  t.onTestFinished(() => {
    update.mockRestore();
  });
  update.mockRejectedValueOnce(new Error('unavailable layer'));
  const regular = await session.analyzeFile(fileName);
  assert.deepEqual(
    regular.diagnostics.map(({source}) => source),
    [mismatch]
  );
  const child = await session.analyzeFile(fileName);
  assert.deepEqual(child.diagnostics, []);
  const snapshot = await update.mock.results[1].value;
  const {ensurePrograms} = update.mock.calls[1][0];
  assert.ok(Array.isArray(ensurePrograms));
  const layer = snapshot.getProject(ensurePrograms[0]);
  assert.ok(layer);
  const controller = new AbortController();
  const check = vi.spyOn(layer.checker, 'isTypeAssignableTo');
  t.onTestFinished(() => {
    check.mockRestore();
  });
  check.mockResolvedValueOnce(false);
  assert.deepEqual(
    (await session.analyzeFile(fileName)).diagnostics,
    regular.diagnostics
  );

  const prior = session.current();
  check.mockImplementationOnce(async () => {
    controller.abort(new Error('cancelled assignment'));
    return true;
  });
  await assert.rejects(
    session.analyzeFile(fileName, {signal: controller.signal}),
    /cancelled assignment/
  );
  assert.equal(session.current(), prior);
  assert.ok(snapshot.isDisposed());
  assert.deepEqual((await session.analyzeFile(fileName)).diagnostics, []);
  assert.equal(update.mock.calls.length, 3);

  const unusable = await update.mock.results[2].value;
  const program = unusable.getProject(ensurePrograms[0])?.program;
  assert.ok(program);
  vi.spyOn(program, 'getSourceFile').mockResolvedValueOnce(undefined);
  assert.deepEqual(
    (await session.analyzeFile(fileName)).diagnostics,
    regular.diagnostics
  );
  assert.ok(unusable.isDisposed());
});

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} documented attributes leave the contextual snapshot batch unchanged`, async (t) => {
    const declaration = header.replace(
      'class MyHeader',
      "/** @attr {'top'|'bottom'} side */\nclass MyHeader"
    );
    const docs = markup('<my-header side="left"></my-header>');
    const contextual = write("['back']") + write("['typo']");
    const update = vi.spyOn(Snapshot.prototype, 'update');
    t.onTestFinished(() => {
      update.mockRestore();
    });
    for (const [code, names, layers] of [
      [docs, ['side'], 0],
      [contextual, ['leftIcons'], 1],
      [contextual + docs, ['leftIcons', 'side'], 1],
    ] as const) {
      const {registry, analyze} = await project(t, declaration + code, mode);
      if (mode === 'lazy') {
        await (registry as LazyRegistrySession).collectScope([fileName]);
      } else {
        await registry.collect();
      }
      update.mockClear();
      const result = await analyze();
      assert.deepEqual(result.names, names);
      assert.deepEqual(result.codes, []);
      assert.equal(update.mock.calls.length, layers);
    }
  });
}
