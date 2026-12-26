import {html} from 'lit';
import {map} from 'lit/directives/map.js';
import {until} from 'lit/directives/until.js';

declare const mystery: unknown;
export const examples = [
  html`<div>${map([1, 2], () => mystery)}</div>`,
  html`<div>${until(Promise.resolve(mystery), 'Loading')}</div>`,
];
