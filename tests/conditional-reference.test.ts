import assert from 'node:assert/strict';
import {test, vi} from 'vitest';
import {Checker} from 'typescript/async';
import {join} from 'node:path';
import {
  currentDirectory,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const path = 'node_modules/lit-html/';
const sentinels = `
  declare const nothing: unique symbol;
  export {nothing};
  export declare const noChange: unique symbol;
  export declare namespace other {
    const nothing: unique symbol;
    const noChange: unique symbol;
  }
`;
const declarations = {
  [path + 'package.json']:
    '{"name":"lit-html","type":"module","version":"3.3.3"}',
  [path + 'directive.d.ts']: 'export interface DirectiveResult<C> {}',
  [path + 'directives/ref.d.ts']: `
    import {DirectiveResult} from '../directive.js';
    declare class RefDirective {}
    export type {RefDirective};
    export declare const ref: () => DirectiveResult<typeof RefDirective>;
  `,
};
const header = `
  import {html} from 'lit';
  import {ref} from 'lit-html/directives/ref.js';
  declare const flag: boolean;
`;
const element = (expression: string) =>
  markup('😀<div ${' + expression + '}></div>');
const unsupported = 'unsupported-lit-binding-value';
const indexedReference = [
  header,
  "import {nothing} from 'lit-html/index.js';",
  element('flag ? ref() : nothing'),
].join('\n');

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} conditional ref requires the original sentinel value`, async (t) => {
    const valid = [
      'flag ? ref() : (empty)',
      'flag ? ns.noChange : ref()',
      "flag ? ref() : ns['nothing']",
      "flag ? actual['noChange'] : ref()",
      'flag ? ref() : kept',
      'flag ? ref() : actual.nothing',
      'guard([], () => flag ? ref() : empty)',
      'ifDefined(flag ? ref() : empty)',
    ];
    const opaque = [
      'flag ? ref() : other.nothing',
      'flag ? other.noChange : ref()',
      'flag ? ref() : borrowed.nothing',
      "flag ? borrowed['nothing'] : ref()",
      'flag ? ref() : fromBorrowed',
      'flag ? ref() : widened',
      'flag ? another : ref()',
      'flag ? ref() : hidden',
      'flag ? ref() : (value as typeof empty)',
      'guard([], () => flag ? other.nothing : ref())',
      'ifDefined(flag ? ref() : other.noChange)',
    ];
    const source = [
      header,
      "import {nothing as empty, other} from 'lit-html/lit-html.js';",
      "import * as ns from 'lit-html/lit-html.js';",
      "import {guard} from 'lit-html/directives/guard.js';",
      "import {ifDefined} from 'lit-html/directives/if-defined.js';",
      'const kept: typeof empty = empty, actual = ns, widened = empty;',
      'declare const borrowed: typeof ns, another: typeof empty, hidden: typeof other.nothing, value: unknown;',
      'const fromBorrowed: typeof empty = borrowed.nothing;',
      ...[...valid, ...opaque].map(element),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      ...declarations,
      [path + 'lit-html.d.ts']: sentinels,
      [path + 'directives/if-defined.d.ts']:
        'export declare const ifDefined: <T>(value:T) => T;',
      [path + 'directives/guard.d.ts']: `
        import {DirectiveResult} from '../directive.js';
        import {noChange} from '../lit-html.js';
        declare class GuardDirective<T> {
          render(_value: unknown, f: () => T): T;
          update(_part: unknown, args: [unknown, () => T]): T | typeof noChange;
        }
        interface Guard { <T>(deps: unknown[], f: () => T): DirectiveResult<typeof GuardDirective<T>>; }
        export declare const guard: Guard;
        export type {GuardDirective};
      `,
    });
    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(
      result.issues.map(({code, range}) => [
        code,
        range && source.slice(range.start, range.end),
      ]),
      opaque.map((expression) => [unsupported, expression])
    );
  });

  test(`${mode} conditional ref requires a runtime import for each alternative`, async (t) => {
    const opaque = [
      'named',
      'clause',
      'types.nothing',
      'bad',
      'forwarded',
      'erasedDefault',
      'viaStar',
      'alias',
      'copy.nothing',
      'borrowedNamespace.nothing',
    ].map((name) => 'flag ? ref() : ' + name);
    const missing = 'flag ? ref() : noValues.nothing';
    const source = [
      header,
      "import {nothing, type nothing as named} from 'lit-html/lit-html.js';",
      "import type {nothing as clause} from 'lit-html/lit-html.js';",
      "import type * as types from 'lit-html/lit-html.js';",
      "import defaultValue, {good, bad, actual} from './facade.js';",
      "import type {actual as borrowedNamespace} from './facade.js';",
      "import erasedDefault, {forwarded} from './forward.js';",
      "import {nothing as viaStar} from './types.js';",
      "import * as noValues from './types.js';",
      'const alias: typeof nothing = bad, copy = types;',
      element('flag ? ref() : defaultValue'),
      element('flag ? ref() : good'),
      element('flag ? actual.nothing : ref()'),
      ...opaque.map(element),
      element(missing),
      element('flag ? good : ref()'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      ...declarations,
      [path + 'lit-html.d.ts']: sentinels,
      'facade.ts': `
        import * as ns from 'lit-html/lit-html.js';
        export const actual = ns;
        export {nothing as default, nothing as good, type nothing as bad} from 'lit-html/lit-html.js';
      `,
      'forward.ts':
        "export {bad as forwarded, type good as default} from './facade.js';",
      'types.ts': "export type * from 'lit-html/lit-html.js';",
    });
    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(
      result.issues.map(({code, range}) => [
        code,
        range && source.slice(range.start, range.end),
      ]),
      [
        ...opaque.map((expression) => [unsupported, expression]),
        ['binding-type-unavailable', missing],
      ]
    );
  });

  test(`${mode} conditional ref rechecks a sibling export after declaration changes`, async (t) => {
    const entry = path + 'index.d.ts';
    const forward = "export {nothing} from './lit-html.js';";
    const open = (text: string) =>
      project(t, indexedReference, mode, {
        ...declarations,
        [path + 'lit-html.d.ts']: sentinels,
        [entry]: text,
      });
    const {analyze, registry} = await open(forward);
    assert.deepEqual((await analyze()).codes, []);
    for (const text of [
      'export declare const nothing:unique symbol;',
      forward,
    ]) {
      await registry.update([
        {fileName: join(currentDirectory, 'src', entry), text},
      ]);
      const updated = await analyze();
      const fresh = await (await open(text)).analyze();
      assert.deepEqual(updated.codes, text === forward ? [] : [unsupported]);
      assert.deepEqual(updated.issues, fresh.issues);
      assert.deepEqual(updated.diagnostics, []);
    }
  });

  test(`${mode} conditional ref accepts a genuine index export`, async (t) => {
    for (const facade of [
      {},
      {[path + 'lit-html.d.ts']: "export {nothing} from './index.js';"},
      {[path + 'lit-html.d.ts']: "export * from './index.js';"},
    ]) {
      const {analyze} = await project(t, indexedReference, mode, {
        ...declarations,
        [path + 'index.d.ts']: sentinels,
        ...facade,
      });
      const result = await analyze();
      assert.deepEqual(result.diagnostics, []);
      assert.deepEqual(result.issues, []);
    }
  });
}

test('conditional ref checks repeated bindings once and still checks each receiver', async (t) => {
  const member = vi.spyOn(Checker.prototype, 'getPropertyOfType');
  t.onTestFinished(() => {
    member.mockRestore();
  });
  const valid = 'flag ? ref() : ns.nothing';
  const shadow = 'flag ? ref() : borrowed.nothing';
  const source = [
    header,
    "import * as ns from 'lit-html/lit-html.js';",
    'declare const borrowed: typeof ns;',
    ...Array<string>(16).fill(valid).map(element),
    element(shadow),
    element(valid),
  ].join('\n');
  const {analyze} = await project(t, source, 'lazy', {
    ...declarations,
    [path + 'lit-html.d.ts']: sentinels,
  });
  const result = await analyze();
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.codes, [unsupported]);
  assert.equal(result.issues[0]?.range?.start, source.indexOf(shadow));
  assert.equal(
    member.mock.calls.filter(([, key]) => key === 'nothing').length,
    1
  );
});

test('only an export of the sentinel value can establish its identity', async (t) => {
  for (const extra of [
    '',
    'export type {nothing};',
    'export {type nothing};',
  ]) {
    const {analyze} = await project(t, indexedReference, 'lazy', {
      ...declarations,
      [path + 'lit-html.d.ts']:
        'declare const nothing: unique symbol; export {nothing as unrelated};' +
        extra,
      [path + 'index.d.ts']:
        "export {unrelated as nothing} from './lit-html.js';",
    });
    const result = await analyze();
    assert.deepEqual(result.codes, [unsupported]);
    assert.deepEqual(result.diagnostics, []);
  }
});

test('a type-only star export does not forward the sentinel value', async (t) => {
  const {analyze} = await project(t, indexedReference, 'lazy', {
    ...declarations,
    [path + 'lit-html.d.ts']: "export type * from './index.js';",
    [path + 'index.d.ts']: sentinels,
  });
  const result = await analyze();
  assert.deepEqual(result.codes, [unsupported]);
  assert.deepEqual(result.diagnostics, []);
});
