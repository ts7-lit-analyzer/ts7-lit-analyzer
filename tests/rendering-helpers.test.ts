import assert from 'node:assert/strict';
import {test} from 'vitest';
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
      markup('<input .value=${cache("ok")}>'),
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
        ...[...opaque, 'value'].map((expression) => [unsupported, expression]),
      ]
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

  test(`${mode} altered helper signatures retain ordinary results`, async (t) => {
    const source = [
      imports,
      "import {map} from 'lit-html/directives/map.js';",
      "import {cache} from 'lit-html/directives/cache.js';",
      "import {keyed} from 'lit-html/directives/keyed.js';",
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
    assert.deepEqual(result.codes, [unavailable, unavailable, unavailable]);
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

  test(`${mode} nested outcomes keep placement, payloads and coverage independent`, async (t) => {
    const misplaced = [
      'map(items, () => ref(createRef()))',
      'cache(keyed(1, ref(createRef())))',
      'cache(unsafeHTML(42, 1))',
      'until(mixed, ref(createRef()))',
      'until(Promise.resolve(mystery), ref(createRef()))',
      'until(mystery, ref(createRef()))',
      'until(mixedUnknown, ref(createRef()))',
      'until(optionalThen, ref(createRef()))',
    ];
    const badText = [
      'map([1], () => unsafeHTML(42))',
      'keyed(1, cache(unsafeHTML(42)))',
      'until(Promise.resolve({hidden: true}), unsafeHTML(42))',
    ];
    const source = [
      header,
      'declare const mixedUnknown: string | Promise<unknown>;',
      'declare const optionalThen: {then?: Promise<string>["then"]};',
      ...misplaced.map(child),
      ...badText.map(child),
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
          ...badText.map((expression) => [
            incompatible,
            'error',
            span(source, expression),
          ]),
        ].filter(([rule]) => rule !== disabled)
      );
      assert.deepEqual(
        result.issues.map(({code, range}) => [code, range]),
        [...misplaced.slice(4), badText[2]].map((expression) => [
          unavailable,
          span(source, expression),
        ])
      );
    }
  });
}
