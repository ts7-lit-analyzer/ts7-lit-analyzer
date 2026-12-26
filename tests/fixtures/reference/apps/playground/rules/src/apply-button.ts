import {html} from 'lit';
import '../../inputs/src/counter-element.js';
export const content = html`
  <x-absent></x-absent>
  <button .excess=${1} @mystery=${() => {}}>Apply</button>
  <counter-element .count=${1}></counter-element>
`;
