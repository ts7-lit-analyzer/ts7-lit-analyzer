import {html} from 'lit';
import {when} from 'lit/directives/when.js';

declare const ready: boolean;
const value = when(ready, () => html`<b>OK</b>`);
export const inline = html`<div>${when(ready, () => html`<b>OK</b>`)}</div>`;
export const extracted = html`<div>${value}</div>`;
export const both = html`<div>
  ${when(
    ready,
    () => 'yes',
    () => 'no'
  )}
</div>`;
