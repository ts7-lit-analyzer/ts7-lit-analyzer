import {LitElement} from 'lit';
import {property} from 'lit/decorators.js';

export class BaseField extends LitElement {
  @property({type: Boolean, attribute: 'is-ready'}) ready = false;
  @property({type: String}) name = '';
}

export class TextField extends LitElement {
  @property({type: String, attribute: 'status'}) ready = '';
}

type Constructor<T> = new (...args: any[]) => T;

function withExtra<T extends Constructor<LitElement>>(Parent: T) {
  class WithExtra extends Parent {
    active = false;
  }

  return WithExtra as Constructor<{active: boolean}> & T;
}

export class MixedField extends withExtra(BaseField) {}
export class PlainField extends BaseField {}
export class MixedTextField extends withExtra(TextField) {}

export class RenamedField extends withExtra(BaseField) {
  @property({type: Boolean, attribute: 'available'}) override ready = false;
}

export class PrivateField extends withExtra(BaseField) {
  @property({attribute: false}) override ready = false;
}

declare global {
  interface HTMLElementTagNameMap {
    'mixed-field': MixedField;
    'plain-field': PlainField;
    'mixed-text-field': MixedTextField;
    'renamed-field': RenamedField;
    'private-field': PrivateField;
  }
}

customElements.define('mixed-field', MixedField);
customElements.define('plain-field', PlainField);
customElements.define('mixed-text-field', MixedTextField);
customElements.define('renamed-field', RenamedField);
customElements.define('private-field', PrivateField);
