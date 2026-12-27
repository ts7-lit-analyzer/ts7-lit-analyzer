import type {LitBindingRecord} from '../../lit-document.js';
import {defineRule} from '../../rule-engine/context.js';

interface Placement {
  kinds: readonly LitBindingRecord['kind'][];
  attribute?: string;
  shape?: 'single-interpolation' | 'expression-only';
}

const child: Placement = {kinds: ['child']};
const placements = new Map<string, Placement>([
  ['ref', {kinds: ['element']}],
  [
    'live',
    {
      kinds: ['attribute', 'property', 'boolean-attribute'],
      shape: 'expression-only',
    },
  ],
  [
    'classMap',
    {kinds: ['attribute'], attribute: 'class', shape: 'single-interpolation'},
  ],
  [
    'styleMap',
    {kinds: ['attribute'], attribute: 'style', shape: 'single-interpolation'},
  ],
  ['cache', child],
  ['repeat', child],
  ['unsafeHTML', child],
  ['unsafeSVG', child],
  ['unsafeMathML', child],
  ['templateContent', child],
  ['asyncAppend', child],
]);

function allowsDirective(binding: LitBindingRecord, placement: Placement) {
  return (
    placement.kinds.includes(binding.kind) &&
    (!placement.attribute ||
      binding.name?.toLowerCase() === placement.attribute) &&
    (!placement.shape || binding.expressionRanges.length === 1) &&
    (placement.shape !== 'expression-only' ||
      binding.shape === 'expression-only')
  );
}

export const rule = defineRule({
  id: 'no-invalid-directive-binding',
  defaults: 'error',
  strict: 'error',

  directive({document, binding, range}, name) {
    const placement = placements.get(name);
    if (!placement || allowsDirective(binding, placement)) {
      return;
    }

    return {
      document,
      range,
      message: `Invalid placement for the '${name}' directive.`,
    };
  },
});
