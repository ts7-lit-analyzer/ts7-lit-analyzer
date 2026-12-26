import assert from 'node:assert/strict';
import {test} from 'vitest';
import {possibleTemplate} from './possible-template.js';

test.each([
  'html`|<x-card>`',
  'html`<x-card>|`',
  'html`<x-ca|',
  'html`😀\r\n${value}😀|',
  'html`escaped \\` and \\${sti|llText}`',
  'html`before ${{item: html`<x-ca|rd>`}.item} after`',
  'html`${html`${value} inner`} resu|med ${next}`',
  'html`${{item: {key: value}}.item}|end`',
  'unknown`<x-card|>`',
  '`un|tagged`',
])('admits possible template text in %s', (source) => {
  assert.equal(
    possibleTemplate(source.replace('|', ''), source.indexOf('|')),
    true
  );
});

test.each([
  'html|`text`',
  'html`text`|',
  'html`text`; const ord|inary = 1;',
  'html`before $|{value} after`',
  'html`${{item: va|lue}.item}`',
  'html`${html`${va|lue}`} after`',
  'html`${html`inner`.len|gth} after`',
  'const quoted = "`<x-ca|rd>`";',
  '// html`<x-ca|rd>`',
  '/* html`<x-ca|rd>` */',
])('declines code or trivia in %s', (source) => {
  assert.equal(
    possibleTemplate(source.replace('|', ''), source.indexOf('|')),
    false
  );
});

test('rejects invalid offsets even in unfinished template text', () => {
  const text = 'html`😀';
  for (const offset of [-1, 0, 5.5, text.length + 1, NaN, Infinity]) {
    assert.equal(possibleTemplate(text, offset), false);
  }
});
