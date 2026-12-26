import {html} from 'lit';
import {map} from 'lit/directives/map.js';
import {cache} from 'lit/directives/cache.js';
import {keyed} from 'lit/directives/keyed.js';
import {until} from 'lit/directives/until.js';

const view = html`<span>OK</span>`;
export const examples = [
  html`<div>${map([1, 2], (n) => html`<b>${n}</b>`)}</div>`,
  html`<div>${cache(view)}</div>`,
  html`<div>${keyed(1, view)}</div>`,
  html`<div>${until(Promise.resolve(view), 'Loading')}</div>`,
  html`<div>${[view, view]}</div>`,
];
