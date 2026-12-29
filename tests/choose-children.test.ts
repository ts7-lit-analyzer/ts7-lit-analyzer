import assert from 'node:assert/strict';
import {join} from 'node:path';
import {test} from 'vitest';
import {
  currentDirectory,
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const header =
  imports +
  `
import {choose,choose as select} from 'lit/directives/choose.js';
import * as cases from 'lit/directives/choose.js';
import {ref} from 'lit/directives/ref.js';
declare const page:'a'|'b', mixed:1|'1',shown:boolean, mystery:unknown;
declare function opaque():ReturnType<typeof ref>;
`;
const child = (expression: string) =>
  markup('😀<main>${' + expression + '}</main>');
const placement = 'no-invalid-directive-binding';
const unsupported = 'unsupported-lit-binding-value';
const unavailable = 'binding-type-unavailable';
for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' Lit choose follows the first matching case before the fallback',
    async (t) => {
      const invalid = [
        "choose(page, [['a', () => ref()]])",
        "select(page, [['a', () => html`A`]], () => ref())",
        "cases.choose(page, [['a', () => ref()], ['b', () => ref()]])",
        "choose(mixed, [[1, () => html`A`], ['1', () => ref()]])",
        'choose(shown, [[false, () => ref()]])',
        "choose(page, [['a', () => ref()]], () => opaque())",
        "choose(page, [['a', () => opaque()]], () => ref())",
        "choose(page, [['a', () => ref()]], () => mystery)",
        "choose(page, [['a', () => mystery]], () => ref())",
      ];
      const source = [
        header,
        ...invalid.map(child),
        child("choose(page, [['a', () => html`A`]])"),
        child("choose(page, [['a', () => html`A`], ['a', () => ref()]])"),
        child(
          "choose(page, [['a', () => html`A`],['b', () => html`B`]], () => ref())"
        ),
        "if(page==='a'){",
        child(
          "choose(page, [['a', () => html`A`],['a', () => ref()]], () => mystery)"
        ),
        child("choose(page, [['a', () => html`A`]], () => ref())"),
        '}',
        markup(
          '<!-- @ts-ignore --><main>${' +
            invalid[5] +
            '}</main><input .value=${42}>'
        ),
      ].join('\n');
      const {analyze} = await project(t, source, mode);
      for (const level of ['error', 'off'] as const) {
        const result = await analyze({rules: {[placement]: level}});
        assert.deepEqual(
          result.names,
          level === 'error' ? [...invalid, 'value'] : ['value']
        );
        assert.deepEqual(
          result.ids,
          level === 'error'
            ? [...invalid.map(() => placement), 'no-incompatible-type-binding']
            : ['no-incompatible-type-binding']
        );
        assert.deepEqual(
          result.issues.map(({code, range}) => [
            code,
            range && source.slice(range.start, range.end),
          ]),
          [
            [unsupported, invalid[5]],
            [unsupported, invalid[6]],
            [unavailable, invalid[7]],
            [unavailable, invalid[8]],
            [unsupported, invalid[5]],
          ]
        );
      }
    }
  );

  test(
    mode +
      ' selection evidence never comes from indirect tables or unproven helpers',
    async (t) => {
      const source = [
        header,
        "declare const alias:typeof choose, table:['a',()=>ReturnType<typeof ref>][], dynamic:string;",
        "declare const fake:typeof import('lit/directives/choose.js');",
        child("alias(page, [['a',()=>ref()]])"),
        child("fake.choose(page, [['a',()=>ref()]])"),
        child('choose(page, table)'),
        child("choose(dynamic, [['a',()=>ref()]])"),
        child('choose(page, [[page,()=>ref()]])'),
        child('choose(page, [...table])'),
        child("choose?.(page, [['a',()=>ref()]])"),
        '{',
        'function choose(value:unknown, pairs:unknown):unknown {return mystery;}',
        child("choose(page, [['a',()=>ref()]])"),
        '}',
      ].join('\n');
      const {analyze} = await project(t, source, mode);
      const result = await analyze();
      assert.deepEqual(result.ids, []);
      assert.deepEqual(result.codes, [
        ...Array(7).fill(unsupported),
        unavailable,
      ]);
    }
  );
  test(
    mode +
      ' edits change the selected callback without moving the reported range',
    async (t) => {
      const select = (key: string) =>
        "choose(page, [['a',()=>html`ok`],['" + key + "',()=>ref()]])";
      const prefix =
        header + child('opaque()') + markup('<input .value=${42}>');
      const {registry, analyze} = await project(
        t,
        prefix + child(select('a')),
        mode
      );
      for (const key of ['a', 'b', 'a']) {
        const text = prefix + child(select(key));
        await registry.update([{fileName, text}]);
        const updated = await analyze();
        const fresh = await (await project(t, text, mode)).analyze();
        assert.deepEqual(updated.diagnostics, fresh.diagnostics);
        assert.deepEqual(updated.issues, fresh.issues);
        assert.deepEqual(updated.codes, [unsupported]);
        assert.equal(
          updated.issues[0]?.range?.start,
          text.indexOf('opaque()', header.length)
        );
        assert.equal(
          updated.diagnostics[0].range.start,
          text.indexOf('.value=') + 1
        );
        const start = text.indexOf(select(key));
        assert.deepEqual(
          updated.diagnostics.slice(1).map(({range}) => range),
          key === 'b' ? [{start, end: start + select(key).length}] : []
        );
      }
    }
  );
}

test('a different selection signature cannot prove callback placement', async (t) => {
  const source =
    imports +
    "import {choose} from 'lit-html/directives/choose.js';import {ref} from 'lit/directives/ref.js';declare const page:'a'|'b';" +
    child("choose(page, [['a', () => ref()]])");
  for (const signature of [
    'fallback?:()=>V)=>V|undefined|{unexpected:true}',
    'fallback:()=>V)=>V|undefined',
  ]) {
    const {analyze} = await project(t, source, 'lazy', {
      'node_modules/lit-html/package.json':
        '{"name":"lit-html","type":"module","version":"3.3.3"}',
      'node_modules/lit-html/directives/choose.d.ts':
        'export declare const choose:<T,V,K extends T=T>(value:T,cases:Array<[K,()=>V]>,' +
        signature +
        ';',
    });
    const result = await analyze();
    assert.deepEqual(result.ids, []);
    assert.ok(result.codes.includes(unsupported));
  }
});

test('non-strict nullability preserves verified case and fallback placement', async (t) => {
  const source =
    header +
    child("choose(page, [['a', () => ref()]])") +
    child("choose(page, [['a', () => html`A`]], () => ref())");
  const {analyze} = await project(
    t,
    source,
    'lazy',
    {},
    {strictNullChecks: false}
  );
  const result = await analyze();
  assert.deepEqual(result.ids, [placement, placement]);
  assert.deepEqual(result.issues, []);
});

test('verified explicit instantiation uses the checked argument types', async (t) => {
  const expression =
    "choose<typeof page, ReturnType<typeof ref>>(page, [['a', () => ref()]])";
  const source =
    header +
    child(expression) +
    child("choose<number, ReturnType<typeof ref>>(page, [['a', () => ref()]])");
  const {analyze} = await project(t, source);
  const result = await analyze();
  assert.deepEqual(result.names, [expression]);
  assert.deepEqual(result.codes, [unsupported]);
});
for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' a changed dependency reselects an unchanged choose call',
    async (t) => {
      const source =
        imports +
        "import {choose} from 'lit/directives/choose.js';import {ref} from 'lit/directives/ref.js';import {page} from './state.js';" +
        child("choose(page, [['a', () => html`ok`]], () => ref())");
      const state = (type: string) => ({
        'state.ts': 'export declare const page:' + type + ';',
      });
      const {analyze, registry} = await project(t, source, mode, state("'a'"));
      assert.deepEqual((await analyze()).ids, []);
      for (const type of ["'a'|'b'", "'a'"]) {
        const files = state(type);
        await registry.update([
          {
            fileName: join(currentDirectory, 'src/state.ts'),
            text: files['state.ts'],
          },
        ]);
        const updated = await analyze();
        const fresh = await (await project(t, source, mode, files)).analyze();
        assert.deepEqual(updated.diagnostics, fresh.diagnostics);
        assert.deepEqual(updated.issues, []);
        assert.deepEqual(updated.ids, type === "'a'" ? [] : [placement]);
        assert.deepEqual(
          (await analyze({rules: {[placement]: 'off'}})).ids,
          []
        );
        assert.deepEqual((await analyze()).ids, updated.ids);
      }
    }
  );
}
