import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  createTemplateAnalysisSession,
  type LazyRegistrySession,
  type TemplateEdit,
} from '@ts7-lit-analyzer/analyzer-core';
import {builtins} from '../dist/template/rules/builtins.js';
import {fileName, imports, project} from './rule-fixture.js';

const spaces = {tabSize: 2, insertSpaces: true};
const tabs = {tabSize: 4, insertSpaces: false};
const disabled = {
  htmlTemplateTags: ['view'],
  rules: Object.fromEntries(builtins.map(({id}) => [id, 'off'])),
};

function apply(text: string, edits: readonly TemplateEdit[]) {
  let last = text.length;
  for (const {
    range: {start, end},
    newText,
  } of edits.toReversed()) {
    assert.ok(start >= 0 && end <= last);
    assert.match(text.slice(start, end), /^[ \t]*$/);
    assert.match(newText, /^[ \t]*$/);
    assert.ok(text[start - 1] === '\n' || text[start - 1] === '\r');
    text = text.slice(0, start) + newText + text.slice(end);
    last = start;
  }

  return text;
}

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode +
      ' indents bindings, void tags and delimiters with exact CRLF endpoints',
    async (t) => {
      const lines = [
        imports.trim(),
        '  const a = html`',
        '<SECTION>',
        ' <img',
        'alt="💎   gem"',
        '/>',
        '   <x-card',
        'class="x-${a} y"',
        '.count=${1 +',
        '   2}',
        '?active=${true}',
        '@change=${() => {}}',
        '>',
        '<p>text  and \\u{1F34E}  text</p>',
        '</x-card>',
        '</section>',
        '`;',
        'view`',
        '<br>',
        '  `;',
      ];
      const input = lines.join('\r\n');
      const levels = [
        0, 0, 2, 3, 4, 3, 3, 4, 4, 0, 4, 4, 3, 4, 3, 2, 1, 0, 1, 0,
      ];
      const expected = lines
        .map((line, i) =>
          i === 1 || i === 9 ? line : '  '.repeat(levels[i]!) + line.trimStart()
        )
        .join('\r\n');
      const {registry} = await project(t, input, mode);
      const session = createTemplateAnalysisSession(registry, disabled);
      assert.deepEqual(await session.formatHtml(fileName, spaces), []);
      const first = await session.analyzeFile(fileName);
      const edits = await session.formatHtml(fileName, spaces);
      assert.equal(apply(input, edits), expected);
      const tick = input.indexOf('`;');
      assert.ok(
        edits.some(({range}) => range.start === tick && range.end === tick)
      );
      const document = first.documents[0]!;
      const end = document.virtualText.length;
      const projected = await session.projectEdits(first, document, [
        {range: {start: end - 1, end}, newText: ' '},
        {range: {start: end, end}, newText: ' '},
      ]);
      assert.deepEqual(projected, {ok: false, reason: 'protected'});

      await registry.update([{fileName, text: expected}]);
      assert.deepEqual(await session.formatHtml(fileName, spaces), []);
      const result = await session.analyzeFile(fileName);
      const count = result.documents[0]!.bindings.find(
        (item) => item.name === 'count'
      )!;
      const name = expected.indexOf('.count') + 1;
      assert.deepEqual(count.nameRange, {start: name, end: name + 5});
      const expression = count.expressionRanges[0]!;
      assert.equal(
        expected.slice(expression.start, expression.end),
        '1 +\r\n   2'
      );
      assert.deepEqual(await session.formatHtml(fileName, spaces), []);
    }
  );
}

test('selection requires the whole prefix and token start, preserving nested expressions', async (t) => {
  const input = [
    imports.trim(),
    '\tconst outer = html`<section>🍎\\n',
    '  <aside>',
    '<p>${1 ? html`',
    '<b>do  not  change</b>',
    '` : ""}</p>',
    '   <button .value=${42}>😀</button>',
    '</aside>',
    '</section>',
    '`;',
    'const other = html`\r\n<strong>no</strong>`;',
  ].join('\r\n');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry);
  await session.analyzeFile(fileName);
  const range = {
    start: input.indexOf('<aside>') - 1,
    end: input.indexOf('</aside>'),
  };
  const edits = await session.formatHtml(fileName, {...tabs, range});
  const expected = input
    .replace('<p>', '\t\t\t\t<p>')
    .replace('   <button', '\t\t\t\t<button');
  assert.equal(apply(input, edits), expected);

  await registry.update([{fileName, text: expected}]);
  const result = await session.analyzeFile(fileName);
  const start = expected.indexOf('value');
  assert.deepEqual(
    result.documents[0]!.bindings.find((binding) => binding.name === 'value')
      ?.nameRange,
    {start, end: start + 5}
  );
});

test('only physical decoded lines authorize indentation', async (t) => {
  const input = [
    imports.trim(),
    '  html`\\n  <div>',
    '  prose\\',
    '   <b>continued</b>',
    '\\',
    '  <i>still continued</i>',
    ' \\',
    '<strong>continued token</strong>',
    '  \\u0020<p>escaped space</p>',
    '   <span>ok</span>',
    '</div>\\',
    ' `;',
    '  html`\\u000a<main></main>\\n`;',
    '  html`<main></main>\\',
    '`;',
    '  html`<footer></footer>',
    ' \\',
    '`;',
  ].join('\r\n');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry);
  const {documents} = await session.analyzeFile(fileName);
  const edits = await session.formatHtml(fileName, spaces);
  assert.equal(
    apply(input, edits),
    input.replace('   <span>', '      <span>').replace('</div>', '    </div>')
  );

  for (const document of documents.slice(1)) {
    const end = document.virtualText.length;
    const result = await session.projectEdits(session.current()!, document, [
      {range: {start: end, end}, newText: ' '},
    ]);
    assert.deepEqual(result, {ok: false, reason: 'protected'});
  }
});

test('only the exact endpoint of a standalone physical CR permits insertion', async (t) => {
  const input = [
    imports.trim(),
    '  html`',
    '<main>',
    '  <br>',
    '</main>',
    '`;',
    '  html`\\n<br>\\r`;',
    '  html`<hr>\\',
    ' `;',
  ].join('\r');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry);
  const result = await session.analyzeFile(fileName);
  const edits = await session.formatHtml(fileName, spaces);
  const expected = input
    .replace('<main>', '    <main>')
    .replace('  <br>', '      <br>')
    .replace('</main>', '    </main>')
    .replace('`;', '  `;');
  assert.equal(apply(input, edits), expected);

  const document = result.documents[0]!;
  const end = document.virtualText.length;
  assert.deepEqual(
    await session.projectEdits(result, document, [
      {range: {start: end - 1, end}, newText: ' '},
    ]),
    {ok: false, reason: 'protected'}
  );
  await registry.update([{fileName, text: expected}]);
  await session.analyzeFile(fileName);
  assert.deepEqual(await session.formatHtml(fileName, spaces), []);
});

test('apparent tags in raw text cannot hide adjacent structural lines', async (t) => {
  const input = [
    imports.trim(),
    'html`<noscript><b>Hi</b></noscript>',
    '<p>Hi</p>`;',
    'html`',
    '<iframe>',
    '<script>apparent raw opener',
    '  </iframe>',
    '<section>after</section>`;',
    'html`<xmp><odd></xmp>',
    '<em>before stray close</em></stray>`;',
  ].join('\n');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry, disabled);
  const {documents} = await session.analyzeFile(fileName);
  assert.deepEqual(
    documents.flatMap((document) => document.issues),
    []
  );
  const expected = input
    .replace('<p>', '  <p>')
    .replace('<section>', '  <section>');
  assert.equal(
    apply(input, await session.formatHtml(fileName, spaces)),
    expected
  );
});

test('preserves prose, attribute values, raw and preformatted bodies and foreign subtrees', async (t) => {
  const input = [
    imports.trim(),
    "import {css, svg} from 'lit';",
    'html`',
    '<main',
    'title="line  one',
    '  <text>  ${42}',
    '  end">',
    '  prose  <i>  inline  </i>  text',
    '   <!--',
    '   <b>comment</b>',
    '   -->',
    '<pre>',
    '<span>',
    '  <b>literal</b>',
    '</span>',
    ' </pre>',
    '<code>\n<em>sample</em>\n </code>',
    '<textarea>\n<b>text</b>\n </textarea>',
    '<title>\n<b>text</b>\n </title>',
    '<script>\n<b>raw</b>\n </script>',
    '<style>\n.foo { color: red; }\n </style>',
    '<svg>\n<foreignObject>\n<div>html</div>\n</foreignObject>\n</svg>',
    '<math>\n<mi>π</mi>\n</math>',
    '  text <img src=\n/>',
    '<p>after</p>',
    '</main>`;',
    'svg`\n<text>svg</text>`;',
    'css`\n${html`\n<u>nested</u>`}`;',
    'plain`\n<div>plain</div>`;',
  ].join('\n');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry, disabled);
  await session.analyzeFile(fileName);
  const expected = input
    .replace('<main', '  <main')
    .replace('title=', '    title=')
    .replace('<p>', '    <p>')
    .replace('</main>', '  </main>');
  assert.equal(
    apply(input, await session.formatHtml(fileName, spaces)),
    expected
  );
});

test('ambiguous and unfinished templates do not suppress a valid sibling', async (t) => {
  const input = [
    imports.trim(),
    'html`\n<div>\n<strong></div></strong>`;',
    'html`\n<div>\n</stray></div>`;',
    'html`\n<div>\n<p>implicit</div>`;',
    'html`\n<div>\n<x-${1}></x-${1}>\n</div>`;',
    'html`\n<div>\n<${1}></${1}>\n</div>`;',
    'html`\n<div>\n<x-\\u0061></x-a>\n</div>`;',
    'html`\n<div>\n<span attr="broken>`;',
    'html`\n<br>\n<unfinished>`;',
    'view`\n<section>ok</section>`;',
    'html`\n<hr>',
  ].join('\n');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry, disabled);
  await session.analyzeFile(fileName);
  assert.equal(
    apply(input, await session.formatHtml(fileName, spaces)),
    input.replace('<section>', '  <section>')
  );
});

test('script whitespace beside the expression composes with both HTML templates in one pass', async (t) => {
  const input = [
    imports.trim(),
    'function f() {',
    'return html`',
    '<p>${ 1 + 1 }</p>',
    '<p>${',
    '1 + 1',
    '}</p>',
    '`;',
    '}',
    'html`',
    '<br>`;',
  ].join('\n');
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry);
  await session.analyzeFile(fileName);
  const replace = (start: number, length: number, newText: string) => ({
    range: {start, end: start + length},
    newText,
  });
  const first = input.indexOf('${');
  const second = input.lastIndexOf('${');
  const close = input.indexOf('}', first);
  const concurrentEdits = [
    replace(input.indexOf('return'), 0, '  '),
    replace(first + 2, 1, ''),
    replace(close - 1, 1, ''),
    replace(second + 2, 1, ''),
    replace(input.indexOf('}', second), 0, '    '),
  ];
  const edits = await session.formatHtml(fileName, {
    ...spaces,
    concurrentEdits,
  });
  const expected = input
    .replaceAll('<p>', '    <p>')
    .replace('`;', '  `;')
    .replace('<br>', '  <br>');
  assert.equal(apply(input, edits), expected);

  for (const unsafe of [
    replace(first, 1, ''),
    replace(first + 1, 0, ' '),
    replace(first + 1, 2, ''),
    replace(first + 2, 1, '}'),
    replace(close, 1, ''),
    replace(close - 1, 2, ''),
    replace(close + 1, 0, ' '),
    replace(first + 2, second - first, ''),
  ]) {
    assert.deepEqual(
      await session.formatHtml(fileName, {
        ...spaces,
        concurrentEdits: [unsafe],
      }),
      []
    );
  }

  const text = [...edits, ...concurrentEdits]
    .sort((a, b) => b.range.start - a.range.start)
    .reduce(
      (text, {range: {start, end}, newText}) =>
        text.slice(0, start) + newText + text.slice(end),
      input
    );
  assert.equal(
    text,
    expected
      .replace('return', '  return')
      .replace('${ 1 + 1 }', '${1 + 1}')
      .replace('${\n1 + 1\n}', '${1 + 1\n    }')
  );
  await registry.update([{fileName, text}]);
  await session.analyzeFile(fileName);
  assert.deepEqual(await session.formatHtml(fileName, spaces), []);
});

test('concurrent leading whitespace changes the base and a conflict loses the entire batch', async (t) => {
  const input =
    imports +
    'function render() {\nreturn html`\n<div>${1+1}</div>\n`;\n}\nhtml`\n<p>ok</p>`;';
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry);
  await session.analyzeFile(fileName);
  const insert = (start: number, newText: string) => ({
    range: {start, end: start},
    newText,
  });
  const indent = insert(input.indexOf('return'), '  ');
  const expression = insert(input.indexOf('+'), ' ');
  const edits = await session.formatHtml(fileName, {
    ...spaces,
    concurrentEdits: [expression, indent],
  });
  assert.equal(
    apply(input, edits),
    input
      .replace('<div>', '    <div>')
      .replace('`;', '  `;')
      .replace('<p>', '  <p>')
  );

  for (const concurrentEdits of [
    [indent, insert(input.indexOf('<p>'), ' ')],
    [insert(input.indexOf('html`'), '\n')],
    [indent, indent],
    [insert(input.length + 1, ' ')],
  ]) {
    assert.deepEqual(
      await session.formatHtml(fileName, {...spaces, concurrentEdits}),
      []
    );
  }

  assert.deepEqual(
    await session.formatHtml(fileName, spaces, {signal: AbortSignal.abort()}),
    []
  );
  const controller = new AbortController();
  const pending = session.formatHtml(fileName, spaces, {
    signal: controller.signal,
  });
  controller.abort();
  assert.deepEqual(await pending, []);

  const before = registry.current()!;
  await (registry as LazyRegistrySession).enrich([]);
  assert.equal(registry.current()!.snapshotId, before.snapshotId);
  assert.notEqual(registry.current()!.generation, before.generation);
  assert.deepEqual(await session.formatHtml(fileName, spaces), []);
  await session.analyzeFile(fileName);
  assert.ok((await session.formatHtml(fileName, spaces)).length);
});

test('opening backtick on its own line follows simultaneous script indentation', async (t) => {
  const input = imports + 'html\n`\n<main>text</main>\n`; html`\n<br>\n`;';
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry);
  await session.analyzeFile(fileName);
  const start = input.indexOf('`');
  const indent = {range: {start, end: start}, newText: '\t'};
  const edits = await session.formatHtml(fileName, {
    ...tabs,
    concurrentEdits: [indent],
  });
  const expected =
    imports + 'html\n\t`\n\t\t<main>text</main>\n\t`; html`\n\t\t<br>\n\t`;';
  assert.equal(apply(input, [indent, ...edits]), expected);
  await registry.update([{fileName, text: expected}]);
  await session.analyzeFile(fileName);
  assert.deepEqual(await session.formatHtml(fileName, tabs), []);
});

test('invalid ranges and settings and excessive indentation fail closed', async (t) => {
  const input =
    imports +
    'html`\r\n<p>😀</p>\r\n' +
    '<b>\n'.repeat(320) +
    '</b>\n'.repeat(320) +
    '`;';
  const {registry} = await project(t, input);
  const session = createTemplateAnalysisSession(registry, disabled);
  await session.analyzeFile(fileName);
  assert.ok((await session.formatHtml(fileName, spaces)).length);
  for (const tabSize of [0, -1, 0.1, Infinity, 16, 1_000_000]) {
    assert.deepEqual(
      await session.formatHtml(fileName, {...spaces, tabSize}),
      []
    );
  }

  for (const start of [
    -1,
    input.indexOf('😀') + 1,
    input.indexOf('\r\n') + 1,
    input.length + 1,
  ]) {
    assert.deepEqual(
      await session.formatHtml(fileName, {
        ...spaces,
        range: {start, end: input.length},
      }),
      []
    );
  }
});
