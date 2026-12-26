import {html} from 'lit';
import {when} from 'lit/directives/when.js';

declare const ready: boolean;
declare const fallback: unknown;
export const uncertain = html`<div>
  ${when(
    ready,
    () => 'yes',
    () => fallback
  )}
</div>`;
