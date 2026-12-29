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

const placement = 'no-invalid-directive-binding';
const unavailable = 'binding-type-unavailable';
const unsupported = 'unsupported-lit-binding-value';

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' supplied conditional branches retain distinct directive evidence',
    async (t) => {
      const calls = [
        'when(ready, () => ref(), () => html`ok`)',
        'show(ready, () => html`ok`, () => ref())',
        'conditions.when(ready, () => ref(), () => ref())',
        'when(true, () => ref(), () => opaque())',
        'when(false, () => opaque(), () => ref())',
        'when(ready, () => ref(), () => mystery)',
        'when(ready, () => mystery, () => ref())',
        'when(ready, () => ref(), () => opaque())',
        'when(ready, () => opaque(), () => ref())',
      ];
      const opaque = [
        'when(true, () => opaque(), () => ref())',
        'when(false, () => ref(), () => opaque())',
        'local(ready, () => ref(), () => html`ok`)',
        'when(ready, () => fake.ref(), () => html`ok`)',
        'when(ready, ():ReturnType<typeof ref> => ref(), () => html`ok`)',
      ];
      const suppressed = 'when(ready, () => ref(), () => mystery)';
      const source = [
        header,
        'declare function opaque(): ReturnType<typeof ref>;',
        'declare const local: typeof when;',
        "declare const fake:typeof import('lit/directives/ref.js');",
        ...calls.map(child),
        ...opaque.map(child),
        child('when(false, () => ref(), () => html`ok`)'),
        child('when(true, () => html`ok`, () => ref())'),
        markup(
          '<!-- @ts-ignore --><main>${' +
            suppressed +
            '}</main><input .value=${42}>'
        ),
      ].join('\n');
      const {analyze} = await project(t, source, mode);
      for (const level of ['warn', 'off'] as const) {
        const result = await analyze({rules: {[placement]: level}});
        assert.deepEqual(
          result.names,
          level === 'off' ? ['value'] : [...calls, 'value']
        );
        assert.deepEqual(
          result.ids,
          level === 'off'
            ? ['no-incompatible-type-binding']
            : [...calls.map(() => placement), 'no-incompatible-type-binding']
        );
        assert.ok(
          result.diagnostics.slice(0, -1).every((d) => d.severity === 'warning')
        );
        assert.deepEqual(
          result.issues.map(({code, range}) => [
            code,
            range && source.slice(range.start, range.end),
          ]),
          [
            [unavailable, calls[5]],
            [unavailable, calls[6]],
            ...[...calls.slice(7), ...opaque].map((name) => [
              unsupported,
              name,
            ]),
            [unavailable, suppressed],
          ]
        );
      }
    }
  );

  test(
    mode + ' conditional edits keep reachable placements on original ranges',
    async (t) => {
      const body = (fallback: string) =>
        header +
        'declare function opaque():ReturnType<typeof ref>;\n' +
        child('when(ready, () => ref()' + fallback + ')');
      const {registry, analyze} = await project(t, body(''), mode);
      for (const fallback of [
        '',
        ', () => html`ok`',
        ', () => mystery',
        ', () => opaque()',
        '',
      ]) {
        const text = body(fallback);
        await registry.update([{fileName, text}]);
        const updated = await analyze();
        const fresh = await (await project(t, text, mode)).analyze();
        assert.deepEqual(updated.diagnostics, fresh.diagnostics);
        assert.deepEqual(updated.issues, fresh.issues);
        assert.deepEqual(updated.ids, [placement]);
        const {start, end} = updated.diagnostics[0].range;
        assert.equal(
          text.slice(start, end),
          'when(ready, () => ref()' + fallback + ')'
        );
        assert.deepEqual(
          updated.codes,
          fallback.includes('mystery')
            ? [unavailable]
            : fallback.includes('opaque')
              ? [unsupported]
              : []
        );
      }
    }
  );
}

test('a nested union keeps its opaque alternative even when a sibling explains the same wrapper', async (t) => {
  const source = [
    header,
    'declare const other:boolean, union: ReturnType<typeof ref> | import("lit").TemplateResult;',
    'declare function opaque(): ReturnType<typeof ref>;',
    child('when(ready, () => ref(), () => other ? opaque() : undefined)'),
    child('when(ready, () => other ? undefined : opaque(), () => ref())'),
    child('when(ready, () => ref(), () => union)'),
  ].join('\n');
  const {analyze} = await project(t, source);
  for (const level of ['error', 'off'] as const) {
    const result = await analyze({rules: {[placement]: level}});
    assert.deepEqual(
      result.ids,
      level === 'error' ? [placement, placement, placement] : []
    );
    assert.deepEqual(result.codes, [unsupported, unsupported, unsupported]);
  }
});

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' supplied conditional recovery needs a direct verified call',
    async (t) => {
      const wrapped = '(when(ready, () => (ref()), () => html`ok`))';
      const source = [
        header,
        'declare function opaque(): ReturnType<typeof ref>;',
        'declare const args: [() => string];',
        'declare const fallback: (()=>string)|undefined;',
        child(wrapped),
        child('when(ready, () => html`yes`, () => html`no`)'),
        child('when(ready, () => opaque(), () => html`ok`)'),
        child('when(ready, () => ref(), ...args)'),
        child('when(ready, () => ref(), fallback)'),
        child('when?.(ready, () => ref(), () => html`ok`)'),
        child('missing(ready, () => ref(), () => html`ok`)'),
      ].join('\n');
      const {analyze} = await project(t, source, mode);
      const result = await analyze();
      assert.deepEqual(result.names, [wrapped]);
      assert.deepEqual(result.codes, [
        unsupported,
        unsupported,
        unsupported,
        unsupported,
        unavailable,
      ]);
    }
  );
  test(
    mode + ' a changed conditional type cannot prove a fallback',
    async (t) => {
      const source =
        imports +
        "import {when} from 'lit-html/directives/when.js';import {ref} from 'lit/directives/ref.js'; declare const ready:boolean;" +
        child("when(ready, () => 'ok', () => ref())");
      const {analyze} = await project(t, source, mode, {
        'node_modules/lit-html/package.json':
          '{"name":"lit-html","type":"module","version":"3.3.3"}',
        'node_modules/lit-html/directives/when.d.ts':
          'export declare function when<C,T,F=undefined>(flag:C,yes:(c:C)=>T,no?:(c:C)=>F):C extends 0 ? F : T;',
      });
      const result = await analyze();
      assert.deepEqual(result.ids, []);
      assert.deepEqual(result.codes, []);
    }
  );
}

test('a supplied fallback preserves a collapsed unknown result', async (t) => {
  const source = [
    header,
    "import {repeat} from 'lit/directives/repeat.js';",
    'declare function opaque():ReturnType<typeof ref>;',
    child('when(ready, () => repeat([1], () => html`ok`), () => opaque())'),
    child(
      'when(ready, () => ({invalid:true}), () => repeat([1], () => html`ok`))'
    ),
    child('when(ready, () => repeat([1], () => html`ok`), () => ref())'),
  ].join('\n');
  const {analyze} = await project(t, source);
  const result = await analyze();
  assert.deepEqual(result.ids, [placement]);
  assert.deepEqual(result.codes, [unavailable, unavailable, unavailable]);
});

test('a permissive sibling cannot suppress a proven placement', async (t) => {
  const source = [
    header,
    'declare const dynamic:any;',
    child('when(ready, () => ref(), () => dynamic)'),
    child('when(ready, () => dynamic, () => ref())'),
  ].join('\n');
  const {analyze} = await project(t, source);
  const result = await analyze();
  assert.deepEqual(result.ids, [placement, placement]);
  assert.deepEqual(result.codes, []);
});
