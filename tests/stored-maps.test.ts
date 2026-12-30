import assert from 'node:assert/strict';
import {join} from 'node:path';
import {test} from 'vitest';
import {createTemplateAnalysisSession} from '../packages/analyzer-core/dist/index.js';
import {
  currentDirectory,
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const header = [
  imports,
  "import {classMap as classes} from 'lit/directives/class-map.js';",
  "import * as styles from 'lit/directives/style-map.js';",
].join('\n');
const placement = 'no-invalid-directive-binding';
const mismatch = 'no-incompatible-type-binding';
const unsupported = 'unsupported-lit-binding-value';

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' stored wrappers and dynamic uses stay local to each file',
    async (t) => {
      const text =
        header +
        '\nconst value=classes({});\n' +
        markup('<div title=${value}></div>');
      const {registry} = await project(t, text, mode, {
        'other.ts': text,
        'escaped.ts': text + '\neval("value");',
      });
      const session = createTemplateAnalysisSession(registry);
      const files = [
        fileName,
        join(currentDirectory, 'src/escaped.ts'),
        join(currentDirectory, 'src/other.ts'),
      ];
      for (const order of [files, files.toReversed()]) {
        const group = await session.analyzeFiles(order);
        assert.deepEqual(
          group.map((r) => r.diagnostics.map((d) => d.source)),
          [[placement], [], [placement]]
        );
        assert.deepEqual(
          group.map((r) => r.issues.map((i) => i.code)),
          [[], [unsupported], []]
        );
      }
    }
  );
  test(
    mode +
      ' applies stored maps at each receiving part without direct-call fixes',
    async (t) => {
      const text = [
        header,
        'class Field extends LitElement {static properties={class:{type:Number}};class=0}',
        'customElements.define("x-field",Field);',
        'interface Settings {eval:boolean}',
        'const list=(classes({active:true}));',
        'const rules=styles.styleMap({color:"blue"});',
        markup('😀<div class="button ${list}" style=${rules}></div>'),
        markup('<x-field class=${list}></x-field>'),
        markup('<div title=${list}></div>'),
        markup('<div class="${list}${1}"></div>'),
        markup('<div .style=${rules}></div>'),
        markup('<input .checked=${2}>'),
      ].join('\n');
      const {analyze, registry} = await project(t, text, mode);
      const result = await analyze();
      assert.deepEqual(result.codes, []);
      assert.deepEqual(result.ids, [
        mismatch,
        placement,
        placement,
        placement,
        mismatch,
      ]);
      assert.deepEqual(result.names, [
        'class',
        'title',
        'class',
        'style',
        'checked',
      ]);
      assert.equal(
        result.diagnostics[0].range.start,
        text.indexOf('class=${list}')
      );
      assert.equal(
        result.diagnostics[1].range.start,
        text.indexOf('title=${list}')
      );
      const muted = await analyze({rules: {[placement]: 'off'}});
      assert.deepEqual(muted.ids, [mismatch, mismatch]);
      assert.deepEqual(muted.codes, []);
      const actions = await createTemplateAnalysisSession(registry).codeActions(
        fileName,
        {start: 0, end: text.length}
      );
      assert.ok(!actions.some((a) => a.source === placement));
    }
  );

  test(
    mode + ' keeps local provenance separate for wrappers with identical types',
    async (t) => {
      const text = [
        header,
        'declare function custom(...args:unknown[]):unknown;',
        'declare function escape(x:unknown):void;',
        'declare function copy():ReturnType<typeof classes>;',
        'declare const foreign: typeof import("lit/directives/class-map.js");',
        'function valid(){const value=classes({});' +
          markup('<div class=${value}></div>') +
          '}',
        'function hidden(){const value=classes({});escape(value);' +
          markup('<div title=${value}></div>') +
          '}',
        'const a=classes({}); const obj={a};',
        'const b=classes({}); export {b as exported};',
        'const c=classes({}); custom`${c}`;',
        'let d=classes({});',
        'const e:ReturnType<typeof classes>=classes({});',
        'const f=copy();',
        'const g=foreign.classMap({});',
        'const h=classes({}) as ReturnType<typeof classes>;',
        'const i=classes({}); (i as any).x=1;',
        'const j=classes?.({});',
        'const k=classes(...[{}] as const);',
        'const l=classes({});const l=copy();',
        'const m=classes({}); const alias=m;',
        'const n=styles?.styleMap({});',
        ...Array.from('abcdefghijklmn', (x) =>
          markup('<div title=${' + x + '}></div>')
        ),
        markup('<input .checked=${2}>'),
      ].join('\n');
      const {analyze} = await project(t, text, mode);
      for (const htmlTemplateTags of [[], ['custom']]) {
        const {codes, ids} = await analyze({htmlTemplateTags});
        assert.deepEqual(ids, [mismatch]);
        assert.deepEqual(
          codes,
          Array(15 + htmlTemplateTags.length).fill(unsupported)
        );
      }
    }
  );

  test(
    mode + ' invalidates stored proofs when a use or initializer changes',
    async (t) => {
      const original = [
        header,
        'const list=classes({});',
        markup('<div title=${list}></div>'),
      ].join('\n');
      const {registry} = await project(t, original, mode);
      const session = createTemplateAnalysisSession(registry);
      const initial = await session.analyzeFile(fileName);
      assert.deepEqual(
        initial.diagnostics.map((d) => d.source),
        [placement]
      );
      for (const [text, code] of [
        [original + '\nexport {list};', unsupported],
        [original + `\n(eval)('list.x = 1');`, unsupported],
        [
          original.replace('class-map.js', 'missing.js'),
          'binding-type-unavailable',
        ],
        [original.replace('classes({})', 'styles.styleMap({})'), undefined],
        [original, undefined],
      ] as const) {
        await registry.update([{fileName, text}]);
        const next = await session.analyzeFile(fileName);
        const fresh = await (await project(t, text, mode)).analyze();
        assert.deepEqual(next.diagnostics, fresh.diagnostics);
        assert.deepEqual(next.issues, fresh.issues);
        assert.deepEqual(
          next.issues.map((i) => i.code),
          code ? [code] : []
        );
        assert.deepEqual(
          next.diagnostics.map((d) => d.source),
          code ? [] : [placement]
        );
      }
    }
  );

  test(
    mode +
      ' a changed map declaration cannot reuse the previous method contract',
    async (t) => {
      const path = 'node_modules/lit-html/directives/class-map.d.ts';
      const source = [
        "import {html} from 'lit-html';",
        "import {classMap} from 'lit-html/directives/class-map.js';",
        'const value=classMap({});',
        markup('<div title=${value}></div>'),
      ].join('\n');
      const contract = `
      import {DirectiveResult} from '../directive.js';
      import {noChange} from '../lit-html.js';
      declare class ClassMapDirective {
        render(value:object):string;
        update(part: unknown, args:[object]):string|typeof noChange;
      }
      export declare const classMap:(value:object)=>DirectiveResult<typeof ClassMapDirective>;
      export type {ClassMapDirective};`;
      const create = (definition: string) =>
        project(t, source, mode, {
          'node_modules/lit-html/package.json':
            '{"type":"module","name":"lit-html","version":"3.3.2"}',
          'node_modules/lit-html/index.d.ts':
            'export declare function html(parts:TemplateStringsArray,...values:unknown[]):unknown;',
          'node_modules/lit-html/lit-html.d.ts':
            'export declare const noChange:unique symbol;',
          'node_modules/lit-html/other/node_modules/lit-html/package.json':
            '{"type":"module","name":"lit-html","version":"3.3.1"}',
          'node_modules/lit-html/other/node_modules/lit-html/lit-html.d.ts':
            'export declare const noChange:unique symbol;',
          'node_modules/lit-html/directive.d.ts':
            'export interface DirectiveResult<C> {}',
          [path]: definition,
        });
      const {registry} = await create(contract);
      const session = createTemplateAnalysisSession(registry);
      const first = await session.analyzeFile(fileName);
      assert.deepEqual(
        first.diagnostics.map((d) => d.source),
        [placement]
      );
      for (const text of [
        contract.replace('classMap:(value:object)', 'classMap:<T>(value:T)'),
        ...['Missing', 'unknown', 'any', 'number'].map((type) =>
          contract.replace(
            'classMap:(value:object)',
            'classMap:(value:' + type + ')'
          )
        ),
        contract.replace('):string;', '):number;'),
        contract.replace('render(value:object)', 'render(value:number)'),
        contract.replace('args:[object]', 'args:[string]'),
        contract.replace('string|typeof noChange', 'number'),
        contract.replace('string|typeof noChange', 'Missing'),
        contract.replace(
          '../lit-html.js',
          '../other/node_modules/lit-html/lit-html.js'
        ),
        contract.replace(
          "import {noChange} from '../lit-html.js';",
          'declare const noChange: unique symbol;'
        ),
        contract.replace(
          'render(value',
          'setValue(value:unknown):void;render(value'
        ),
        contract,
      ]) {
        await registry.update([
          {fileName: join(currentDirectory, 'src', path), text},
        ]);
        const current = await session.analyzeFile(fileName);
        const fresh = await (await create(text)).analyze();
        assert.deepEqual(current.diagnostics, fresh.diagnostics);
        assert.deepEqual(current.issues, fresh.issues);
        assert.deepEqual(
          current.diagnostics.map((d) => d.source),
          text === contract ? [placement] : []
        );
        assert.deepEqual(
          current.issues.map((i) => i.code),
          text === contract ? [] : [unsupported]
        );
      }
    }
  );
}
