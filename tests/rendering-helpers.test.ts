import assert from 'node:assert/strict';
import {dirname, join} from 'node:path';
import {test} from 'vitest';
import {createTemplateAnalysisSession} from '../packages/analyzer-core/dist/index.js';
import {
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const header =
  imports +
  `
import {map} from 'lit/directives/map.js';
import {repeat} from 'lit/directives/repeat.js';
import {cache} from 'lit/directives/cache.js';
import {keyed} from 'lit/directives/keyed.js';
import {until} from 'lit/directives/until.js';
import {ref, createRef} from 'lit/directives/ref.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';
import type {DirectiveResult} from 'lit/directive.js';
declare const mystery: unknown;
declare const items: Iterable<number> | undefined;
declare const opaque: () => DirectiveResult;
declare const mixed: string | Promise<string>;
const view = html\`<span>OK</span>\`;
`;

const barrel = {
  'barrel.ts': `
export {map as each} from 'lit/directives/map.js';
export {repeat as rows} from 'lit/directives/repeat.js';
export {cache} from 'lit/directives/cache.js';
export {keyed} from 'lit/directives/keyed.js';
export {until as wait} from 'lit/directives/until.js';
`,
};

const child = (expression: string) =>
  markup('😀<div>${' + expression + '}</div>');

function span(source: string, expression: string) {
  const start = source.indexOf(expression);
  assert.ok(start >= 0);
  return {start, end: start + expression.length};
}

const placement = 'no-invalid-directive-binding';
const incompatible = 'no-incompatible-type-binding';
const unavailable = 'binding-type-unavailable';
const unsupported = 'unsupported-lit-binding-value';

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} proven helper calls preserve ordinary children and independent writes`, async (t) => {
    const source = [
      header,
      "import {each as rows, cache as store, keyed as replace, wait} from './barrel.js';",
      "import * as helpers from './barrel.js';",
      "import * as direct from 'lit/directives/map.js';",
      'declare const named: (n: number) => string;',
      'declare const generator: Generator<number, unknown>;',
      'declare const promised: PromiseLike<string>;',
      'interface Synchronous extends Array<string> {then: number;}',
      'declare const synchronous: Synchronous;',
      ...[
        'map([1, 2], n => html`<b>${n}</b>`)',
        'cache(view)',
        'keyed(1, view)',
        "until(Promise.resolve(view), 'Loading')",
        '[view, view]',
        'generator',
        'direct.map(items, named)',
        'rows(new Set([1]), n => n)',
        'helpers.each([1], () => nothing)',
        'helpers.cache(helpers.keyed(mystery, [view, view]))',
        'store(replace(ref(createRef()), map(items, n => n)))',
        'wait(promised, Promise.resolve(view))',
        'helpers.wait(Promise.resolve(1), noChange, mystery)',
        'map(undefined, () => mystery)',
        'map(undefined, () => ref(createRef()))',
        'map([1], () => cache(view))',
        'cache(unsafeHTML("ok"))',
        "until(Promise.resolve(view), 'ready', ref(createRef()))",
        'until(mixed, view, opaque())',
        'until(null, mystery)',
        'until(synchronous, ref(createRef()))',
        'until(Promise.resolve(view))',
        'until(Promise.resolve(view), Promise.resolve(view))',
        'until(Promise.resolve(1), Promise.resolve(2))',
      ].map(child),
      markup('<input .value=${42}>'),
    ].join('\n');

    const {analyze} = await project(t, source, mode, barrel);
    const result = await analyze();
    assert.deepEqual(result.issues, []);
    assert.deepEqual(result.ids, [incompatible]);
    assert.deepEqual(result.diagnostics[0].range, span(source, 'value'));

    const disabled = await analyze({rules: {[incompatible]: 'off'}});
    assert.deepEqual(disabled.diagnostics, []);
    assert.deepEqual(disabled.issues, []);
  });

  test(`${mode} helper calls keep unknown results, yields and opaque directives distinct`, async (t) => {
    const unknown = [
      'map(items, () => mystery)',
      'map([1], () => missing)',
      'map([1], overloaded)',
      'map([1], unknownResult)',
      'map([1], (n: string) => n)',
      'map([1], () => Promise.resolve(view))',
      'map([1], async () => ref(createRef()))',
      'map(mystery, () => view)',
      'stored',
      'generator',
      'cache(mystery)',
      'cache(Promise.resolve(view))',
      'keyed(1, mystery)',
      'until(Promise.resolve(mystery), view)',
      'until(Promise.resolve(mystery), view, ref(createRef()))',
      'until(Promise.resolve(view), Promise.resolve(mystery))',
      'until(mixed, mystery)',
      'until(optionalThen, mystery)',
      'until(Promise.resolve({hidden: true}), view)',
      'until(Promise.resolve(mystery), {hidden: true})',
      'until(Promise.resolve(view), cyclic)',
      'until({then: 1}, ref(createRef()))',
      'until(optionalMethod, view)',
    ];
    const opaque = [
      'map([1], () => opaque())',
      'cache(opaque())',
      'keyed(1, opaque())',
      'until(Promise.resolve(opaque()), view)',
      'until(Promise.resolve(view), opaque())',
      'cache(...args)',
      'keyed?.(1, view)',
    ];
    const source = [
      header,
      'declare function overloaded(n: number): unknown;',
      'declare function overloaded(n: 1): string;',
      'declare const unknownResult: (n: number) => unknown;',
      'declare const optionalThen: {then?: Promise<string>["then"]};',
      'declare const optionalMethod: {then: Promise<string>["then"] | undefined};',
      'interface Cycle {then(accept: (v: Cycle) => void): void;}',
      'declare const cyclic: Cycle;',
      'declare const generator: Generator<unknown>;',
      'declare const args: [string];',
      'const stored = map([1], () => view);',
      ...unknown.map(child),
      'function generic<T>(pending: Promise<T>) {',
      child('until(pending, view)'),
      '}',
      ...opaque.map(child),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(
      result.issues.map(({code, range}) => [
        code,
        range && source.slice(range.start, range.end),
      ]),
      [
        ...unknown.map((expression) => [unavailable, expression]),
        [unavailable, 'until(pending, view)'],
        ...opaque.map((expression) => [unsupported, expression]),
      ]
    );
  });

  test(`${mode} nested namespaces identify exported tags and directives but not borrowed objects`, async (t) => {
    const source = [
      "import * as d from './tags.js';",
      "import {live} from 'lit/directives/live.js';",
      "import {ref} from 'lit/directives/ref.js';",
      'declare const borrowed: typeof d;',
      'd.lit.html`<input .value=${d.l.live(42)}>`;',
      'd.lit.html`<input .value=${live?.(42)}>`;',
      'd.lit.html`<div title=${d.c.cache(1)}>${d.r.ref()}${ref?.()}</div>`;',
      'd.lit.svg`<circle/>`;',
      'd.lit.css`div { color: red; }`;',
      'borrowed.lit.html`<input .value=${42}>`;',
      'borrowed.lit.svg`<circle/>`;',
      'borrowed.lit.css`div { color: red; }`;',
      'd.lit.html`<div title=${borrowed.c.cache(1)}></div>`;',
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'tags.ts': `
        export * as lit from 'lit';
        export * as l from 'lit/directives/live.js';
        export * as c from 'lit/directives/cache.js';
        export * as r from 'lit/directives/ref.js';
      `,
    });
    const result = await analyze();
    assert.equal(result.documents.length, 5);
    assert.equal(result.documents[3].elements[0].namespace, 'svg');
    assert.equal(result.cssDocuments.length, 1);
    assert.deepEqual(result.ids, [
      incompatible,
      incompatible,
      placement,
      placement,
      placement,
    ]);
    assert.deepEqual(result.names, [
      'value',
      'value',
      'title',
      'd.r.ref()',
      'ref?.()',
    ]);
    assert.deepEqual(result.codes, [unsupported]);
    const muted = await analyze({rules: {[placement]: 'off'}});
    assert.deepEqual(muted.ids, [incompatible, incompatible]);
    assert.deepEqual(muted.issues, result.issues);
    const explicit = await analyze({
      htmlTemplateTags: ['borrowed.lit.html'],
      cssTemplateTags: ['borrowed.lit.css'],
    });
    assert.equal(explicit.documents.length, 6);
    assert.equal(explicit.cssDocuments.length, 2);
    assert.deepEqual(explicit.ids, [...result.ids, incompatible]);
  });

  test(`${mode} immutable namespace aliases and awaited imports preserve Lit exports`, async (t) => {
    const source = [
      "import * as tags from 'lit';",
      "import * as inputs from 'lit/directives/live.js';",
      "import * as refs from 'lit/directives/ref.js';",
      "import * as d from './tags.js';",
      'const first = (tags);',
      'const lit: typeof tags = first!;',
      'const directives = inputs;',
      'const r = refs;',
      "const dynamic = await import('lit');",
      'lit.html`<input .value=${directives.live(42)} />`;',
      'lit.svg`<rect .id=${42} />`;',
      'lit.css`div { invalid-color: red; }`;',
      '(tags).html`<input .value=${(inputs).live(42)} />`;',
      'tags!.svg`<rect .id=${42} />`;',
      '((d).lit satisfies typeof tags).html`<input .value=${42} />`;',
      'dynamic.html`<input .value=${42} />`;',
      "(await import('lit')).html`<input .value=${(await import('lit/directives/live.js')).live(42)} />`;",
      'lit.html`<div>${r.ref()}</div>`;',
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'tags.ts': "export * as lit from 'lit';",
    });
    const result = await analyze();
    assert.equal(result.documents.length, 8);
    assert.equal(result.cssDocuments.length, 1);
    assert.deepEqual(result.codes, []);
    assert.deepEqual(result.names, [
      'value',
      'id',
      'invalid-color',
      'value',
      'id',
      'value',
      'value',
      'value',
      'r.ref()',
    ]);
    assert.equal(result.ids.at(-1), placement);
  });

  test(`${mode} a borrowed namespace type cannot prove a Lit receiver`, async (t) => {
    const source = [
      "import * as tags from 'lit';",
      "import * as inputs from 'lit/directives/live.js';",
      'declare const borrowed: typeof tags;',
      'declare const other: typeof inputs;',
      'declare const promise: Promise<typeof tags>;',
      "import * as lookalike from './other.js';",
      'const annotated: typeof inputs = lookalike;',
      'const alias = (borrowed)!;',
      'const directives = other;',
      'let mutable = tags;',
      'const a: typeof tags = b;',
      'const b: typeof tags = a;',
      "const missing: typeof tags = await import('./missing.js');",
      'alias.html`<input .value=${42} />`;',
      'mutable.svg`<rect .id=${42} />`;',
      '(await promise).css`div { invalid-color: red; }`;',
      'a.html`<input .value=${42} />`;',
      'missing.html`<input .value=${42} />`;',
      'tags.html`<input .value=${directives.live(42)} />`;',
      'tags.html`<input .value=${annotated.live(42)} />`;',
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'other.ts':
        "export declare const live: typeof import('lit/directives/live.js').live;",
    });
    const result = await analyze();
    assert.equal(result.documents.length, 2);
    assert.equal(result.cssDocuments.length, 0);
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, [unsupported, unsupported]);
  });

  test(`${mode} copied tags and directives lack package evidence`, async (t) => {
    const source = [
      imports,
      "import {cache} from './node_modules/lit-html/directives/cache.js';",
      "import {html as copy} from './node_modules/lit-html/lit-html.js';",
      'copy`<input .value=${42}>`;',
      markup('<div title=${cache("hi")}></div>'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/directives/cache.d.ts':
        'export declare const cache: (value: string) => string;',
      'node_modules/lit-html/lit-html.d.ts':
        'export declare const html: (strings: TemplateStringsArray, ...values: unknown[]) => unknown;',
    });
    const result = await analyze();
    assert.equal(result.documents.length, 1);
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, []);
  });

  test(`${mode} cache placement survives aliases and muted checks without a fallback`, async (t) => {
    const source = [
      header,
      "import {cache as store} from './barrel.js';",
      "import {asyncReplace} from 'lit/directives/async-replace.js';",
      'declare const messages: AsyncIterable<string>;',
      'declare const args: [string];',
      "declare const borrowed: typeof import('lit/directives/cache.js');",
      markup('<div title=${store(view)}></div>'),
      markup('<input .value=${cache("ok")}>'),
      markup('<div ${cache(view)}></div>'),
      markup('<div id=${cache(...args)}></div>'),
      markup('<div title=${asyncReplace(messages)}></div>'),
      markup('<div title=${borrowed.cache(view)}></div>'),
      '{ function cache() { return "ok"; }',
      markup('<div title=${cache()}></div>'),
      '}',
    ].join('\n');
    const {analyze} = await project(t, source, mode, barrel);
    const result = await analyze();
    assert.deepEqual(result.ids, [placement, placement, placement, placement]);
    assert.deepEqual(result.names, ['title', 'value', 'cache(view)', 'id']);
    assert.deepEqual(result.codes, [unsupported, unsupported]);
    const muted = await analyze({rules: {[placement]: 'off'}});
    assert.deepEqual(muted.ids, []);
    assert.deepEqual(muted.issues, result.issues);
  });

  test(`${mode} repeat checks the renderer and ignores the key`, async (t) => {
    const misplaced = [
      'repeat([1], () => ref(createRef()))',
      'rows([1], n => n, () => ref(createRef()))',
      'lit.repeat([1], () => ref(createRef()), undefined)',
    ];
    const unknown = [
      'repeat([1], render)',
      'repeat([1], n => n, render)',
      'repeat([1], () => Promise.resolve(view))',
      'borrowed.repeat([1], () => ref(createRef()))',
    ];
    const source = [
      header,
      "import {rows} from './barrel.js';",
      "import * as lit from 'lit/directives/repeat.js';",
      'declare const borrowed: typeof lit;',
      'declare const optional: undefined | (() => string);',
      'const render = () => mystery;',
      child('repeat([1], n => n, optional)'),
      child('repeat([1], n => n)'),
      child('repeat([1], () => ref(createRef()), n => n)'),
      child('repeat([1], () => view, undefined)'),
      child('repeat([1], n => html`<input .value=${n}>`)'),
      ...misplaced.map(child),
      ...unknown.map(child),
      '{ function repeat(items: number[], cb: () => unknown) { return "ok"; }',
      child('repeat([1], () => ref(createRef()))'),
      '}',
    ].join('\n');
    const {analyze} = await project(t, source, mode, barrel);
    const result = await analyze();
    assert.deepEqual(result.ids, [
      incompatible,
      placement,
      placement,
      placement,
    ]);
    assert.deepEqual(result.names, ['value', ...misplaced]);
    assert.deepEqual(
      result.issues.map(({code, range}) => [code, range]),
      unknown.map((expression) => [unavailable, span(source, expression)])
    );
    const muted = await analyze({rules: {[placement]: 'off'}});
    assert.deepEqual(muted.ids, [incompatible]);
    assert.deepEqual(muted.issues, result.issues);
  });

  test(`${mode} optional repeat callbacks preserve independent placement and coverage`, async (t) => {
    const misplaced = [
      'repeat([1], () => ref(), maybe)',
      'repeat([1], () => ref(), uncertain)',
      'repeat([1], () => ref(), optionalUnion)',
    ];
    const gaps = [
      'repeat([1], () => mystery, maybe)',
      'repeat([1], () => mystery, uncertain)',
    ];
    const mixed = 'repeat([1], () => opaque(), uncertain)';
    const mixedUnion = 'repeat([1], n => n, complex)';
    const source = [
      header,
      'declare const ready: boolean;',
      "const maybe = ready ? () => 'ok' : undefined;",
      'const uncertain = ready ? () => mystery : undefined;',
      'type Render = (() => string) | (() => number);',
      'declare const optionalUnion: Render | undefined, definiteUnion: Render;',
      'declare const complex: (() => unknown) | (() => DirectiveResult) | undefined;',
      ...misplaced.map(child),
      ...gaps.map(child),
      child(mixed),
      child(mixedUnion),
      child('repeat([1], () => ref(), definiteUnion)'),
      child('repeat([1], n => n, maybe)'),
      child('repeat([1], () => ref(), () => view)'),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [placement, placement, placement]);
    assert.deepEqual(
      result.diagnostics.map(({range}) => range),
      misplaced.map((expr) => span(source, expr))
    );
    assert.deepEqual(
      result.issues.map(({code, range}) => [code, range]),
      [
        ...[misplaced[1], ...gaps].map((expr) => [
          unavailable,
          span(source, expr),
        ]),
        [unavailable, span(source, mixed)],
        [unsupported, span(source, mixed)],
        [unavailable, span(source, mixedUnion)],
        [unsupported, span(source, mixedUnion)],
      ]
    );
    const muted = await analyze({rules: {[placement]: 'off'}});
    assert.deepEqual(muted.ids, []);
    assert.deepEqual(muted.issues, result.issues);
  });

  test(`${mode} generic or overloaded repeat callbacks remain uncertain`, async (t) => {
    const calls = [
      'generic',
      'overloaded',
      'optionalGeneric',
      'optionalOverload',
    ].map((name) => `repeat([1], () => ref(), ${name})`);
    const source = [
      header,
      'declare const generic: <T>(value: T) => string;',
      'declare const overloaded: {(): string; (): number};',
      'declare const optionalGeneric: typeof generic | undefined;',
      'declare const optionalOverload: typeof overloaded | undefined;',
      ...calls.map(child),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [placement, placement]);
    assert.deepEqual(result.names, calls.slice(2));
    assert.deepEqual(
      result.issues.map(({code, range}) => [code, range]),
      calls.map((expr) => [unavailable, span(source, expr)])
    );
  });

  test(`${mode} changing whether a repeat key is rendered agrees with fresh analysis`, async (t) => {
    const source = [
      header,
      "import {render} from './item.js';",
      child('repeat([1], () => ref(), render)'),
    ].join('\n');
    const file = 'item.ts';
    const optional =
      "declare const ready: boolean; export const render = ready ? () => 'ok' : undefined;";
    const definite = "export const render = () => 'ok';";
    const create = (text: string) => project(t, source, mode, {[file]: text});
    const {registry} = await create(optional);
    const session = createTemplateAnalysisSession(registry);
    for (const text of [optional, definite, optional]) {
      await registry.update([{fileName: join(dirname(fileName), file), text}]);
      const current = await session.analyzeFile(fileName);
      const fresh = await (await create(text)).analyze();
      assert.deepEqual(current.diagnostics, fresh.diagnostics);
      assert.deepEqual(current.issues, []);
      assert.deepEqual(fresh.issues, []);
      assert.deepEqual(fresh.ids, text === optional ? [placement] : []);
    }
  });

  for (const strictNullChecks of [true, false]) {
    test(`${mode} repeat preserves uncertain fallbacks with strictNullChecks=${strictNullChecks}`, async (t) => {
      const fallback = 'repeat([1], () => mystery, maybe)';
      const explicit = 'repeat([1], () => mystery, undefined)';
      const possible = 'repeat([1], () => ref(), maybe)';
      const source = [
        header,
        'declare const flag: boolean;',
        'const maybe = flag ? () => view : undefined;',
        'const render = () => view;',
        child(fallback),
        child(explicit),
        child(possible),
        child('repeat([1], () => mystery, render)'),
        child('repeat([1], () => mystery, () => view)'),
        child('repeat([1], () => view, undefined)'),
      ].join('\n');
      const {analyze} = await project(t, source, mode, {}, {strictNullChecks});
      const result = await analyze();
      assert.deepEqual(result.ids, strictNullChecks ? [placement] : []);
      assert.deepEqual(
        result.issues.map(({code, range}) => [code, range]),
        (strictNullChecks
          ? [fallback, explicit]
          : [fallback, explicit, possible]
        ).map((expression) => [unavailable, span(source, expression)])
      );
    });
  }

  test(`${mode} nested repeat uses only the inferred renderer expression`, async (t) => {
    const misplaced = [
      'repeat([1], () => repeat([1], () => ref()))',
      'map([1], () => repeat([1], n => n, () => ref()))',
    ];
    const gaps = [
      'repeat([1], () => repeat([1], () => mystery))',
      'repeat([1], (): unknown => repeat([1], () => view))',
      'repeat([1], () => other())',
    ];
    const source = [
      header,
      'declare function other(): unknown;',
      child('repeat([1], () => repeat([1], n => n))'),
      child('repeat([1], () => (repeat([1], () => view)))'),
      ...misplaced.map(child),
      ...gaps.map(child),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [placement, placement]);
    assert.deepEqual(result.names, misplaced);
    assert.deepEqual(
      result.issues.map(({code, range}) => [code, range]),
      gaps.map((expression) => [unavailable, span(source, expression)])
    );
  });

  test(`${mode} editing a shared result invalidates all four children and restores coverage`, async (t) => {
    const calls = [
      'map(items, () => content)',
      'cache(content)',
      'keyed(1, content)',
      "until(Promise.resolve(content), 'Loading')",
    ];
    const known = [
      header,
      'declare const content: string;',
      ...calls.map(child),
    ].join('\n');
    const changed = known.replace('content: string', 'content: unknown');
    const {analyze, registry} = await project(t, known, mode);
    const clean = await analyze();
    assert.deepEqual(clean.issues, []);

    await registry.update([{fileName, text: changed}]);
    const current = await analyze();
    assert.deepEqual(current.ids, []);
    assert.deepEqual(
      current.issues.map(({code, range}) => [code, range]),
      calls.map((call) => [unavailable, span(changed, call)])
    );

    await registry.update([{fileName, text: known}]);
    const restored = await analyze();
    assert.deepEqual(restored.issues, []);
    assert.deepEqual(restored.ids, []);
    assert.deepEqual(clean.issues, []);
  });

  test(`${mode} borrowed exports and same-name locals retain ordinary results`, async (t) => {
    const source = [
      header,
      "declare const fake: typeof import('./barrel.js');",
      "declare const borrowed: typeof import('lit/directives/ref.js');",
      'declare const store: typeof cache;',
      'declare const copy: typeof map;',
      child('fake.each([1], () => view)'),
      child('cache(fake.each([1], () => view))'),
      child('copy([1], () => view)'),
      child('fake.cache(view)'),
      child('fake.keyed(1, view)'),
      child('fake.wait(view)'),
      child('store(view)'),
      child('cache(borrowed.ref(createRef()))'),
      child('map([1], () => borrowed.ref(createRef()))'),
      '{',
      'function map(...args: unknown[]): unknown { return mystery; }',
      'function keyed(...args: unknown[]): unknown { return mystery; }',
      'function cache(...args: unknown[]): number { return 1; }',
      'function until(...args: unknown[]): string { return "ready"; }',
      child('map([1], () => view)'),
      child('keyed(1, view)'),
      child('cache(mystery)'),
      child('until(mystery)'),
      '}',
    ].join('\n');

    const {analyze} = await project(t, source, mode, barrel);
    const result = await analyze();
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, [
      unavailable,
      unavailable,
      unavailable,
      unsupported,
      unsupported,
      unsupported,
      unsupported,
      unsupported,
      unsupported,
      unavailable,
      unavailable,
    ]);
  });

  test(`${mode} a copied declaration outside an installed package supplies no evidence`, async (t) => {
    const source =
      imports +
      "import {map} from './node_modules/lit-html/directives/map.js';\n" +
      child('map([1], n => n)');
    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/directives/map.d.ts': `
        export declare function map<T>(items: Iterable<T> | undefined,
          f: (value: T, index: number) => unknown): Generator<unknown, void, unknown>;`,
    });

    const result = await analyze();
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, [unavailable]);
  });

  test(`${mode} repeat checks the selected renderer declaration after edits`, async (t) => {
    const calls = [
      'repeat([1], () => ref())',
      "repeat([1], () => 'ok')",
      'repeat([1], n => n, () => ref())',
      'repeat([1], () => ref(), undefined)',
    ];
    const source = [
      imports,
      "import {repeat} from 'lit-html/directives/repeat.js';",
      "import {ref} from 'lit/directives/ref.js';",
      ...calls.map(child),
      markup('<input .value=${42}>'),
    ].join('\n');
    const renderer = '(item: T, index: number) => unknown';
    const name = 'node_modules/lit-html/directives/repeat.d.ts';
    // Put the optional overload last so each supported shape can be selected.
    const declaration = (
      type: string,
      otherOverloads = `
        <T>(items: Iterable<T>, template: ItemTemplate<T>): unknown;
        <T>(items: Iterable<T>, key: KeyFn<T> | ItemTemplate<T>, template: ItemTemplate<T>): unknown;`
    ) => `
      export type ItemTemplate<T> = ${type};
      export type KeyFn<T> = (item: T, index: number) => unknown;
      export interface RepeatDirectiveFn {
        ${otherOverloads}
        <T>(items: Iterable<T>, key: KeyFn<T> | ItemTemplate<T>, template?: ItemTemplate<T>): unknown;
      }
      export declare const repeat: RepeatDirectiveFn;
    `;
    const create = (type: string) =>
      project(t, source, mode, {
        'node_modules/lit-html/package.json': JSON.stringify({
          name: 'lit-html',
          type: 'module',
          version: '3.3.3',
        }),
        [name]: declaration(type),
      });
    const {registry} = await create(renderer);
    const session = createTemplateAnalysisSession(registry);
    const original = await session.analyzeFile(fileName);
    assert.deepEqual(
      original.diagnostics.map(({source}) => source),
      [placement, placement, placement, incompatible]
    );
    assert.deepEqual(original.issues, []);
    const edit = async (text: string) => {
      await registry.update([{fileName: join(dirname(fileName), name), text}]);
      return session.analyzeFile(fileName);
    };
    const erased = '(item: T, index: number) => void';
    const fresh = await (await create(erased)).analyze();
    assert.deepEqual(fresh.ids, [incompatible]);
    assert.deepEqual(fresh.names, ['value']);
    assert.deepEqual(
      fresh.issues.map(({code, range}) => [code, range]),
      calls.map((expression) => [unavailable, span(source, expression)])
    );

    for (const type of [
      erased,
      '(item: T, index: number) => any',
      '(item: T, index: number) => Unresolved',
      '(this: object, item: T, index: number) => unknown',
      '(item: T, ...index: number[]) => unknown',
      '(item: number, index: number) => unknown',
      '(item: T, index: string) => unknown',
      '(item: T, index?: number) => unknown',
      '<V>(item: V, index: number) => unknown',
      `(${renderer}) | (${erased})`,
      `(${renderer}) & (${erased})`,
    ]) {
      const changed = await edit(declaration(type));
      assert.deepEqual(changed.diagnostics, fresh.diagnostics, type);
      assert.deepEqual(changed.issues, fresh.issues, type);
    }

    const optionalOnly = declaration(renderer, '');
    for (const reference of [
      '| ItemTemplate<T>',
      'template?: ItemTemplate<T>',
    ]) {
      const changed = await edit(
        optionalOnly.replace(reference, reference.replace('<T>', '<number>'))
      );
      assert.deepEqual(changed.diagnostics, fresh.diagnostics, reference);
      assert.deepEqual(changed.issues, fresh.issues, reference);
    }

    const restored = await edit(declaration(renderer));
    assert.deepEqual(restored.diagnostics, original.diagnostics);
    assert.deepEqual(restored.issues, original.issues);
  });

  test(`${mode} altered helper signatures retain ordinary results`, async (t) => {
    const source = [
      imports,
      "import {map} from 'lit-html/directives/map.js';",
      "import {cache} from 'lit-html/directives/cache.js';",
      "import {keyed} from 'lit-html/directives/keyed.js';",
      "import {repeat} from 'lit-html/directives/repeat.js';",
      "import {ref} from 'lit/directives/ref.js';",
      child('repeat([1], () => ref())'),
      child('repeat([1], () => 1)'),
      child('map([1], n => n)'),
      child('cache("ok")'),
      child('keyed(1, "ok")'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/package.json': JSON.stringify({
        name: 'lit-html',
        type: 'module',
        version: '3.3.3',
      }),
      'node_modules/lit-html/directives/repeat.d.ts':
        'export declare const repeat: (items: number[], key: () => unknown) => unknown;',
      'node_modules/lit-html/directives/map.d.ts': `
        export declare function map<T>(items: Iterable<T> | undefined,
          f: (value: T, index: number) => unknown): unknown;`,
      'node_modules/lit-html/directives/cache.d.ts': `
        export declare const cache: (value: unknown) => {hidden: true};`,
      'node_modules/lit-html/directives/keyed.d.ts': `
        interface DirectiveResult<T> { hidden: T }
        export declare const keyed: <V>(key: unknown, value: V) => DirectiveResult<V>;`,
    });

    const result = await analyze();
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, [
      unavailable,
      unavailable,
      unavailable,
      unavailable,
      unavailable,
    ]);
  });

  test(`${mode} only a possibly callable then keeps the next placeholder reachable`, async (t) => {
    const possible = 'until(possible, ref(createRef()))';
    const source = [
      header,
      'interface Union extends Array<string> {then: string | number;}',
      'interface Optional extends Array<string> {then?: number;}',
      'interface Possible extends Array<string> {then?: Promise<number>["then"];}',
      'declare const union: Union, optional: Optional, possible: Possible;',
      child('until(union, ref(createRef()))'),
      child('until(optional, ref(createRef()))'),
      child(possible),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.names, [possible]);
    assert.deepEqual(result.ids, [placement]);
    assert.deepEqual(result.codes, [unavailable]);
    assert.deepEqual(result.issues[0].range, span(source, possible));
  });

  test(`${mode} void erases the result of a helper input without proving a synchronous fallback`, async (t) => {
    const calls = [
      'map([1], run)',
      'cache(run())',
      'keyed(1, run())',
      'until(Promise.resolve(run()))',
      'until(run(), ref(createRef()))',
    ];
    const source = [
      header,
      "import {when} from 'lit/directives/when.js';",
      'const run: () => void = () => Promise.resolve(view);',
      'declare const ready: boolean;',
      child('run()'),
      child('when(ready, () => run())'),
      child('map(undefined, run)'),
      child('map([1], () => undefined)'),
      child('cache(undefined)'),
      child('keyed(1, undefined)'),
      child('until(undefined, ref(createRef()))'),
      ...calls.map(child),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.names, [calls.at(-1)]);
    assert.deepEqual(result.ids, [placement]);
    assert.deepEqual(
      result.issues.map(({code, range}) => [code, range]),
      calls.map((call) => [unavailable, span(source, call)])
    );
  });

  test(`${mode} a directive wrapper with a different constructor cannot prove built-in behavior`, async (t) => {
    const source = [
      imports,
      "import {cache} from 'lit-html/directives/cache.js';",
      "import {keyed} from 'lit-html/directives/keyed.js';",
      "import {until} from 'lit-html/directives/until.js';",
      child('cache("ok")'),
      child('keyed(1, "ok")'),
      child('until("ok")'),
    ].join('\n');
    const other = `
      import {DirectiveResult} from '../directive.js';
      declare class OtherDirective {render(): unknown;}`;
    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/package.json': JSON.stringify({
        name: 'lit-html',
        type: 'module',
        version: '3.3.3',
      }),
      'node_modules/lit-html/directive.d.ts':
        'export interface DirectiveResult<C> {}',
      'node_modules/lit-html/directives/cache.d.ts':
        other +
        `
        export declare const cache: (value: unknown) => DirectiveResult<typeof OtherDirective>;`,
      'node_modules/lit-html/directives/keyed.d.ts':
        other +
        `
        declare class Keyed<V> {render(): V;}
        export {OtherDirective as Keyed};
        export declare const keyed: <V>(key: unknown, value: V) => DirectiveResult<typeof Keyed<V>>;`,
      'node_modules/lit-html/directives/until.d.ts':
        other +
        `
        export declare const until: <T extends unknown[]>(...args: T) => DirectiveResult<typeof OtherDirective>;`,
    });

    const result = await analyze();
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, [unsupported, unsupported, unsupported]);
  });

  test(`${mode} nested calls preserve placement and coverage without call diagnostics`, async (t) => {
    const misplaced = [
      'map(items, () => ref(createRef()))',
      'cache(keyed(1, ref(createRef())))',
      'until(mixed, ref(createRef()))',
      'until(Promise.resolve(mystery), ref(createRef()))',
      'until(mystery, ref(createRef()))',
      'until(mixedUnknown, ref(createRef()))',
      'until(optionalThen, ref(createRef()))',
    ];
    const invalidCalls = [
      'cache(unsafeHTML(42, 1))',
      'map([1], () => unsafeHTML(42))',
      'keyed(1, cache(unsafeHTML(42)))',
      'until(Promise.resolve({hidden: true}), unsafeHTML(42))',
    ];
    const source = [
      header,
      "import {live} from 'lit/directives/live.js';",
      'declare const mixedUnknown: string | Promise<unknown>;',
      'declare const optionalThen: {then?: Promise<string>["then"]};',
      ...misplaced.map(child),
      ...invalidCalls.map(child),
      markup('<input .value=${live(42)}>'),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    for (const disabled of [undefined, placement, incompatible]) {
      const result = await analyze({
        rules: disabled ? {[disabled]: 'off'} : {},
      });

      assert.deepEqual(
        result.diagnostics.map(({source, severity, range}) => [
          source,
          severity,
          range,
        ]),
        [
          ...misplaced.map((expression) => [
            placement,
            'error',
            span(source, expression),
          ]),
          [incompatible, 'error', span(source, 'value')],
        ].filter(([rule]) => rule !== disabled)
      );
      assert.deepEqual(
        result.issues.map(({code, range}) => [code, range]),
        [...misplaced.slice(3), invalidCalls[3]].map((expression) => [
          unavailable,
          span(source, expression),
        ])
      );
    }
  });
}
