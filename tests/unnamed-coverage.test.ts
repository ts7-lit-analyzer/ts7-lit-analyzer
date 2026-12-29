import assert from 'node:assert/strict';
import {symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../packages/analyzer-core/dist/index.js';
import {
  fileName,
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

  test(`${eagerness} conditional element references need evidence for each arm`, async (t) => {
    const nullable = 'flag ? bind() : null';
    const unsupported = [
      'flag ? other() : nothing',
      'flag ? bind() : maybe',
      'flag ? bind(...args) : nothing',
      'flag ? bind() : hidden',
      'flag ? clear() : bind()',
      'flag ? bind() : copied',
      'flag ? foreign : bind()',
      nullable,
      'true ? bind() : 42',
      'false ? 42 : bind()',
    ];
    const bad = ['flag ? bind() : 42', 'flag ? 0 : bind()'];
    const unavailable = 'flag ? value : bind()';
    const source = [
      imports,
      "import {ref as bind, createRef} from 'lit/directives/ref.js';",
      "import {nothing as empty} from 'lit';",
      "import {nothing as copied} from './node_modules/lit-html/unrelated/index.js';",
      'const hidden:symbol=nothing;function clear():symbol{return noChange;}',
      'declare const flag:boolean, value:unknown, args:[], foreign:unique symbol;',
      'declare function other():ReturnType<typeof bind>;',
      'declare const maybe: ReturnType<typeof bind> | typeof nothing;',
      'const handle=createRef();',
      ...[
        'flag ? bind(handle) : nothing',
        '(flag ? (empty) : (bind()))',
        'flag ? noChange : bind(handle)',
        'flag ? bind() : noChange',
        ...unsupported,
        ...bad,
        unavailable,
        '42',
      ].map((expression) => markup('😀<div ${' + expression + '}></div>')),
    ].join('\n');
    const {analyze} = await project(t, source, eagerness, {
      'node_modules/lit-html/unrelated/index.d.ts':
        'export declare const nothing:unique symbol;',
    });
    for (const level of ['error', 'off'] as const) {
      const result = await analyze({
        rules: {[mismatch]: level, 'no-invalid-directive-binding': level},
      });
      assert.deepEqual(
        result.names,
        level === 'error' ? [nullable, ...bad, '42'] : []
      );
      assert.deepEqual(
        result.issues.map(({code, range}) => [code, range]),
        [...unsupported, unavailable].map((expression) => {
          const start = source.indexOf(expression);
          return [
            expression === unavailable ? missing : opaque,
            {start, end: start + expression.length},
          ];
        })
      );
    }
  });

  test(`${eagerness} an altered ref result preserves the ordinary type error`, async (t) => {
    const expression = 'flag ? ref(1) : nothing';
    const source = [
      imports,
      "import {ref} from 'lit-html/directives/ref.js';",
      'declare const flag:boolean;',
      markup('😀<div ${' + expression + '}></div>'),
    ].join('\n');
    const {analyze} = await project(t, source, eagerness, {
      'node_modules/lit-html/package.json':
        '{"name":"lit-html","type":"module","version":"3.3.3"}',
      'node_modules/lit-html/directives/ref.d.ts':
        'export declare const ref:(arg:unknown)=>number;',
    });
    const result = await analyze();
    assert.deepEqual(result.ids, [mismatch]);
    assert.deepEqual(result.names, [expression]);
    assert.deepEqual(result.codes, []);
  });

  test(`${eagerness} replacing the callee loses and recovers conditional evidence`, async (t) => {
    const source =
      imports +
      "import {ref} from 'lit/directives/ref.js';\n" +
      'declare function other():ReturnType<typeof ref>;declare const flag:boolean;\n' +
      markup('<div ${flag ? ref() : nothing}></div>');
    const {registry, analyze} = await project(t, source, eagerness);
    assert.deepEqual((await analyze()).codes, []);
    for (const text of [source.replace('ref()', 'other()'), source]) {
      await registry.update([{fileName, text}]);
      const updated = await analyze();
      const fresh = await (await project(t, text, eagerness)).analyze();
      assert.deepEqual(updated.issues, fresh.issues);
      assert.deepEqual(updated.diagnostics, []);
      assert.deepEqual(updated.codes, text === source ? [] : [opaque]);
    }
  });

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
