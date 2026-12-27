import assert from 'node:assert/strict';
import {symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {test, vi, type TestContext} from 'vitest';
import {API} from 'typescript/async';
import {createFileSystemLayer} from 'typescript/fs';
import {TemplateDocumentsCache} from '../dist/template/documents.js';
import {possibleTagRename} from '@ts7-lit-analyzer/analyzer-core';
import {connectToServer} from '@ts7-lit-analyzer/analyzer-core/server';
import {createTestProject} from '../../../tests/project-builder.js';

const registration = "customElements.define('x-card', Card);";
const card = 'export class Card extends HTMLElement { price = 3; }';
const globalMap =
  'declare global { interface HTMLElementTagNameMap { "x-card": Card; } }';
const main = [
  "import {html} from 'lit';",
  card,
  registration,
  globalMap,
  "interface HTMLElementTagNameMap { 'x-card': string; }",
  'html`<x-card .price=${1}></x-card>`;',
].join('\r\n');

async function fixture(
  t: TestContext,
  text = main,
  extra: Record<string, string> = {}
) {
  const {root, write} = createTestProject(t.onTestFinished);
  symlinkSync(
    join(import.meta.dirname, '../../../tests/fixtures/reference/node_modules'),
    join(root, 'node_modules'),
    'dir'
  );
  const config = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'ESNext',
        target: 'ESNext',
        moduleResolution: 'Bundler',
        types: [],
        strict: true,
        allowJs: true,
        jsx: 'preserve',
      },
      include: ['src'],
    })
  );
  const file = write('src/main.ts', text);
  for (const [path, content] of Object.entries(extra)) {
    write(path, content);
  }

  const overlays = new Map<string, string>();
  const api = new API<true>({cwd: root, runExternalCode: false});
  const reads = vi
    .spyOn(api, 'getCurrentLanguageServerSnapshot')
    .mockImplementation(() =>
      api.createSnapshot({
        openProjects: [config],
        openFiles: [file],
        ensurePrograms: true,
        fileSystem: createFileSystemLayer([...overlays]),
      })
    );
  const open = vi
    .spyOn(API, 'fromLSPConnection')
    .mockImplementation(async () => api);
  const connection = await connectToServer('test-pipe');
  open.mockRestore();
  t.onTestFinished(() => connection.dispose());
  const association = await connection.defaultProject(file);
  assert.ok(association);
  const project = await connection.openProject(association, [file]);
  await project.templates.analyzeFiles([file]);
  const rename = (
    offset: number,
    next?: string,
    signal = new AbortController().signal
  ) => project.templates.renameTag(file, offset, next, signal);
  return {file, root, write, project, connection, reads, overlays, rename};
}

test('declarations and both HTML names have identical verified origins', async (t) => {
  const {rename} = await fixture(t);
  const positions = [...main.matchAll(/x-card/g)].map((match) => match.index);
  for (const [i, start] of positions.entries()) {
    const origin = await rename(start);
    assert.deepEqual(
      origin,
      i === 2 ? undefined : {tagName: 'x-card', range: {start, end: start + 6}}
    );
  }

  const plan = await rename(positions[0]!, 'x-other');
  assert.deepEqual(
    plan?.files?.[0]?.ranges.map((range) => range.start),
    positions.filter((_, i) => i !== 2)
  );
});

test('canonical decorator alias and all declarations of the real global map participate', async (t) => {
  const text = main
    .replace(registration, '')
    .replace(
      card,
      "import {LitElement} from 'lit'; import {customElement as define} from 'lit/decorators.js';\n@define('x-card') " +
        card.replace('HTMLElement', 'LitElement')
    );
  const {rename, root, file, project} = await fixture(t, text, {
    'src/local.d.ts':
      'declare global { interface HTMLElementTagNameMap { "x-card": import("./main.js").Card; } } export {};',
    'src/extra.ts':
      'declare global { interface HTMLElementTagNameMap { "x-card": import("./main.js").Card; } } export {};',
  });
  const result = await rename(text.indexOf('x-card'), 'x-new');
  assert.deepEqual(
    result?.files?.map((item) => [item.fileName, item.ranges.length]),
    [
      [join(root, 'src/extra.ts'), 1],
      [join(root, 'src/local.d.ts'), 1],
      [file, 4],
    ]
  );
  assert.equal(
    await project.templates.renameTag(
      join(root, 'src/local.d.ts'),
      55,
      undefined,
      new AbortController().signal
    ),
    undefined
  );
});

for (const [label, definition] of Object.entries({
  window: 'window.' + registration,
  constant: "const tag = 'x-card'; customElements.define(tag, Card);",
  conditional: 'if (true) ' + registration,
  shadow:
    'const customElements = {define(...args:unknown[]) {}}; ' + registration,
  literal: "customElements.define('x-\\u0063ard',Card);",
  scoped:
    "const local = new CustomElementRegistry(); local.define('x-card',Card);",
  duplicate: registration + registration,
  conflicting:
    registration +
    "class Other extends HTMLElement {} customElements.define('x-card',Other);",
  ambiguous:
    registration +
    "const local = new CustomElementRegistry(); local.define('x-card',Card);",
  alias: "const C = Card; customElements.define('x-card',C);",
  'map only': '',
  'local decorator':
    "function define(tag:string){return (cls: unknown)=>{};} @define('x-card') class Other extends HTMLElement {}",
})) {
  test('refuses ' + label + ' registration', async (t) => {
    const text = main.replace(registration, definition);
    const {rename} = await fixture(t, text);
    assert.equal(await rename(text.lastIndexOf('x-card')), undefined);
  });
}

for (const [label, value] of Object.entries({
  constructor: "'x-card': typeof Card",
  different: "'x-card': HTMLElement",
  unavailable: "'x-card': Missing",
  computed: "['x-card']: Card",
  escaped: "'x-\\u0063ard': Card",
  union: "'x-card': Card | null",
  optional: "'x-card'?: Card",
})) {
  test('refuses a second ' + label + ' global declaration', async (t) => {
    const text =
      main +
      '\ndeclare global {interface HTMLElementTagNameMap {' +
      value +
      '}}';
    const {rename} = await fixture(t, text);
    assert.equal(await rename(text.indexOf('x-card')), undefined);
  });
}

test('external global declarations are never edit targets', async (t) => {
  const text = main + "\nimport 'library';";
  const {rename, overlays, connection, project, file, root} = await fixture(
    t,
    text
  );
  overlays.set(
    join(root, 'node_modules/library/index.d.ts'),
    "declare global {interface HTMLElementTagNameMap {'x-card': import('../../src/main.js').Card;}} export {};"
  );
  await connection.refreshProject(project, [file]);
  await project.templates.analyzeFiles([file]);
  assert.equal(await rename(text.indexOf('x-card')), undefined);
});

const outside = [
  "import {html as h, svg, css} from 'lit';",
  'const literal = "x-card";',
  'const example = <x-card />;',
  'css`x-card { color: green }`;',
  'other`<x-card></x-card>`;',
  'h`😀 <x-card attr="x-card"><x-card>${h`<x-card></x-card>`}</x-card></x-card>`;',
  'h`<!-- <x-card></x-card> --><x-cards></x-cards><style>x-card {}</style>`;',
  'svg`<x-card></x-card><foreignObject><x-card></x-card></foreignObject>`;',
  'h`<svg><x-card></x-card></svg>`;',
].join('\r\n');

test('one project plan preserves namespace, nesting, closed inputs and the accepted publication', async (t) => {
  const text = "import '../hidden.js';\n" + main;
  const {file, root, project, connection, reads, rename} = await fixture(
    t,
    text,
    {
      'src/consumer.tsx': outside,
      'hidden.js': "import {html} from 'lit';html`<x-card></x-card>`;",
    }
  );
  const result = project.templates.current();
  const view = project.current();
  const inputs = project.inputs();
  const snapshots = reads.mock.calls.length;
  const work = () => ({counts: {}, paths: [], decisions: []});
  const local = work();
  const active = text.lastIndexOf('x-card');
  const prepared = await connection.withWork!(local, () => rename(active));
  assert.deepEqual(Object.keys(prepared!).sort(), ['range', 'tagName']);
  assert.partialDeepStrictEqual(local.counts, {
    templateParses: 0,
    checkedFiles: 0,
  });
  const position = vi.spyOn(project.templates, 'definition');
  for (const start of [
    active,
    text.indexOf('x-card'),
    text.indexOf('x-card', text.indexOf('declare global')),
  ]) {
    const trace = work();
    const plan = await connection.withWork!(trace, () =>
      rename(start, 'x-panel')
    );
    assert.partialDeepStrictEqual(trace.counts, {
      templateParses: 6,
      checkedFiles: 0,
      enriched: 0,
    });
    assert.ok(plan?.files && Object.isFrozen(plan.files));
    const [hidden, consumer, open] = plan.files;
    assert.deepEqual(
      plan.files.map((entry) => [entry.fileName, entry.ranges.length]),
      [
        [join(root, 'hidden.js'), 2],
        [join(root, 'src/consumer.tsx'), 8],
        [file, 4],
      ]
    );
    assert.ok(hidden && open && consumer && Object.isFrozen(consumer.ranges));
    let after = outside;
    for (const {start, end} of consumer.ranges.toReversed()) {
      assert.equal(outside.slice(start, end), 'x-card');
      after = after.slice(0, start) + 'x-panel' + after.slice(end);
    }

    assert.equal(
      after,
      outside
        .replace(/<x-card attr="x-card".*\x60;/, (value) =>
          value.replace(/(<\/?)(x-card)/g, '$1x-panel')
        )
        .replace(
          '<foreignObject><x-card></x-card>',
          '<foreignObject><x-panel></x-panel>'
        )
    );
    assert.equal(project.current(), view);
    assert.equal(project.inputs(), inputs);
    assert.equal(project.templates.current(), result);
    assert.equal(reads.mock.calls.length, snapshots);
  }

  assert.equal(position.mock.calls.length, 0);
});

for (const [label, body] of Object.entries({
  unclosed: '<x-card>',
  opening: '<x-card',
  closing: '</x-card>',
  interrupted: '<x-card <x-other></x-other>',
  'escaped opening': '<x-\\u0063ard></x-card>',
  'escaped closing': '<x-card></x-c\\x61rd>',
  case: '<X-CARD></X-CARD>',
  'unmatched child': '<x-card><span></x-card>',
  collision: '<x-panel></x-panel>',
  'interrupted name': '<x-card${suffix}></x-card${suffix}>',
  mismatch: '<x-card></x-other>',
  'stray end': '<x-card></x-card></x-card>',
  'substituted name': '<${tag}></${tag}>',
})) {
  test(
    'refuses the whole project for ' + label + ' in a closed source',
    async (t) => {
      const prefix =
        label === 'substituted name'
          ? "import {html,literal} from 'lit/static-html.js'; const tag=literal`x-card`;"
          : "import {html} from 'lit';";
      const {rename} = await fixture(t, main, {
        'src/unsafe.ts': prefix + 'html`' + body + '`',
      });
      assert.equal(await rename(main.indexOf('x-card'), 'x-panel'), undefined);
    }
  );
}

test('invalid, unchanged and occupied replacement names never yield an edit', async (t) => {
  const {rename} = await fixture(t, main, {
    'src/taken.ts':
      "class Taken extends HTMLElement {} customElements.define('x-taken',Taken); interface HTMLElementTagNameMap {'x-existing': string;}",
  });
  for (const name of [
    '',
    'X-Card',
    'missing',
    'font-face',
    'x-card',
    'x-taken',
    'x-existing',
    'x-<bad>',
  ]) {
    assert.equal(await rename(main.indexOf('x-card'), name), undefined, name);
  }
});

test('cancellation, failed and superseded projects cannot publish closed inputs', async (t) => {
  const closed = "import {html} from 'lit';html`<x-card></x-card>`;";
  const {rename, project, file, root, connection, overlays} = await fixture(
    t,
    main,
    {'src/other.ts': closed}
  );
  const templates = project.templates;
  const offset = main.indexOf('x-card');
  const previous = templates.current();
  const prepare = TemplateDocumentsCache.prototype.prepare;
  const pending = vi.spyOn(TemplateDocumentsCache.prototype, 'prepare');
  const publish = vi.spyOn(TemplateDocumentsCache.prototype, 'publish');
  const cancelled = new AbortController();
  pending.mockImplementationOnce(async function (
    this: TemplateDocumentsCache,
    ...args
  ) {
    const value = await prepare.apply(this, args);
    cancelled.abort();
    return value;
  });
  await assert.rejects(rename(offset, 'x-next', cancelled.signal));
  await assert.rejects(rename(offset, 'x-next', cancelled.signal));
  pending.mockRejectedValueOnce(new Error('closed source unavailable'));
  await assert.rejects(rename(offset, 'x-next'), /closed source unavailable/);
  assert.equal(templates.current(), previous);
  assert.ok(await rename(offset, 'x-next'));
  assert.equal(pending.mock.calls.length, 3);
  assert.equal(publish.mock.calls.length, 0);

  const started = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  pending.mockImplementationOnce(async function (
    this: TemplateDocumentsCache,
    ...args
  ) {
    started.resolve();
    await resume.promise;
    return prepare.apply(this, args);
  });
  const result = rename(offset, 'x-next');
  await started.promise;
  overlays.set(
    join(root, 'src/other.ts'),
    closed.replaceAll('x-card', 'x-next')
  );
  try {
    await connection.refreshProject(project, [file]);
  } finally {
    resume.resolve();
  }

  await assert.rejects(result);
  assert.equal(publish.mock.calls.length, 0);
  await templates.analyzeFiles([file]);
  assert.equal(await rename(offset, 'x-next'), undefined);
  overlays.clear();
  await connection.refreshProject(project, [file]);
  await templates.analyzeFiles([file]);
  assert.ok(await rename(offset, 'x-next'));
});

test('applying and reverting the plan agrees with new projects', async (t) => {
  const original = "import {html} from 'lit';html`<x-card></x-card>`;";
  const files = {'src/other.ts': original};
  const {rename, project, file, overlays, connection} = await fixture(
    t,
    main,
    files
  );
  const old = main.indexOf('x-card');
  const result = await rename(old, 'x-preview');
  assert.ok(result?.files);
  for (const {fileName, text, ranges} of result.files) {
    let source = text;
    for (const range of ranges.toReversed()) {
      source =
        source.slice(0, range.start) + 'x-preview' + source.slice(range.end);
    }
    overlays.set(fileName, source);
  }

  for (const name of ['x-preview', 'x-card']) {
    await connection.refreshProject(project, [file]);
    await project.templates.analyzeFiles([file]);
    const fresh = await fixture(t, overlays.get(file) ?? main, {
      'src/other.ts': original.replaceAll('x-card', name),
    });
    const compare = async (operation: typeof rename) => {
      const plan = await operation(old, 'x-other');
      assert.ok(plan?.files);
      return plan.files.map(({text, ranges}) => ({text, ranges}));
    };
    assert.deepEqual(await compare(rename), await compare(fresh.rename));
    overlays.clear();
  }
});

test('without a map or template, a direct global declaration can start the operation', async (t) => {
  const text = card + '\n' + registration;
  const {rename} = await fixture(t, text, {
    'src/closed.ts': "import {html} from 'lit';html`<x-card></x-card>`;",
  });
  const result = await rename(text.indexOf('x-card'), 'x-new');
  assert.deepEqual(
    result?.files?.map((file) => file.ranges.length),
    [2, 1]
  );
});

for (const [label, text] of Object.entries({
  'unresolved constructor': "customElements.define('x-panel',Unresolved);",
  'unindexed definition':
    "customElements.define('x-card',class extends HTMLElement {});",
  'generated consumer':
    "// @generated\nimport {html} from 'lit';html`<x-card></x-card>`;",
  'invalid source': "import {html} from 'lit';html`<x-card></x-card>",
})) {
  test('refuses ' + label + ' in a closed source', async (t) => {
    const {rename} = await fixture(t, main, {'src/other.ts': text});
    assert.equal(await rename(main.indexOf('x-card'), 'x-panel'), undefined);
  });
}

test('only a declaration or possible template name can promote explicit rename work', () => {
  for (const [source, admitted] of [
    ["customElements.define('x-card', Card);", true],
    ["@customElement('x-card')", true],
    ["interface HTMLElementTagNameMap {'x-card': Card}", true],
    ['html`<x-card>`', true],
    ['html`</x-card>`', true],
    ["document.createElement('x-card')", false],
    ["const ordinary='x-card'", false],
    ['html`<div x-card>`', false],
    ['html`<div></div>`; const name="x-card";', false],
  ] as const) {
    assert.equal(
      possibleTagRename(source, source.indexOf('x-card') + 2),
      admitted,
      source
    );
  }
});

test('native configuration can veto a new source before a watcher or refresh', async (t) => {
  const {write, project, reads} = await fixture(t);
  const snapshots = reads.mock.calls.length;
  const verify = () =>
    project.verifyProjectInputs(new AbortController().signal, async () => true);
  assert.ok(await verify());
  write(
    'src/nested/more.ts',
    "import {html} from 'lit';html`<x-card></x-card>`;"
  );
  assert.equal(await verify(), false);
  assert.equal(reads.mock.calls.length, snapshots);
});

test('a configured template in a closed source follows the project profile', async (t) => {
  const config = {
    include: ['src'],
    compilerOptions: {
      module: 'ESNext',
      moduleResolution: 'Bundler',
      types: [],
      plugins: [
        {
          name: 'ts7-lit-analyzer',
          htmlTemplateTags: ['view'],
          rules: {'no-unknown-tag-name': 'off'},
        },
      ],
    },
  };
  const {rename} = await fixture(t, main, {
    'tsconfig.json': JSON.stringify(config),
    'src/wrapper.ts':
      'declare function view(parts:TemplateStringsArray): void;view`<!-- @ts-ignore -->' +
      '<x-card><span></span></x-card>'.repeat(512) +
      '`;',
  });
  const result = await rename(main.indexOf('x-card'), 'x-box');
  assert.equal(result?.files?.at(-1)?.ranges.length, 1024);
});

test('inherited configuration participates in the final check without changing the program', async (t) => {
  const base =
    '{"compilerOptions":{"module":"ESNext","moduleResolution":"Bundler","strict":true,"types":[]}}';
  const config = '{"extends":"./base.json","include":["src"]}';
  const {root, project, write} = await fixture(t, main, {
    'tsconfig.json': config,
    'base.json': base,
  });
  const current = project.current();
  const inputs = project.inputs();
  assert.ok(inputs?.extendedConfigs.includes(join(root, 'base.json')));
  const verify = () =>
    project.verifyProjectInputs(new AbortController().signal, async () => true);
  assert.ok(await verify());
  write('base.json', base.replace('true', 'false'));
  assert.equal(await verify(), false);
  write('base.json', base);
  assert.ok(await verify());
  assert.equal(project.current(), current);
});

test('comments, Unicode aliases and prior regexes do not hide exact rename sites', async (t) => {
  const text = main
    .replace("define('x-card'", "define(/* current */'x-card'")
    .replace('"x-card":', '"x-card" /* linked class */ :')
    .replace('html`', 'const regex=/`/; html`');
  const {rename} = await fixture(t, text);
  for (const [index, match] of [...text.matchAll(/x-card/g)].entries()) {
    const offset = match.index + 2;
    assert.ok(possibleTagRename(text, offset));
    const result = await rename(offset, 'x-next');
    assert.equal(
      result?.files?.[0]?.ranges.length,
      index === 2 ? undefined : 4
    );
  }

  const decorated =
    "import {LitElement} from 'lit'; import {customElement as élément} from 'lit/decorators.js'; @élément(/* tag */'x-box') class Box extends LitElement {}";
  const offset = decorated.indexOf('x-box');
  assert.ok(possibleTagRename(decorated, offset));
  const other = await fixture(t, decorated);
  assert.equal(
    (await other.rename(offset, 'x-new'))?.files?.[0]?.ranges.length,
    1
  );
});

const closed = "import {html} from 'lit';html`<x-card></x-card>`;";
for (const [label, body] of Object.entries({
  'unresolved value':
    "import {html} from './missing.js';html`<x-card></x-card>`;",
  'unresolved re-export': "export {html} from './missing.js';",
  'missing path directive': "/// <reference path='./gone.ts' />\nexport {};",
  'missing types directive':
    "/// <reference types='./gone.d.ts' />\nexport {};",
  'late generated marker':
    '/*' + 'license '.repeat(80) + '*/\n// @generated\n' + closed,
  'source map after code': closed + ' //# sourceMappingURL=manual.js.map',
  'parenthesized collision':
    "class Other extends HTMLElement {} customElements.define(('x-panel'), Other);",
  'asserted collision':
    "class Other extends HTMLElement {} customElements.define('x-panel' as const, Other);",
  'bracket collision':
    "class Other extends HTMLElement {} customElements['define']('x-panel', Other);",
  'wrapped callee':
    "class Other extends HTMLElement {} (customElements.define)('x-panel', Other);",
  'bracket duplicate':
    "class Other extends HTMLElement {} if(false) customElements['define']('x-card', Other);",
  'hidden inherited key':
    "import {Card} from './main.js'; interface BaseMap {'x-card':Card;} declare global {interface HTMLElementTagNameMap extends BaseMap {}}",
  'recovered open': "import {html} from 'lit';html`<x-card</x-card>`;",
  'recovered close': "import {html} from 'lit';html`</x-card${suffix}>`;",
  'substituted recovery':
    "import {html,literal} from 'lit/static-html.js';const tag=literal`x-card`;html`<${tag}></${tag}><div`;",
  'incomplete substituted name':
    "import {html,literal} from 'lit/static-html.js';html`<${literal`x-card`}>text`;",
})) {
  test(
    'a closed source with ' + label + ' prevents a partial rename',
    async (t) => {
      const {rename} = await fixture(t, main, {'src/check.ts': body});
      assert.equal(await rename(main.indexOf('x-card'), 'x-panel'), undefined);
    }
  );
}

test('MathML stays unchanged and integration points contain HTML', async (t) => {
  const body = [
    "import {html} from 'lit';",
    'html`<math><x-card></x-card><x-panel></x-panel>',
    '<mi><x-card></x-card></mi>',
    '<annotation-xml encoding="text/html"><x-card></x-card></annotation-xml>',
    '</math><svg><foreignObject><x-card></x-card></foreignObject></svg>`;',
  ].join('\n');
  const {rename} = await fixture(t, main, {'src/check.ts': body});
  const result = await rename(main.indexOf('x-card'), 'x-panel');
  assert.deepEqual(
    result?.files?.[0]?.ranges.map((range) => range.start),
    [...body.matchAll(/x-card/g)].slice(2).map((match) => match.index)
  );
});

test('ordinary text containing generator examples is editable', async (t) => {
  const text =
    closed +
    '\nconst explanation = "// @generated";\nconst example=`\n//# sourceMappingURL=example\n`;';
  const {rename} = await fixture(t, main, {'src/check.ts': text});
  assert.equal(
    (await rename(main.indexOf('x-card'), 'x-panel'))?.files?.[0]?.ranges
      .length,
    2
  );
});

test('an unobserved TypeScript file can supersede an imported JavaScript file', async (t) => {
  const {project, write} = await fixture(t, "import '../hidden.js';\n" + main, {
    'hidden.js': 'export const value = 2;',
  });
  const verify = () =>
    project.verifyProjectInputs(new AbortController().signal, async () => true);
  assert.equal(await verify(), true);
  write('hidden.ts', closed);
  assert.equal(await verify(), false);
});
