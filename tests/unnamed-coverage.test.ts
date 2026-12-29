import assert from 'node:assert/strict';
import {symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../packages/analyzer-core/dist/index.js';
import {
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';
import {createTestProject} from './project-builder.js';

const missing = 'binding-type-unavailable';
const opaque = 'unsupported-lit-binding-value';
const mismatch = 'no-incompatible-type-binding';

for (const eagerness of ['lazy', 'eager'] as const) {
  test(
    eagerness + ' descriptions identify the original unnamed part',
    async (t) => {
      const source =
        imports +
        [
          "import {Directive, directive as make, type DirectiveResult} from 'lit/directive.js';",
          'declare const flag:boolean, value:unknown, mystery:DirectiveResult, alternative:DirectiveResult | number;',
          'class Track extends Directive {render():typeof noChange{return noChange;}}',
          'const track=make(Track);',
          markup(
            '😀<div ${track()} ${value} ${flag ? mystery : track()} ${alternative}>${value}</div>'
          ),
          markup('${value}'),
          markup('<x-__ts7_lit_0__ ${value}></x-__ts7_lit_0__>'),
        ].join('\n');
      const {analyze} = await project(t, source, eagerness);
      const result = await analyze();
      assert.deepEqual(result.ids, [mismatch]);
      assert.deepEqual(result.names, ['alternative']);
      assert.deepEqual(
        result.issues.map(({code, message, range}) => [
          code,
          message,
          range && source.slice(range.start, range.end),
        ]),
        [
          [missing, 'Cannot establish element semantics on <div>.', 'value'],
          [
            opaque,
            'Cannot establish element semantics on <div>.',
            'flag ? mystery : track()',
          ],
          [
            opaque,
            'Cannot establish element semantics on <div>.',
            'alternative',
          ],
          [missing, "Cannot establish child semantics for 'div'.", 'value'],
          [
            missing,
            'Cannot establish child semantics at the template root.',
            'value',
          ],
          [
            missing,
            'Cannot establish element semantics on <x-__ts7_lit_0__>.',
            'value',
          ],
        ]
      );
    }
  );

  test(
    eagerness + ' effective outputs recover after repairing a transitive type',
    async (t) => {
      const {root, write} = createTestProject(t.onTestFinished);
      write('package.json', '{"type":"module"}');
      const configFileName = write(
        'tsconfig.json',
        JSON.stringify({
          compilerOptions: {
            strict: true,
            skipLibCheck: true,
            module: 'NodeNext',
            target: 'ES2022',
          },
          files: ['use.ts'],
        })
      );
      write(
        'node_modules/track/package.json',
        '{"name":"track","type":"module","types":"./index.d.ts"}'
      );
      symlinkSync(
        join(import.meta.dirname, 'fixtures/reference/node_modules/lit'),
        join(root, 'node_modules/lit'),
        'dir'
      );
      write(
        'node_modules/track/index.d.ts',
        `
      import {Directive, type DirectiveResult} from 'lit/directive.js';
      import {noChange} from 'lit';
      import type {Missing} from './missing.js';
      declare class Render extends Directive {render():Missing;}
      declare class Update extends Directive {render():typeof noChange;update():Missing;}
      export declare function track():DirectiveResult<typeof Render>;
      export declare function refresh():DirectiveResult<typeof Update>;
    `
      );
      const source =
        imports +
        [
          "import {track,refresh as update} from 'track';",
          "import type {DirectiveResult} from 'lit/directive.js';",
          'declare const mystery:DirectiveResult;',
          markup('😀<div ${track()} ${update()} ${mystery} ${42}></div>'),
        ].join('\n');
      const file = write('use.ts', source);
      async function open() {
        const registry = await createRegistrySession({
          mode: 'consumer',
          configFileName,
          eagerness,
        });
        t.onTestFinished(() => registry.dispose());
        const session = createTemplateAnalysisSession(registry);
        return {
          registry,
          async check() {
            const result = await session.analyzeFile(file);
            assert.deepEqual(
              result.diagnostics.map(({source: id, range}) => [
                id,
                source.slice(range.start, range.end),
              ]),
              [[mismatch, '42']]
            );
            return result.issues.map(({code, range}) => [
              code,
              range && source.slice(range.start, range.end),
            ]);
          },
        };
      }
      const {check, registry} = await open();
      assert.deepEqual(await check(), [
        [missing, 'track()'],
        [missing, 'update()'],
        [opaque, 'mystery'],
      ]);
      const text =
        "import {noChange} from 'lit'; export type Missing=typeof noChange;";
      const fileName = write('node_modules/track/missing.d.ts', text);
      await registry.update([{fileName, text}]);
      assert.deepEqual(await check(), [[opaque, 'mystery']]);
      assert.deepEqual(await (await open()).check(), await check());
    }
  );
}

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode +
      ' static owners, interpolated tags and missing expressions retain source positions',
    async (t) => {
      const source =
        imports +
        [
          "import {html as view,literal} from 'lit/static-html.js';",
          "import type {DirectiveResult} from 'lit/directive.js';",
          'declare const opaque:DirectiveResult, suffix:string;',
          'const owner=literal`div`;',
          'view`<${owner} ${opaque}>${opaque}</${owner}>`;',
          markup(
            '😀<x-${suffix}-tail ${invalidElement}>${invalidChild}</x-${suffix}-tail>'
          ),
          markup('${invalidRoot}'),
          markup('<input .value=${invalidProperty} title=${invalidTitle}>'),
        ].join('\n');
      const {analyze} = await project(t, source, mode);
      const {issues} = await analyze();
      const expected = [
        [opaque, 'Cannot establish element semantics on <div>.', 'opaque'],
        [opaque, "Cannot establish child semantics for 'div'.", 'opaque'],
        [
          missing,
          'Cannot establish element semantics for this expression.',
          'invalidElement',
        ],
        [
          missing,
          'Cannot establish child semantics for this expression.',
          'invalidChild',
        ],
        [
          missing,
          'Cannot establish child semantics at the template root.',
          'invalidRoot',
        ],
        [missing, "Cannot establish property semantics for 'value'.", '.value'],
        [
          missing,
          "Cannot establish attribute semantics for 'title'.",
          'title=',
        ],
      ];
      let offset = source.indexOf('view`');
      assert.deepEqual(
        issues.map(({code, message, range}) => [code, message, range]),
        expected.map(([code, message, token]) => {
          const start =
            source.indexOf(token, offset) + (token.startsWith('.') ? 1 : 0);
          assert.ok(start >= offset);
          offset = start + token.replace(/[.=]/g, '').length;
          return [code, message, {start, end: offset}];
        })
      );
    }
  );
}
