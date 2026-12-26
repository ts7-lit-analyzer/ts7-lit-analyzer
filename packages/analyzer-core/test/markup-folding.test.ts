import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  markupFoldingBounds,
  parseLitTemplate,
} from '@ts7-lit-analyzer/analyzer-core';
import {builtins} from '../dist/template/rules/builtins.js';
import {imports, project} from './rule-fixture.js';
import {extractTemplates} from './template-source.js';

const source = [
  imports,
  "import {svg as icon, css} from 'lit';",
  "import {html as view,literal,unsafeStatic} from 'lit/static-html.js';",
  'const name = literal`x-card`;',
  'const value = 42;',
  'html`😀\\n<!-- @ts-ignore --><SECTION>',
  '  <x-🍎 title=">" .data=${value}>',
  '    ${value ? html`<strong>',
  '      nested',
  '    </strong>` : ""}',
  '  </x-🍎>',
  '</section>`;',
  'custom`<svg><foreignObject><p>configured</p></foreignObject></svg>`;',
  'icon`<linearGradient><stop /></linearGradient>`;',
  'html`<textarea><b>text</b></textarea><!-- <x-a>comment</x-a> -->`;',
  'html`<script><b>raw</b></script><pre>after</pre>`;',
  'html`<div><span>crossed</div></span>`;',
  'html`<div></unknown></div>`;',
  'html`<li>implicit<li>explicit</li>`;',
  'html`<x-a <b>recovered</b><i>independent</i>`;',
  'html`<x-a>unfinished`;',
  'html`<input>void</input><x-card/>slash</x-card>`;',
  'html`<x-${value}>dynamic</x-${value}>`;',
  'html`<x-\\u0061>escape</x-a>`;',
  'html`<b\\x3eescaped</b><i>escaped\\x3c/i>`;',
  'view`<${name}>projected</${name}>`;',
  'view`${unsafeStatic("<!--")}<b>unsafe</b>${html`<em>verified</em>`}`;',
  'unrelated`<div>plain</div>`;',
  'css`<div>css</div>`;',
].join('\r\n');

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' projects only explicit source-backed markup bodies',
    async (t) => {
      const {analyze} = await project(t, source, mode);
      const {documents} = await analyze({
        htmlTemplateTags: ['custom'],
        rules: Object.fromEntries(builtins.map(({id}) => [id, 'off'])),
      });
      const expected = [
        '\r\n  <x-🍎 title=">" .data=${value}>\r\n    ${value ? html`<strong>\r\n      nested\r\n    </strong>` : ""}\r\n  </x-🍎>\r\n',
        '\r\n    ${value ? html`<strong>\r\n      nested\r\n    </strong>` : ""}\r\n  ',
        '\r\n      nested\r\n    ',
        '<foreignObject><p>configured</p></foreignObject>',
        '<p>configured</p>',
        'configured',
        '<stop />',
        '<b>text</b>',
        '<b>raw</b>',
        'after',
        'explicit',
        'independent',
        'verified',
      ].map((text) => {
        const start = source.indexOf(text);
        assert.ok(start >= 0);
        return {start, end: start + text.length};
      });

      assert.deepEqual(
        markupFoldingBounds(documents, source).toSorted(
          (a, b) => a.start - b.start
        ),
        expected
      );
      assert.equal(
        markupFoldingBounds(documents, source.replace('</strong>', '</wrong!>'))
          .length,
        expected.length - 1
      );
    }
  );
}

test('a trailing slash in an unquoted value keeps the explicit HTML or SVG pair', async () => {
  const {records, source} = await extractTemplates(
    [
      'html`<a href=/docs/>\nlink\n</a>`;',
      'html`<div data-x=/>\nslash\n</div>`;',
      'html`<svg><g id=test/>\ngroup\n</g></svg>`;',
      'html`<x-card/>\nignored\n</x-card>`;',
      'html`<div data-x=/ />\nignored\n</div>`;',
      'html`<svg><g id=test />\nignored\n</g></svg>`;',
      'html`<svg><g /></svg>`;',
    ].join('\n')
  );
  const documents = records.map((record) => parseLitTemplate(record));
  assert.deepEqual(
    markupFoldingBounds(documents, source).map(({start, end}) =>
      source.slice(start, end)
    ),
    ['\nlink\n', '\nslash\n', '<g id=test/>\ngroup\n</g>', '\ngroup\n', '<g />']
  );
});

test('flat and nested pairs with many mappings and an unmatched close', async () => {
  const flat = '<div>\\n</div>'.repeat(2000);
  const nested = '<b>\r\n'.repeat(500) + 'deep' + '</b>'.repeat(500);
  const {records, source} = await extractTemplates(
    'html`' + flat + nested + '</extra>`;'
  );
  const document = parseLitTemplate(records[0]!);
  const bounds = markupFoldingBounds([document], source);
  assert.equal(bounds.length, 2500);
  assert.equal(source.slice(bounds[1999]!.start, bounds[1999]!.end), '\\n');
  assert.equal(
    source.slice(bounds[2499]!.start, bounds[2499]!.end),
    '\r\ndeep'
  );
});
