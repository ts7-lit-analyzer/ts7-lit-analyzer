import assert from 'node:assert/strict';
import {test} from 'vitest';
import {createTemplateAnalysisSession} from '@ts7-lit-analyzer/analyzer-core';
import {completeManifestMarkup} from '../dist/template/markup-features.js';
import {markupLocation} from '../dist/template/markup-position.js';
import {fileName, imports, project} from './rule-fixture.js';

const prelude =
  imports +
  [
    "import {svg, css} from 'lit';",
    "import {html as view,literal,unsafeStatic} from 'lit/static-html.js';",
    'const name = literal`x-card`;',
    'const value = 42;',
  ].join('\r\n') +
  '\r\n';

const insertions: [string, string?][] = [
  ['html`😀<x-card .data=${value}>|`', 'x-card'],
  ['html`<DIV>|tail`', 'DIV'],
  ['html`<!-- @ts-ignore --><x-Unknown>|`', 'x-Unknown'],
  ['html`<div>\r\n <x-🍎>|`', 'x-🍎'],
  ['html`<x-$>|`', 'x-$'],
  ['html`<span>|${value}`', 'span'],
  ['html`<div>${html`<strong>|`}</div>`', 'strong'],
  ['html`<svg><linearGradient>|`', 'linearGradient'],
  ['svg`<clipPath>|`', 'clipPath'],
  ['svg`<foreignObject><p>|`', 'p'],
  ['html`<x-card>|${html`<b></b>`}</x-card>`'],
  ['html`<x-card>|${value}</x-card>`'],
  ['html`<div><x-card>|</div></x-card>`'],
  ['html`<div><x-card>|</div><x-card></x-card>`', 'x-card'],
  ['html`<div><x-card>|</div><!-- </x-card> -->`', 'x-card'],
  ['html`<x-card/>|`'],
  ['svg`<path />|`'],
  ['html`<input>|`'],
  ['html`<BR>|`'],
  ['html`<${name}>|`'],
  ['html`<x-${value}>|`'],
  ['view`<${name}>|`'],
  ['view`${unsafeStatic("<!--")}<x-a>|`'],
  ['html`<x-\\u0061>|`'],
  ['html`<x-card\\x3e|`'],
  ['html`<x-card <b>|`'],
  ['html`<x-card title="<b>|">`'],
  ['html`<!-- <x-card>| -->`'],
  ['html`<textarea><b>|</textarea>`'],
  ['html`<style><b>|</style>`'],
  ['html`<script><b>|</script>`'],
  ['html`${value >| 0}`'],
  ['css`<div>|`'],
  ['other`<div>|`'],
  ['"<div>|"'],
];

const completions: [string, string?][] = [
  ['html`<div><x-Card>${value}</|`', 'x-Card>'],
  ['html`😀<div><span></span></|>`', 'div'],
  ['html`<x-card></|>`', 'x-card'],
  ['html`<x-card></|  >`', 'x-card'],
  ['html`<x-card><span></|</x-card>`', 'span>'],
  ['html`<x-card><span></| </x-card>`', 'span>'],
  ['html`<table><x-card></|`', 'x-card>'],
  ['html`<x-card><input></|`', 'x-card>'],
  ['html`<x-🍎></|`', 'x-🍎>'],
  ['html`<x-$></|`', 'x-$>'],
  ['html`<svg><linearGradient></|`', 'linearGradient>'],
  ['svg`<linearGradient></|>`', 'linearGradient'],
  ['html`<div>${html`<b></|`}</div>`', 'b>'],
  ['html`<div></div></|`'],
  ['html`<div><x-${value}></|`'],
  ['html`<div><${name}></|`'],
  ['html`<div><x-card></|</x-card></div>`'],
  ['html`<x-card></|\n<button ?disabled=${value}>ok</button>`', 'x-card>'],
  ['html`<x-card></|<x-next></x-next>`', 'x-card>'],
  ['html`<x-card></|<x-cardinal></x-cardinal>`', 'x-card>'],
  [
    'html`<x-card></|<button title="</x-card>"></button><!-- </x-card> -->`',
    'x-card>',
  ],
  ['html`<x-card></|<x-next></x-next></X-CARD>`'],
  ['html`<x-card></|<${name}></${name}>`'],
  ['html`<x-card></|<x-next`'],
  ['html`<x-card></| text</x-card>`'],
  ['html`<x-card></| ${value}</x-card>`'],
  ['html`<x-\\u0061></|`'],
  ['html`<x-card/></|`'],
  ['html`<input></|`'],
  ['html`<div><!-- </| -->`'],
  ['html`<div><textarea></|`'],
  ['html`<div title="</|">`'],
  ['html`<x-card>\\x3c/|`'],
  ['html`<x-card></|\\x3e`'],
];

function marked(cases: [string, string?][]) {
  let source = prelude;
  const inputs = cases.map(([code, expected]) => {
    const offset = source.length + code.indexOf('|');
    source += code.replace('|', '') + ';\r\n';
    return {code, offset, expected};
  });

  return {source, inputs};
}

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' projects static tag closures from current source only',
    async (t) => {
      const {source, inputs} = marked(insertions);
      const {registry} = await project(t, source, mode);
      const session = createTemplateAnalysisSession(registry, {
        rules: {'no-unclosed-tag': 'off'},
      });
      const first = inputs[0]!.offset;
      assert.equal(await session.closingTag(fileName, first), undefined);
      await session.analyzeFile(fileName);
      for (const {code, offset, expected} of inputs) {
        assert.deepEqual(
          await session.closingTag(fileName, offset),
          expected
            ? {
                range: {start: offset, end: offset},
                newText: '</' + expected + '>',
              }
            : undefined,
          code
        );
      }

      assert.equal(
        await session.closingTag(fileName, first, {
          signal: AbortSignal.abort(),
        }),
        undefined
      );
      await registry.update([
        {fileName, text: source.replace('x-card', 'x-test')},
      ]);
      assert.equal(await session.closingTag(fileName, first), undefined);
    }
  );

  test(
    mode + ' completes only the nearest verified empty closing name',
    async (t) => {
      const {source, inputs} = marked(completions);
      const {registry} = await project(t, source, mode);
      const session = createTemplateAnalysisSession(registry);
      await session.analyzeFile(fileName);
      for (const {code, offset, expected} of inputs) {
        const tags = (await session.complete(fileName, offset)).filter(
          (item) => item.kind === 'tag'
        );
        if (!expected) {
          assert.deepEqual(tags, [], code);
        } else {
          assert.equal(tags[0]?.insertText, expected, code);
          assert.equal(tags[0]?.label, expected.replace(/>$/u, ''), code);
          assert.deepEqual(tags[0]?.range, {start: offset, end: offset}, code);
        }
      }
    }
  );
}

test('provisional manifest tag names cannot end a wait for verified closing markup', async (t) => {
  const {source, inputs} = marked([['html`<x-owner></|`'], ['html`<|`']]);
  const {registry} = await project(t, source);
  const session = createTemplateAnalysisSession(registry);
  const result = await session.analyzeFile(fileName);
  for (const [index, {offset}] of inputs.entries()) {
    const position = markupLocation(
      result.documents[index]!,
      offset,
      'completion'
    );
    assert.ok(position);
    const items = completeManifestMarkup(position, offset, [
      {
        className: 'Other',
        module: '/lib/other.js',
        packageRoot: '/lib',
        declarationFile: '/lib/other.d.ts',
        tags: ['x-other'],
        properties: [],
        attributes: [],
        events: [],
        slots: [],
        cssParts: [],
        cssProperties: [],
        cssStates: [],
      },
    ]);
    assert.deepEqual(
      items.map((item) => item.label),
      index === 0 ? [] : ['x-other']
    );
  }
  assert.equal(
    (await session.complete(fileName, inputs[0]!.offset))[0]?.insertText,
    'x-owner>'
  );
});
