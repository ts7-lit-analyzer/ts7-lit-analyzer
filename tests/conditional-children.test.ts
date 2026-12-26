import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const header =
  imports +
  `
import {when, when as show} from 'lit/directives/when.js';
import * as conditions from 'lit/directives/when.js';
import {ref, createRef} from 'lit/directives/ref.js';
declare const ready: boolean;
declare const selected: {name: string} | undefined;
declare const mystery: unknown;
`;

const child = (expression: string) =>
  markup('😀<div>${' + expression + '}</div>');

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} inline and extracted conditional children retain checked outcomes`, async (t) => {
    const calls = [
      'when(ready, () => html`<b>OK</b>`)',
      'when(ready, () => html`<b>OK</b>`, () => html`<i>no</i>`)',
      "when(ready, () => 'yes', () => 'no')",
      'when(selected, (item) => html`<p>${item.name}</p>`)',
      'when(selected, () => html`<b>${selected?.name}</b>`)',
      'show(ready, () => 42)',
      'conditions.when(ready, () => true)',
      "display(ready, () => 'yes')",
      'when(ready, () => nothing)',
      'when(ready, () => noChange)',
      "when<boolean, string, undefined>(ready, () => 'yes')",
      "maybe(ready, () => 'yes')",
      "choose(ready, () => 'yes', () => 'no')",
    ];

    const source = [
      header,
      "import {display} from './barrel.js';",
      'declare function maybe<T>(flag: boolean, yes: () => T): T | undefined;',
      'declare function choose<T, F = undefined>(flag: boolean, yes: () => T, no?: () => F): T | F;',
      ...calls.flatMap((call, index) => [
        `const value${index} = ${call};`,
        child(call),
        child(`value${index}`),
      ]),
    ].join('\n');

    const {analyze} = await project(t, source, mode, {
      'barrel.ts': "export {when as display} from 'lit/directives/when.js';",
    });

    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.issues, []);
  });

  test(`${mode} unproven conditional children retain original ranges`, async (t) => {
    const uncertain = [
      'when(ready, () => mystery)',
      "when(ready, () => 'yes', () => mystery)",
      "when(ready, () => 'yes', undefined)",
      "when<boolean, string, unknown>(ready, () => 'yes')",
      'when(ready, () => ready ? 1 : {hidden: true})',
      'when(ready, () => missing)',
      'when(ready, (): unknown => 42)',
      'when(ready, (wrong: string) => 42)',
      'when(ready, overloaded)',
      'when(ready, <T>() => 1)',
      "sameSignature(ready, () => 'yes')",
      "fake.when(ready, () => 'yes')",
      "choose(ready, () => 'yes')",
      "extra(ready, () => 'yes')",
      "other(ready, () => 'yes')",
    ];

    const local = "when(ready, () => 'local')";
    const source = [
      header,
      'declare const sameSignature: typeof when;',
      "declare const fake: typeof import('lit/directives/when.js');",
      'declare const dynamic: any;',
      child('when(ready, () => dynamic)'),
      'declare function overloaded(): unknown;',
      'declare function overloaded(): string;',
      'declare function choose<T, F = undefined>(flag: boolean, yes: () => T, no?: () => F): T | F;',
      'declare function extra<T, F = undefined>(flag: boolean, yes: () => T, no?: () => F): T | F | {hidden: true};',
      'declare function other(flag: boolean, yes: () => string): unknown;',
      ...uncertain.map(child),
      '{',
      'function when(flag: boolean, yes: () => string): unknown { return mystery; }',
      child(local),
      '}',
      markup('<input .value=${when(ready, () => "ok")}>'),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(
      result.issues.map(({code, range}) => [
        code,
        range && source.slice(range.start, range.end),
      ]),
      [...uncertain, local, 'value'].map((value) => [
        'binding-type-unavailable',
        value,
      ])
    );
  });

  for (const [label, declaration, expression] of [
    [
      'a changed declaration cannot hide additional results',
      `export declare function when<C, T, F = undefined>(
        flag: C, yes: (value: C) => T, no?: (value: C) => F
      ): (C extends false ? F : T) | {hidden: true};`,
      "when(ready, () => 'yes')",
    ],
    [
      'a broadened Falsy cannot hide a reachable callback',
      `type Falsy = boolean;
      export declare function when<C extends Falsy, T, F = undefined>(
        flag: C, yes: (c: C) => T, no?: (c: C) => F
      ): F;`,
      'when(ready, () => ({hidden: true}))',
    ],
  ]) {
    test(`${mode} ${label}`, async (t) => {
      const source =
        imports +
        [
          "import {when} from 'lit-html/directives/when.js';",
          'declare const ready: boolean;',
          child(expression),
        ].join('\n');

      const {analyze} = await project(t, source, mode, {
        'node_modules/lit-html/package.json': JSON.stringify({
          name: 'lit-html',
          type: 'module',
          version: '3.3.3',
        }),
        'node_modules/lit-html/directives/when.d.ts': declaration,
      });

      const result = await analyze();
      assert.deepEqual(result.diagnostics, []);
      assert.deepEqual(result.codes, ['binding-type-unavailable']);
    });
  }

  test(`${mode} a local copy of the signature cannot establish package identity`, async (t) => {
    const source =
      imports +
      [
        "import {when} from './node_modules/lit-html/directives/when.js';",
        'declare const ready: boolean;',
        child("when(ready, () => 'yes')"),
      ].join('\n');

    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/directives/when.d.ts': `
        type Falsy = null | undefined | false | 0 | -0 | 0n | '';
        export declare function when<C, T, F = undefined>(
          condition: C, trueCase: (c: Exclude<C, Falsy>) => T,
          falseCase?: (c: Extract<C, Falsy>) => F
        ): C extends Falsy ? F : T;
      `,
    });

    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.codes, ['binding-type-unavailable']);
  });

  test(`${mode} only a genuine directive namespace allows callback placement checks`, async (t) => {
    const borrowed = 'when(ready, () => fake.ref(createRef()))';
    const real = 'when(ready, () => refs.ref(createRef()))';
    const source = [
      header,
      "import * as refs from 'lit/directives/ref.js';",
      "const fake: typeof import('lit/directives/ref.js') = {createRef, ref: () => ({hidden: true})};",
      child(borrowed),
      child(real),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    for (const level of ['error', 'off'] as const) {
      const result = await analyze({
        rules: {'no-invalid-directive-binding': level},
      });

      assert.deepEqual(result.names, level === 'error' ? [real] : []);
      assert.deepEqual(result.codes, ['unsupported-lit-binding-value']);
      const start = source.indexOf(borrowed);
      assert.deepEqual(result.issues[0]?.range, {
        start,
        end: start + borrowed.length,
      });
    }
  });

  test(`${mode} opaque conditional directives and spreads stay unsupported`, async (t) => {
    const source = [
      header,
      "import type {DirectiveResult} from 'lit/directive.js';",
      'declare const opaque: () => DirectiveResult;',
      'declare const args: [boolean, () => number];',
      child('when(ready, () => opaque())'),
      child('when(...args)'),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.codes, [
      'unsupported-lit-binding-value',
      'unsupported-lit-binding-value',
    ]);
  });

  test(`${mode} conditional callbacks preserve placement and independent rule ownership`, async (t) => {
    const misplaced = 'when(ready, () => ref(createRef()))';
    const source = [
      header,
      child('when(false, () => ref(createRef()))'),
      child(misplaced),
      child('when(ready, () => html`<input .value=${42}>`)'),
    ].join('\n');

    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.issues, []);
    assert.deepEqual(result.names, [misplaced, 'value']);
    assert.deepEqual(result.ids, [
      'no-invalid-directive-binding',
      'no-incompatible-type-binding',
    ]);
    const disabled = await analyze({
      rules: {'no-invalid-directive-binding': 'off'},
    });
    assert.deepEqual(disabled.ids, ['no-incompatible-type-binding']);
    assert.deepEqual(disabled.issues, []);
  });
}
