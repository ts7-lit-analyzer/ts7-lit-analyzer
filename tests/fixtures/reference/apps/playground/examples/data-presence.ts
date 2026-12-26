import {html, LitElement} from 'lit';
import {property} from 'lit/decorators.js';

class FlagHost extends LitElement {
  @property({attribute: 'data-label', type: String}) label = '';
  @property({attribute: 'data-checked', type: Boolean}) checked = false;
}

customElements.define('flag-host', FlagHost);

declare const busy: boolean;
declare const maybe: boolean | null | undefined;
declare const text: string;

export const examples = html`
  <div ?data-loading=${busy}></div>
  <flag-host ?data-loading=${maybe}></flag-host>
  <div title="😀" ?data-loading=${text}></div>
  <flag-host ?data-label=${busy} ?data-checked=${busy}></flag-host>
  <div data-loading=${text}></div>
  <div data-loading=${busy}></div>
  <input ?disabled=${busy} ?type=${busy} />
  <svg><g ?data-loading=${busy}></g></svg>
`;
