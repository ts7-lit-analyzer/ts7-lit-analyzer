import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  isMarkupCompletionContinuation,
  isMarkupCompletionName,
  markupCompletionPrefix,
} from './markup-prefix.js';

test.each([
  ['|a', 'attribute'],
  ['<x-card |é', 'attribute'],
  ['\t  |_', 'attribute'],
  ['😀 <x-card .|$', 'property'],
  ['.|n', 'property'],
  ['\t?|d', 'toggle'],
  ['<x-card @|𐐀', 'event'],
  ['<x-card level=|1', 'value'],
  ['<x-card size="|s"', 'value'],
  ["<x-card size = '|s", 'value'],
  ['slot=|t', 'value'],
])('starts a prefix at the UTF-16 column in %s', (source, kind) => {
  const start = source.indexOf('|');
  const line = source.replace('|', '');
  const inserted = String.fromCodePoint(line.codePointAt(start)!);
  assert.deepEqual(
    markupCompletionPrefix(line, start, start + inserted.length),
    {
      kind,
      start,
    }
  );
});

test('a lone toggle starts tracking just after the modifier', () => {
  for (const line of ['?', '\t?', '😀 <x-card ?']) {
    assert.deepEqual(
      markupCompletionPrefix(line, line.length - 1, line.length),
      {
        kind: 'toggle',
        start: line.length,
      }
    );
  }

  assert.equal(markupCompletionPrefix('item?', 4, 5), undefined);
});

test('an internal dot continues the event without starting a property', () => {
  const line = '😀 <x-card @item.ch';
  const start = line.indexOf('@') + 1;
  assert.deepEqual(markupCompletionPrefix(line, start, start + 1), {
    kind: 'event',
    start,
  });

  for (let column = start + 1; column < line.length; column++) {
    assert.ok(isMarkupCompletionContinuation(line[column]!));
    assert.equal(markupCompletionPrefix(line, column, column + 1), undefined);
  }
});

test.each([
  'level=|',
  'level=|   ',
  'level=|>',
  'level=|/>',
  'level="|"',
  "level='|'",
  'trigger=| modeless',
  'size=| placement="bottom"',
  '😀 <x-card data-é_1 = "|',
  "<x-card slot = '|   ",
])('recognizes a possible empty assignment in %s', (source) => {
  const start = source.indexOf('|');
  assert.deepEqual(markupCompletionPrefix(source.replace('|', ''), start), {
    kind: 'value',
    start,
  });
});

test.each([
  'level=|1',
  'size=|small',
  'size=s|mall',
  'size="|small"',
  'level=|"1"',
  'level="|1"',
  "level='1|'",
  'level="1"|',
  'level="|  "',
  'color="|red',
  '<x-card .level="|',
  '<x-card ?disabled=|',
  "<x-card @item.change='|'",
  '<x-card =|',
  '<x-card |',
  'level="|\n',
])('declines unrelated or populated caret positions in %s', (source) => {
  const start = source.indexOf('|');
  assert.equal(
    markupCompletionPrefix(source.replace('|', ''), start),
    undefined
  );
});

test.each(['.value=', '?open="', "@item.change='", 'item.', 'name', '1='])(
  'does not start a prefix after %s',
  (text) => {
    assert.equal(
      markupCompletionPrefix(text + 'a', text.length, text.length + 1),
      undefined
    );
  }
);

test('rejects invalid spans, split surrogate pairs and pasted names', () => {
  const line = ' 𐐀';
  for (const offset of [-1, 0.5, 4, NaN, Infinity]) {
    assert.equal(markupCompletionPrefix(line, offset, 3), undefined);
    assert.equal(markupCompletionPrefix(line, 1, offset), undefined);
  }

  assert.equal(markupCompletionPrefix(line, 3, 1), undefined);
  assert.equal(markupCompletionPrefix(line, 1, 2), undefined);
  assert.equal(markupCompletionPrefix(line, 2, 3), undefined);
  assert.equal(markupCompletionPrefix(' ab', 1, 3), undefined);
  assert.equal(markupCompletionPrefix('x="ab', 3, 5), undefined);
});

test('names and values share continuation characters, including numeric prefixes', () => {
  for (const text of ['.ch', 'É𐐀', '10', 'a-$:_', '.']) {
    assert.ok(isMarkupCompletionContinuation(text));
    assert.ok(isMarkupCompletionName(text, 'continuation'));
  }

  for (const text of ['', 'a b', '@', '?', '"', "'", '=', '>', 'a\nb', 'x\r']) {
    assert.equal(isMarkupCompletionContinuation(text), false);
    assert.equal(isMarkupCompletionName(text, 'continuation'), false);
  }

  assert.ok(isMarkupCompletionName('𐐀', 'initial'));
  assert.ok(isMarkupCompletionName('élève_1.ready'));
  assert.equal(isMarkupCompletionName('@item.change'), false);
  assert.equal(isMarkupCompletionName('1'), false);
});
