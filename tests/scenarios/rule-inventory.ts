import assert from 'node:assert/strict';
import type {
  AnalyzerDiagnostic,
  BuiltinRuleId,
} from '../../packages/analyzer-core/dist/index.js';

export const profile = {
  strict: true,
  rules: {
    'no-legacy-attribute': 'warn',
    'no-missing-element-type-definition': 'warn',
    'no-unknown-event': 'error',
  },
} as const;

type Finding = [BuiltinRuleId, AnalyzerDiagnostic['severity'], string];

function source(fileName: string, lines: string[], expected: Finding[]) {
  let text = lines.join('\r\n');
  const diagnostics = expected.map(([source, severity, message]) => {
    const start = text.indexOf('[|');
    const end = text.indexOf('|]') - 2;
    assert.ok(start >= 0 && end > start, source);
    text = text.replace('[|', '').replace('|]', '');
    return {fileName, source, severity, message, range: {start, end}};
  });

  assert.doesNotMatch(text, /\[\||\|\]/);
  return {fileName, text, diagnostics};
}

const nullable =
  'Null and undefined commit empty text. Use nothing to remove the attribute.';

export const selection = [
  source(
    'declarations.ts',
    [
      "import {LitElement} from 'lit';",
      'export class Card extends LitElement {',
      '  static properties = {',
      '    label: {attribute: [|"bad prop"|]},',
      '    value: {type: [|Array|]},',
      '    shown: {state: true},',
      '  };',
      '  label = "";',
      '  value = 0;',
      '  [|shown|] = false;',
      '}',
      'customElements.define("x-card", Card);',
      'declare global { interface HTMLElementTagNameMap { "x-card": Card } }',
      'class Broken extends HTMLElement {}',
      'customElements.define([|"broken"|], Broken);',
      'class Counter extends HTMLElement {}',
      'customElements.define([|"x-counter"|], Counter);',
      'class List<T> extends HTMLElement { items: T[] = []; }',
      'customElements.define([|"x-list"|], List);',
    ],
    [
      [
        'no-invalid-attribute-name',
        'error',
        "Invalid attribute name 'bad prop'.",
      ],
      [
        'no-incompatible-property-type',
        'error',
        "The Array converter does not match 'value'.",
      ],
      [
        'no-property-visibility-mismatch',
        'warning',
        'Internal state should be private or protected.',
      ],
      ['no-invalid-tag-name', 'error', "Invalid custom element name 'broken'."],
      [
        'no-missing-element-type-definition',
        'warning',
        "Declare 'x-counter' in the global HTMLElementTagNameMap.",
      ],
      [
        'no-missing-generic-element-type-definition',
        'error',
        "Generic element 'x-list' requires a global HTMLElementTagNameMap entry. Without it, the analyzer cannot determine the type arguments and check property bindings.",
      ],
    ]
  ),
  source(
    'element.ts',
    [
      "import {html, nothing} from 'lit';",
      "import {watch as observe} from 'marks/all';",
      'declare const flag: boolean;',
      'html`<div ${flag ? observe() : nothing}></div>`;',
      'html`<div ${[|flag ? observe() : 42|]}></div>`;',
    ],
    [
      [
        'no-incompatible-type-binding',
        'error',
        'An element binding requires a directive.',
      ],
    ]
  ),
  source(
    'imports.ts',
    ["import {html} from 'lit';", 'html`<[|x-badge|]></x-badge>`;'],
    [
      [
        'no-missing-import',
        'warning',
        'No static import path to the registration of <x-badge>.',
      ],
    ]
  ),
  source(
    'templates.ts',
    [
      "import {css, html,LitElement} from 'lit';",
      "import {property} from 'lit/decorators.js';",
      'type Ctor<T> = new (...args: any[]) => T;',
      'declare abstract class Surface {label?:string}',
      'function withLabel<T extends Ctor<LitElement>>(Base:T) {',
      '  class Added extends Base { @property({type:String}) label?:string; }',
      '  return Added as Ctor<Surface> & T;',
      '}',
      'class Field extends withLabel(LitElement) {}',
      "customElements.define('x-field',Field);",
      "declare global { interface HTMLElementTagNameMap {'x-field':Field} }",
      "import {repeat} from 'lit/directives/repeat.js';",
      '/**',
      ' * @slot heading - Heading',
      " * @attr {'top' | 'bottom'} position",
      ' * @attr {boolean} inline',
      ' */',
      'export class Panel extends HTMLElement {}',
      'customElements.define("x-panel", Panel);',
      'declare global { interface HTMLElementTagNameMap { "x-panel": Panel } }',
      'declare const name: string | null;',
      'html`😀<input .[|value|]=${1}>`;',
      'html`<img [|alt|]=${name}>`;',
      'html`<img [|alt|]="Logo ${name}">`;',
      'html`<img alt="Logo ${name ?? ""}">`;',
      'html`<input [|disabled|]=${false}>`;',
      'html`<input [|value|]=${{}}>`;',
      'html`<input .[|value|]="text">`;',
      'html`<input ?[|type|]=${true}>`;',
      'html`<div [|title|]=${repeat([], () => 1)}></div>`;',
      'html`<input [|value|]="{{label}}">`;',
      'html`<input @[|click|]=${42}>`;',
      'html`<[|section|]>`;',
      'html`<input [|value|]=${2}}>`;',
      'html`<div [|datetime|]="now"></div>`;',
      'html`<input @[|oops|]=${() => 1}>`;',
      'html`<input .[|readonly|]=${true}>`;',
      'html`<x-panel><span slot="[|absent|]"></span></x-panel>`;',
      'html`<svg><[|circel|]/></svg>`;',
      'css`a { [|typo-one|]: 0 }`;',
      'html`😀<x-panel [|position|]="other" ?[|inline|]=${"x"}></x-panel>`;',
      'html`<x-panel ?[|position|]=${true}></x-panel>`;',
      'html`😀<x-field label="OK"></x-field><x-field [|label|]=${{bad:1}}></x-field>`;',
      'html`<x-field .[|label|]=${{bad:1}}></x-field>`;',
    ],
    [
      [
        'no-incompatible-type-binding',
        'error',
        "Type '1' is not assignable to 'string'.",
      ],
      ['no-nullable-attribute-binding', 'error', nullable],
      ['no-nullable-attribute-binding', 'error', nullable],
      [
        'no-boolean-in-attribute-binding',
        'error',
        'Use ?disabled with a boolean expression to toggle the attribute.',
      ],
      [
        'no-complex-attribute-binding',
        'error',
        "Use a property binding for complex values of 'value'.",
      ],
      [
        'no-expressionless-property-binding',
        'error',
        "Binding 'value' requires an expression.",
      ],
      [
        'no-invalid-boolean-binding',
        'error',
        "Boolean binding 'type' targets a non-boolean attribute.",
      ],
      [
        'no-invalid-directive-binding',
        'error',
        "Invalid placement for the 'repeat' directive.",
      ],
      ['no-legacy-attribute', 'warning', "Use Lit binding syntax for 'value'."],
      [
        'no-noncallable-event-binding',
        'error',
        "Event listener type '42' is not callable and has no callable handleEvent.",
      ],
      ['no-unclosed-tag', 'error', 'Missing closing tag for <section>.'],
      [
        'no-unintended-mixed-binding',
        'warning',
        "Unexpected text after the expression in 'value'.",
      ],
      [
        'no-unknown-attribute',
        'warning',
        "Unknown attribute 'datetime' on <div>.",
      ],
      ['no-unknown-event', 'error', "Unknown event 'oops'."],
      [
        'no-unknown-property',
        'warning',
        "Unknown property 'readonly' on <input>.",
      ],
      ['no-unknown-slot', 'warning', "Unknown slot 'absent'."],
      ['no-unknown-tag-name', 'warning', 'Unknown SVG element <circel>.'],
      ['no-invalid-css', 'error', "Unknown property: 'typo-one'"],
      [
        'no-incompatible-type-binding',
        'error',
        "Incompatible attribute value for 'position'.",
      ],
      [
        'no-incompatible-type-binding',
        'error',
        "Type '\"x\"' is not assignable to 'boolean | null | undefined'.",
      ],
      [
        'no-invalid-boolean-binding',
        'error',
        "Boolean binding 'position' targets a non-boolean attribute.",
      ],
      [
        'no-complex-attribute-binding',
        'error',
        "Use a property binding for complex values of 'label'.",
      ],
      [
        'no-incompatible-type-binding',
        'error',
        "Type '{ bad: number; }' is not assignable to 'string | undefined'.",
      ],
    ]
  ),
];

export const expected = selection.flatMap(({diagnostics}) => diagnostics);
const property = expected.find(({source}) => source === 'no-unknown-property');
assert.ok(property);

export const coverage = {
  fileName: property.fileName,
  range: property.range,
  code: 'unknown-template-member',
  message: "Cannot establish property semantics for 'readonly'.",
};

export function location({
  fileName,
  range,
}: Pick<AnalyzerDiagnostic, 'fileName' | 'range'>) {
  const file = selection.find((input) => input.fileName === fileName);
  assert.ok(file);

  function position(offset: number) {
    const lines = file!.text.slice(0, offset).split('\r\n');
    return `${lines.length}:${lines.at(-1)!.length + 1}`;
  }

  return `${fileName}:${position(range.start)}–${position(range.end)}`;
}

export const lines = expected.map(
  (item) =>
    `${location(item)}  ${item.severity}  ${item.message}  (${item.source})`
);
