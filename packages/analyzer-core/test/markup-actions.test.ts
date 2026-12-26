import assert from 'node:assert/strict';
import {test, vi} from 'vitest';
import {
  createTemplateAnalysisSession,
  type LazyRegistrySession,
  type MarkupCodeAction,
} from '@ts7-lit-analyzer/analyzer-core';
import {contextFor} from '../dist/project-context.js';
import {fileName, imports, markup, project} from './rule-fixture.js';

const prelude =
  imports +
  [
    "import {classMap as classes} from 'lit/directives/class-map.js';",
    "import {styleMap} from 'lit/directives/style-map.js';",
    "import {live} from 'lit/directives/live.js';",
    "import {repeat} from 'lit/directives/repeat.js';",
    "import {svg} from 'lit';",
    "import {html as staticHtml, literal} from 'lit/static-html.js';",
    'const listener = () => {};',
    'class Base extends LitElement {',
    '  static properties = { active: {attribute: "is-active", type: Boolean},',
    '    details: {attribute: "card-data"}, titleText: {attribute: "card-title"} };',
    '  active = false; details = {count: 1}; titleText = "";',
    '  itemCount = 0; itemName = ""; itemGame = "";',
    '}',
    '/**',
    ' * @event changed - First.',
    ' * @slot heading - Heading.',
    ' */',
    'class Card extends Base {',
    '  send() { this.dispatchEvent(new Event("saved")); this.dispatchEvent(new Event("my event")); }',
    '}',
    'customElements.define("x-card", Card);',
    'const classMap = (value: object) => "";',
    'declare const flag: boolean;',
    'declare const maybe: boolean | string;',
    'declare const typed: typeof import("lit/directives/class-map.js");',
  ].join('\n') +
  '\n';

const profile = {strict: true, rules: {'no-unknown-event': 'warn' as const}};

function apply(text: string, action: MarkupCodeAction) {
  for (const {range, newText} of action.edits.toReversed()) {
    text = text.slice(0, range.start) + newText + text.slice(range.end);
  }

  return text;
}

for (const mode of ['eager', 'lazy'] as const) {
  test(
    mode + ' corrects only current diagnostic instances at original ranges',
    async (t) => {
      const text =
        prelude +
        [
          'html`🐣\\n${1}\r\n${html`<x-crad>${flag}</x-crad>`}',
          '<!-- @ts-ignore --><x-card .itemCout=${1}></x-card>',
          '<x-card .itemcount=${2} card-titel="OK" ?is-activ=${true} @chnaged=${listener}>',
          "<span slot='headin'></span></x-card>",
          '<x-card><span SLOT="headign"></span></x-card>',
          '<x-card @sved=${listener}></x-card>',
          '<input disabld><button @clik=${listener}></button>`;',
          'svg`<svg viewbox="0 0 1 1"></svg>`;',
        ].join('\r\n');
      const {registry} = await project(t, text, mode);
      const session = createTemplateAnalysisSession(registry, profile);
      const before = await session.analyzeFile(fileName);
      const snapshot = JSON.stringify(before);
      const all = {start: 0, end: text.length};
      const actions = await session.codeActions(fileName, all);
      assert.deepEqual(
        actions.map((action) =>
          action.edits.map(({range, newText}) => [
            text.slice(range.start, range.end),
            newText,
          ])
        ),
        [
          [
            ['x-crad', 'x-card'],
            ['x-crad', 'x-card'],
          ],
          [['itemcount', 'itemCount']],
          [['card-titel', 'card-title']],
          [['is-activ', 'is-active']],
          [['chnaged', 'changed']],
          [['headin', 'heading']],
          [['headign', 'heading']],
          [['sved', 'saved']],
          [['disabld', 'disabled']],
          [['clik', 'click']],
          [['viewbox', 'viewBox']],
        ]
      );
      assert.deepEqual(JSON.parse(JSON.stringify(actions)), actions);
      assert.ok(Object.isFrozen(actions));
      for (const action of actions) {
        assert.ok(action.title && Object.isFrozen(action.edits[0].range));
        const {start, end} = action.range;
        assert.ok(
          before.diagnostics.some(
            (d) =>
              d.source === action.source &&
              d.range.start === start &&
              d.range.end === end
          )
        );
        for (const cursor of [start, end]) {
          assert.deepEqual(
            await session.codeActions(fileName, {start: cursor, end: cursor}),
            [action]
          );
        }
      }

      assert.equal(
        apply(text, actions[0]),
        text.replaceAll('x-crad', 'x-card')
      );
      const {start, end} = actions[1].range;
      for (const range of [
        {start: start - 1, end: start},
        {start: end, end: end + 1},
        {start: end, end: start},
        {start: -1, end},
        {start: 0, end: text.length + 1},
        {start: 0, end: 1.5},
      ]) {
        assert.deepEqual(await session.codeActions(fileName, range), []);
      }

      assert.equal(session.current(), before);
      assert.equal(JSON.stringify(before), snapshot);
      const disabled = createTemplateAnalysisSession(registry, {
        rules: {'no-unknown-property': 'off'},
      });
      assert.deepEqual(await disabled.codeActions(fileName, all), []);
    }
  );

  test(
    mode +
      ' requires positive destination evidence for modifiers and direct map calls',
    async (t) => {
      const text =
        prelude +
        markup(
          [
            '<input disabled=${flag} ?title=${"plain"}>',
            '<x-card is-active=${true} card-data=${ {count:2} }></x-card>',
            '<div .className=${classes({red:true})} title=${styleMap({color:"blue"})}></div>',
            '<input disabled=${maybe} ?type=${"bad"}>',
            '<input disabled="false" title=${true}>',
            '<x-card card-data=${ {count:"bad"} }></x-card>',
            '<x-card card-data=${ {count:2} } .details=${ {count:1} }></x-card>',
            '<div title=${classMap({})}></div><div title=${live(classes({}))}></div>',
            '<div title=${typed.classMap({})}></div><div title=${classes({}, {})}></div>',
            '<div title="x${classes({})}"></div><div title=${repeat([],listener)}></div>',
            '<div class="red" title=${classes({})}></div>',
          ].join('\n')
        );
      const {registry} = await project(t, text, mode);
      const session = createTemplateAnalysisSession(registry, {
        rules: {'no-incompatible-type-binding': 'off'},
      });
      const actions = await session.codeActions(fileName, {
        start: 0,
        end: text.length,
      });
      assert.deepEqual(
        actions.map((a) => [a.source, apply(text, a)]),
        [
          [
            'no-boolean-in-attribute-binding',
            text.replace(' disabled=', ' ?disabled='),
          ],
          ['no-invalid-boolean-binding', text.replace('?title=', 'title=')],
          [
            'no-boolean-in-attribute-binding',
            text.replace(' is-active=', ' ?is-active='),
          ],
          [
            'no-complex-attribute-binding',
            text.replace(' card-data=', ' .details='),
          ],
          [
            'no-invalid-directive-binding',
            text.replace('.className=', 'class='),
          ],
          [
            'no-invalid-directive-binding',
            text.replace('title=${styleMap', 'style=${styleMap'),
          ],
        ]
      );
    }
  );

  test(
    mode + ' verifies the write type behind an ordinary string conversion',
    async (t) => {
      const text =
        prelude +
        [
          'class Typed extends LitElement {',
          '  static properties = { count: {attribute:"total"}, uncertain: {attribute:"mixed"},',
          '    label: {attribute:"caption"}, optional: {}, impossible: {},',
          '    numericClass: {attribute:"class"}, looseStyle: {attribute:"style"} };',
          '  count = 0; uncertain: unknown; label = ""; optional?: string; impossible!: never;',
          '  numericClass = 0; looseStyle: any;',
          '}',
          'customElements.define("x-typed", Typed);',
          'declare const text: string;',
          markup(
            '<x-typed ?total=${text} ?mixed=${text} ?impossible=${text}></x-typed>'
          ),
          markup('<x-typed ?caption=${text} ?optional=${text}></x-typed>'),
          markup('<x-typed title=${classes({red:true})}></x-typed>'),
          markup('<x-typed title=${styleMap({color:"blue"})}></x-typed>'),
        ].join('\n');
      const {registry} = await project(t, text, mode);
      const session = createTemplateAnalysisSession(registry, {
        strict: true,
        rules: {
          'no-incompatible-type-binding': 'off',
          'no-incompatible-property-type': 'off',
        },
      });
      const result = await session.analyzeFile(fileName);
      assert.deepEqual(
        result.diagnostics.map(({range}) => text.slice(range.start, range.end)),
        [
          'total',
          'mixed',
          'impossible',
          'caption',
          'optional',
          'title',
          'title',
        ]
      );
      const actions = await session.codeActions(fileName, {
        start: 0,
        end: text.length,
      });
      assert.deepEqual(
        actions.map(({range}) => text.slice(range.start, range.end)),
        ['caption', 'optional']
      );
    }
  );

  test(
    mode + ' rejects overlapping native writes but keeps unrelated properties',
    async (t) => {
      const text =
        prelude +
        [
          'declare const text: string;',
          markup('<input disabld .disabled=${true}>'),
          markup('<input disabled=${true} .disabled=${false}>'),
          markup('<div ?title=${text} .title=${text}></div>'),
          markup('<input .disabeld=${false} disabled>'),
          markup('<input .disabeld=${false} ?disabled=${true}>'),
          markup('<div title=${classes({red:true})} .className=${text}></div>'),
          markup('<label .htmlFo=${text} for="other"></label>'),
          markup('<input formactoin="x" .formAction=${text}>'),
          'svg`<rect clas="red" .className=${text}></rect>`;',
          markup('<x-card ?title=${text} .title=${text}></x-card>'),
          markup('<input disabled=${true} .value=${text}>'),
          markup('<input disabld .title=${text}>'),
          markup('<div title=${classes({red:true})} .title=${text}></div>'),
        ].join('\n');
      const {registry} = await project(t, text, mode);
      const session = createTemplateAnalysisSession(registry, {
        strict: true,
        rules: {'no-incompatible-type-binding': 'off'},
      });
      const result = await session.analyzeFile(fileName);
      assert.deepEqual(
        result.diagnostics.map(({range}) => text.slice(range.start, range.end)),
        [
          'disabld',
          'disabled',
          'title',
          'disabeld',
          'disabeld',
          'title',
          'htmlFo',
          'formactoin',
          'clas',
          'title',
          'disabled',
          'disabld',
          'title',
        ]
      );
      const actions = await session.codeActions(fileName, {
        start: 0,
        end: text.length,
      });
      assert.deepEqual(
        actions.map(({range, edits}) => [range, edits[0].newText]),
        [
          [result.diagnostics.at(-3)?.range, '?'],
          [result.diagnostics.at(-2)?.range, 'disabled'],
          [result.diagnostics.at(-1)?.range, 'class'],
        ]
      );
    }
  );

  test(
    mode +
      ' rejects ambiguous, duplicate, recovered, protected and dynamic candidates',
    async (t) => {
      const text =
        prelude +
        [
          'const name=literal`x-crad`;',
          'staticHtml`<${name}></${name}>`;',
          'svg`<x-crad></x-crad>`;',
          ...[
            '<x-card .itemLame=${1} @my-event=${listener}></x-card>',
            '<x-card .itemCout=${1} .itemCount=${2}></x-card>',
            '<x-card .active=${true} ?is-activ=${true}></x-card>',
            '<x-card card-titel="OK" .titleText=${"other"}></x-card>',
            '<input disabld ?disabled=${true}>',
            '<input disabld disabled disabled>',
            '<x-card><div><span slot="headin"></span></div></x-card>',
            '<x-card><span slot="head${1}"></span></x-card>',
            '<x-card><span slot="headin" .slot=${"other"}></span></x-card>',
            '<x-crad></x-card>',
            '<x-crad></x-card></x-crad>',
            '<x-crad></x-${"card"}></x-crad>',
            '<x-crad><div></x-crad>',
            '<x-card @changde=${listener}></x-card>',
            '<x-crad>',
            '<x-crad></x-crad x>',
            '<x-crad></x-\\u0063rad>',
            '<x-\\u0063rad></x-crad>',
            '<x-crad></x-${"crad"}>',
            '<x-crad></X-CRAD>',
            '<div <x-crad></x-crad>',
            '<x-card .item\\u0043out=${1}></x-card>',
          ].map(markup),
        ].join('\n');
      const {registry} = await project(t, text, mode);
      const session = createTemplateAnalysisSession(registry, profile);
      const result = await session.analyzeFile(fileName);
      assert.ok(
        result.diagnostics.some(
          (d) => text.slice(d.range.start, d.range.end) === 'my-event'
        )
      );
      assert.deepEqual(
        await session.codeActions(fileName, {start: 0, end: text.length}),
        []
      );
    }
  );
}

test('spelling uses Unicode characters, positive scoped evidence and canonical case', async (t) => {
  const text =
    imports +
    markup(
      '<button @saved=${()=>{}} @open-a=${()=>{}} receivee="x"></button>' +
        '<input receivee="x"><x-card .titl=${"ok"}></x-card>'
    ) +
    '\nclass Card extends HTMLElement {}\ncustomElements.define("x-card", Card);';
  const {registry} = await project(t, text);
  const session = createTemplateAnalysisSession(registry, {
    ...profile,
    htmlData: [
      {
        tag: 'button',
        events: ['savedX', 'Saved', 'open-𐐀'],
        attributes: [{name: 'receive'}],
      },
    ],
  });
  const actions = await session.codeActions(fileName, {
    start: 0,
    end: text.length,
  });
  assert.deepEqual(
    actions.map((action) => action.edits[0].newText),
    ['Saved', 'open-𐐀', 'receive', 'title']
  );
});

test('even an empty selection rejects cancellation and supersession', async (t) => {
  const text = imports + markup('<input disabled=${false}>');
  const {registry} = await project(t, text);
  const session = createTemplateAnalysisSession(registry);
  await session.analyzeFile(fileName);
  const range = {start: 0, end: 0};
  await assert.rejects(
    session.codeActions(fileName, range, {signal: AbortSignal.abort()}),
    /aborted/i
  );
  const controller = new AbortController();
  const pending = session.codeActions(fileName, range, {
    signal: controller.signal,
  });
  controller.abort();
  await assert.rejects(pending, /aborted/i);
  const context = contextFor(registry);
  const read = context.read.bind(context);
  vi.spyOn(context, 'read').mockImplementationOnce(async (view, operation) => {
    const result = await read(view, operation);
    await (registry as LazyRegistrySession).enrich([]);
    return result;
  });

  await assert.rejects(session.codeActions(fileName, range), /superseded/);
  const all = {start: 0, end: text.length};
  assert.equal((await session.codeActions(fileName, all)).length, 1);
  await registry.update([
    {fileName, text: text.replace('disabled', '?disabled')},
  ]);
  assert.deepEqual(await session.codeActions(fileName, all), []);
});
