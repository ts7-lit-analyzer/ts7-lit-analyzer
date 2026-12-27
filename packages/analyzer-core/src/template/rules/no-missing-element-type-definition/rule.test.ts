import {testRule} from '../../../../test/rule-fixture.js';

testRule('no-missing-element-type-definition', {
  valid: [
    `class Card extends HTMLElement {}
const tag = 'x-card';
window.customElements.define(tag, Card);
declare global { interface HTMLElementTagNameMap { 'x-card': Card } }`,
    `class Card extends HTMLElement {}
const tag = String('x-card');
window.customElements.define(tag, Card);`,
    `class Card extends HTMLElement {}
function register(window: Window, customElements: CustomElementRegistry) {
  window.customElements.define("x-card", Card);
  customElements.define('x-other', Card);
}`,
    `class List<T = string> extends HTMLElement { items: T[] = []; }
customElements.define('x-list', List);`,
    ...['', 'export '].flatMap((modifier) =>
      ['List', 'List<number>', 'Names'].map(
        (
          entry
        ) => `${modifier}class List<T = string> extends HTMLElement { items: T[] = []; }
type Names = List<string>;
customElements.define('x-list', List);
declare global { interface HTMLElementTagNameMap { 'x-list': ${entry} } }`
      )
    ),
    `class List<T = string> extends HTMLElement { items: T[] = []; }
class Other extends HTMLElement { items: boolean[] = []; }
customElements.define('x-list', List);
declare global { interface HTMLElementTagNameMap { 'x-list': Other } }`,
    `export class Other extends HTMLElement {}
customElements.define("x-other", Other);
declare global { interface HTMLElementTagNameMap { "x-other": Other } }`,
    `class Panel extends HTMLElement {}
const registry = new CustomElementRegistry();
registry.define("x-panel", Panel);`,
  ],
  invalid: [
    {
      code: `declare global { var customElements: CustomElementRegistry; }
class Card extends HTMLElement {}
const tag = 'x-card';
if (Math.random()) customElements.define([|'x-card'|], Card);
else window.customElements.define(tag, class extends HTMLElement {});`,
      message: "Declare 'x-card' in the global HTMLElementTagNameMap.",
    },
    {
      code: `class Card extends HTMLElement {}
window.customElements.define([|'x-card'|], Card);`,
      message: "Declare 'x-card' in the global HTMLElementTagNameMap.",
    },
    {
      code: `class Card extends HTMLElement {}
const name = 'x-card';
customElements.define([|name|], Card);`,
      message: "Declare 'x-card' in the global HTMLElementTagNameMap.",
    },
    {
      code: `class List<T = string> extends HTMLElement { items: T[] = []; }
customElements.define([|'x-list'|], List);
interface Other extends HTMLElement { items: boolean[]; }
declare global { interface HTMLElementTagNameMap { 'x-list': Other } }`,
      message: "Declare 'x-list' in the global HTMLElementTagNameMap.",
    },
    {
      code: `export class Other extends HTMLElement {}
customElements.define([|"x-other"|], Other);`,
      message: "Declare 'x-other' in the global HTMLElementTagNameMap.",
    },
    {
      code: `export class Other extends HTMLElement { count = 0; }
customElements.define([|"x-other"|], Other);
declare global { interface HTMLElementTagNameMap { "x-other": HTMLInputElement } }`,
      message: "Declare 'x-other' in the global HTMLElementTagNameMap.",
    },
  ],
});
