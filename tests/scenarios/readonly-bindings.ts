export const badWrite = "html`<size-card .count=${'bad'}></size-card>`;";
export const readonlyExample = [
  "import {html, LitElement} from 'lit';",
  "import {property} from 'lit/decorators.js';",
  'class SizeCard extends LitElement {',
  '  @property({type: Number}) readonly size: number = 0;',
  '  @property({type: Number}) count = 0;',
  '}',
  "customElements.define('size-card', SizeCard);",
  "declare global { interface HTMLElementTagNameMap {'size-card':SizeCard} }",
  'html`<size-card .size=${2} size="2"></size-card>`;',
  'html`<size-card .count=${2} count="2"></size-card>`;',
  badWrite,
].join('\n');
export const countProblem = `readonly.ts:11:18–11:23  error  Type '"bad"' is not assignable to 'number'.  (no-incompatible-type-binding)`;

export const accessorExample = [
  "import {html, LitElement} from 'lit';",
  "import {property} from 'lit/decorators.js';",
  'class Counter extends LitElement {',
  '  @property({type:Number, attribute:"units"})',
  '  get amount():string{return "";}',
  '  set amount(value:number){}',
  '}',
  "customElements.define('unit-counter', Counter);",
  "declare global { interface HTMLElementTagNameMap {'unit-counter':Counter} }",
  'html`<unit-counter units="2"></unit-counter>`;',
  'html`<unit-counter units="bad"></unit-counter>`;',
].join('\n');
export const accessorProblem =
  "accessor.ts:11:20–11:25  error  Incompatible attribute value for 'units'.  (no-incompatible-type-binding)";
