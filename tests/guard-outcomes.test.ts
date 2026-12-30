import assert from 'node:assert/strict';
import {dirname, join} from 'node:path';
import {test} from 'vitest';
import {isCallExpression, getTokenAtPosition} from 'typescript/ast';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../packages/analyzer-core/dist/index.js';
import {contextFor} from '../packages/analyzer-core/dist/project-context.js';
import {BindingContext} from '../packages/analyzer-core/dist/template/binding-context.js';
import {directiveExport} from '../packages/analyzer-core/dist/template/semantics/lit-exports.js';
import {
  currentDirectory,
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const header = [
  imports,
  "import {guard} from 'lit/directives/guard.js';",
  "import {ref} from 'lit/directives/ref.js';",
  'declare const flag: boolean;',
].join('\n');
const write = (value: string) =>
  markup('<input .value=${guard([], ' + value + ')}>');
const incompatible = 'no-incompatible-type-binding';
const placement = 'no-invalid-directive-binding';
const unsupported = 'unsupported-lit-binding-value';
const unavailable = 'binding-type-unavailable';

for (const mode of ['lazy', 'eager'] as const) {
  test(`${mode} directive identification skips unrelated library declarations`, async (t) => {
    const text = [header, write('()=>String(1)')].join('\n');
    const registry = await createRegistrySession({
      mode: 'standalone',
      eagerness: mode,
      currentDirectory,
      rootFiles: [fileName],
      files: [{fileName, text}],
      compilerOptions: {strict: true, skipLibCheck: true},
      collectTiming: true,
    });
    t.onTestFinished(() => registry.dispose());
    await registry.extractTaggedTemplates(fileName);
    const view = await registry.collect();
    await contextFor(registry).read(view, async (access) => {
      const source = await access.program.getSourceFile(fileName);
      assert.ok(source);
      const call = getTokenAtPosition(source, text.indexOf('String(1)')).parent;
      assert.ok(isCallExpression(call));
      const checks = new BindingContext(access, currentDirectory, fileName);
      await registry.resetTimingInfo();
      assert.equal(await directiveExport(checks, call), undefined);
      assert.equal(
        (await registry.getTimingInfo()).totals.sourceFilesFetched,
        0
      );
    });
  });

  test(`${mode} guards preserve children, aliases and the original part`, async (t) => {
    const source = [
      header,
      "import * as helpers from 'lit/directives/guard.js';",
      "import {remember as memo} from './barrel.js';",
      "const render = () => 'ok';",
      markup('<div>${memo([ref()], () => html`<b>hello</b>`)}</div>'),
      markup(
        '<div>${guard([], () => [1,2].map(n => html`<i>${n}</i>`))}</div>'
      ),
      markup('<p title=${guard([], render)}></p>'),
      markup(
        '<button ?disabled=${guard([],()=>flag)} @click=${guard([],()=>()=>{})}></button>'
      ),
      markup('<div ${guard([],()=>ref())}></div>'),
      write("() => 'ok'"),
      markup('<input .value=${helpers.guard([],()=>42)}>'),
      markup('<div>${memo([],()=>(ref()))}</div>'),
      markup('<button @click=${guard([],()=>1)}></button>'),
      markup('<input .value=${42}>'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'barrel.ts': "export {guard as remember} from 'lit/directives/guard.js';",
    });
    const result = await analyze();
    assert.deepEqual(result.codes, []);
    assert.deepEqual(result.ids, [
      incompatible,
      placement,
      'no-noncallable-event-binding',
      incompatible,
    ]);
    assert.deepEqual(result.names, [
      'value',
      'memo([],()=>(ref()))',
      'click',
      'value',
    ]);
    assert.equal(
      result.diagnostics[0].range.start,
      source.indexOf('value=${helpers')
    );
    const muted = await analyze({rules: {[placement]: 'off'}});
    assert.deepEqual(muted.ids, [
      incompatible,
      'no-noncallable-event-binding',
      incompatible,
    ]);
    assert.deepEqual(muted.issues, []);
  });

  for (const strictNullChecks of [true, false]) {
    test(`${mode} guard distinguishes widened sentinel returns with strictNullChecks=${strictNullChecks}`, async (t) => {
      const source = [
        header,
        "import {noChange as retain} from 'lit';",
        'declare const symbolOnly: symbol;',
        'const erased = noChange;',
        write('() => (retain)'),
        write('() => nothing'),
        write('() => nothing'),
        write('() => noChange'),
        write('(): number | typeof noChange => flag ? 42 : noChange'),
        write('(): symbol => noChange'),
        write('() => erased'),
        write('(): number | symbol => flag ? 42 : symbolOnly'),
        '{ const noChange = Symbol();',
        write('(): typeof noChange => noChange'),
        '}',
      ].join('\n');
      const {analyze} = await project(t, source, mode, {}, {strictNullChecks});
      const result = await analyze();
      assert.deepEqual(result.codes, Array(3).fill(unavailable));
      const names = [...source.matchAll(/\.value/g)].map((m) => m.index + 1);
      assert.deepEqual(
        result.issues.map((i) => i.range?.start),
        [names[5], names[6], names[7]]
      );
      assert.deepEqual(
        result.ids,
        Array(strictNullChecks ? 5 : 3).fill(incompatible)
      );
      assert.deepEqual(
        result.diagnostics.map((d) => d.range.start),
        [
          ...(strictNullChecks ? [names[1], names[2]] : []),
          names[4],
          names[7],
          names[8],
        ]
      );
    });
  }

  test(`${mode} erased, invalid and opaque guard outcomes remain incomplete`, async (t) => {
    const source = [
      header,
      "import type {DirectiveResult} from 'lit/directive.js';",
      'declare const unknownValue: unknown, anyValue: any, opaque: DirectiveResult;',
      'declare function overloaded(): string; declare function overloaded(): number;',
      'declare const tuple: [unknown[], () => number];',
      write('()=>unknownValue'),
      write('()=>anyValue'),
      write('()=>missing'),
      write('()=>{}'),
      write('async ()=>1'),
      markup('<input .value=${guard<unknown>([],()=>1)}>'),
      markup('<input .value=${guard<void>([],()=>1)}>'),
      write('()=>opaque'),
      write('overloaded'),
      markup('<input .value=${guard(...tuple)}>'),
      markup('<input .value=${guard(...[[]] as [unknown[]], () => 1)}>'),
      markup('<input .value=${guard([], (x:number)=>x)}>'),
      markup('<input .value=${guard([], null)}>'),
      markup('<input .value=${guard(1, ()=>1)}>'),
      markup('<input .value=${42}>'),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [incompatible]);
    assert.equal(
      result.diagnostics[0].range.start,
      source.lastIndexOf('value')
    );
    assert.equal(result.issues.length, 14);
    assert.ok(
      result.codes.every((c) => c === unavailable || c === unsupported)
    );
    assert.deepEqual(
      result.issues.map((i) => i.range?.start),
      [...source.matchAll(/\.value/g)].slice(0, -1).map((m) => m.index + 1)
    );
  });

  test(`${mode} lookalikes keep their own return types`, async (t) => {
    const source = [
      imports,
      'function guard(_v: unknown[],_f: ()=>string) {return 1;}',
      "declare const borrowed: typeof import('lit/directives/guard.js');",
      write("()=>'ok'"),
      markup('<input .value=${borrowed.guard([], ()=>42)}>'),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [incompatible]);
    assert.deepEqual(result.codes, [unsupported]);
  });

  test(`${mode} guarded promises leave independent failing writes visible`, async (t) => {
    const source = [
      header,
      write(
        "(): string | Promise<string> => flag ? 'ok' : Promise.resolve('ok')"
      ),
      write("(): number | Promise<string> => flag ? 1 : Promise.resolve('ok')"),
      markup('<input .value=${guard<number>([],()=>1)}>'),
      markup('<input .value=${guard([],()=>String(1))}>'),
      'declare function generic<T>(): T;',
      write('generic'),
    ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    const names = [...source.matchAll(/\.value/g)].map((m) => m.index + 1);
    assert.deepEqual(result.codes, [unavailable, unavailable, unsupported]);
    assert.deepEqual(result.ids, [incompatible, incompatible]);
    assert.deepEqual(
      result.diagnostics.map((d) => d.range.start),
      [names[1], names[2]]
    );
  });

  test(`${mode} only the module export can preserve a guarded property`, async (t) => {
    const source = [
      header,
      "import {fake} from 'lit-html/lit-html.js';",
      write('()=>fake.noChange'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/package.json':
        '{"name":"lit-html","type":"module","version":"3.1.0"}',
      'node_modules/lit-html/lit-html.d.ts':
        'export declare const noChange: unique symbol; export declare namespace fake { const noChange: unique symbol; }',
    });
    const result = await analyze();
    assert.deepEqual(result.ids, [incompatible]);
    assert.deepEqual(result.codes, []);
  });

  test(`${mode} exported sentinel names cannot override a conflicting owner`, async (t) => {
    const source = [
      header,
      "import {noChange as foreign} from 'lit-html/lit-html.js';",
      write('()=>foreign'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, {
      'node_modules/lit-html/package.json':
        '{"name":"unrelated-widget","type":"module","version":"1.0.0"}',
      'node_modules/lit-html/lit-html.d.ts':
        'export declare const noChange: unique symbol;',
    });
    const result = await analyze();
    assert.deepEqual(result.ids, [incompatible]);
    assert.deepEqual(result.codes, []);
  });

  test(`${mode} earlier non-generic guards require verified inline results and the original class`, async (t) => {
    const source = [
      imports,
      "import {guard} from 'lit-html/directives/guard.js';",
      "import {map} from 'lit/directives/map.js';",
      "import {reference} from './barrel.js';",
      'declare const data: unknown;',
      "const render = () => 'ok';",
      markup('<div>${guard(1, () => {return html`ok`;})}</div>'),
      markup('<div>${guard([], () => map([1], n => html`<i>${n}</i>`))}</div>'),
      markup('<input .value=${guard(data,()=>1)}>'),
      markup('<div>${guard([], () => reference())}</div>'),
      write('()=>data'),
      write('render'),
    ].join('\n');
    const contract = `
    import {Directive, DirectiveResult} from '../directive.js';
    declare class GuardDirective extends Directive {
      render(_value: unknown, f: () => unknown): unknown;
      update(part: unknown, args: [unknown, () => unknown]): unknown;
    }
    export declare const guard: (deps: unknown, f: () => unknown) => DirectiveResult<typeof GuardDirective>;
    export type {GuardDirective};
   `;
    const create = (text: string, owner = 'lit-html') =>
      project(t, source, mode, {
        'barrel.ts': "export {ref as reference} from 'lit/directives/ref.js';",
        'node_modules/lit-html/package.json': JSON.stringify({
          name: owner,
          type: 'module',
          version: '3.2.1',
        }),
        'node_modules/lit-html/directive.d.ts':
          'export interface DirectiveResult<C> {} export declare class Directive { update(part: unknown,args:unknown[]):unknown; }',
        'node_modules/lit-html/directives/guard.d.ts': text,
      });
    const {analyze} = await create(contract);
    const result = await analyze();
    assert.deepEqual(result.ids, [incompatible, placement]);
    assert.deepEqual(result.codes, [unavailable, unsupported]);
    const changed = [
      contract
        .replace('GuardDirective extends', 'GuardDirective<T> extends')
        .replace('typeof GuardDirective>', 'typeof GuardDirective<number>>'),
      contract.replace(
        'update(part: unknown, args: [unknown, () => unknown]): unknown;',
        ''
      ),
      contract.replace('render(_value: unknown', 'render(_value: string'),
      contract.replace('args: [unknown, () => unknown]', 'args: number'),
      contract.replace(
        'f: () => unknown): unknown;',
        'f: () => number): unknown;'
      ),
      contract.replace('deps: unknown,', 'deps: unknown[],'),
      contract.replace('unknown]): unknown', 'unknown]): string'),
      contract,
    ];
    for (const text of changed) {
      const other = await create(
        text,
        text === contract ? 'other' : 'lit-html'
      );
      const current = await other.analyze();
      assert.deepEqual(current.ids, []);
      assert.deepEqual(current.codes, Array(6).fill(unsupported));
      await other.registry.dispose();
    }
  });

  test(`${mode} guard verifies the generic declaration before a concrete number can mask edits`, async (t) => {
    const path = 'node_modules/lit-html/directives/guard.d.ts';
    const source = [
      imports,
      "import {guard} from 'lit-html/directives/guard.js';",
      write('()=>42'),
    ].join('\n');
    const contract = `
    import {DirectiveResult} from '../directive.js';
    import {noChange} from '../lit-html.js';
    declare class GuardDirective<T> {
      render(_value: unknown, f: () => T): T;
      update(_part: unknown, args: [unknown, () => T]): T | typeof noChange;
    }
    interface Guard { <T>(deps: unknown[], f: () => T): DirectiveResult<typeof GuardDirective<T>>; }
    export declare const guard: Guard;
    export type {GuardDirective};
  `;
    const create = (text: string) =>
      project(t, source, mode, {
        'node_modules/lit-html/package.json':
          '{"type":"module","name":"lit-html","version":"3.3.2"}',
        'node_modules/lit-html/lit-html.d.ts':
          'export declare const noChange: unique symbol; export declare namespace fake { const noChange: unique symbol; }',
        'node_modules/lit-html/directive.d.ts':
          'export interface DirectiveResult<C> {}',
        [path]: text,
      });
    const {registry} = await create(contract);
    const session = createTemplateAnalysisSession(registry);
    const initial = await session.analyzeFile(fileName);
    assert.deepEqual(
      initial.diagnostics.map((d) => d.source),
      [incompatible]
    );
    assert.deepEqual(initial.issues, []);
    for (const text of [
      contract.replace(
        'deps: unknown[], f: () => T',
        'deps: unknown[], f: () => number'
      ),
      contract.replace(
        'typeof GuardDirective<T>',
        'typeof GuardDirective<number>'
      ),
      contract.replace('): T;', '): number;'),
      contract.replace(
        'args: [unknown, () => T]',
        'args: [unknown, () => number]'
      ),
      contract.replace(
        'interface Guard {',
        'interface Guard { (deps: unknown, f: () => unknown): number; '
      ),
      contract.replace(
        '>; }',
        '>; (deps: unknown, f: () => unknown): number; }'
      ),
      contract.replace('f: () => T): T;', 'f: () => number): T;'),
      contract.replace('DirectiveResult<typeof GuardDirective<T>>', 'number'),
      contract
        .replace('import {noChange}', 'import {fake}')
        .replace('T | typeof noChange', 'T | typeof fake.noChange'),
      contract.replace('T | typeof noChange', 'number | typeof noChange'),
      contract.replace('T | typeof noChange', 'T | undefined'),
      contract.replace(
        "import {noChange} from '../lit-html.js';",
        'declare const noChange: unique symbol;'
      ),
      contract.replace('render(', 'setValue(x: string): void; render('),
      contract,
    ]) {
      await registry.update([{fileName: join(dirname(fileName), path), text}]);
      const current = await session.analyzeFile(fileName);
      const other = await create(text);
      const fresh = await other.analyze();
      await other.registry.dispose();
      assert.deepEqual(current.diagnostics, fresh.diagnostics);
      assert.deepEqual(current.issues, fresh.issues);
      assert.deepEqual(fresh.ids, text === contract ? [incompatible] : []);
      assert.deepEqual(fresh.codes, text === contract ? [] : [unsupported]);
    }
  });

  test(`${mode} guard returns follow a changed callback in the same session`, async (t) => {
    const source = [
      header,
      "import {read} from './read.js';",
      write('read'),
    ].join('\n');
    const create = (text: string) =>
      project(t, source, mode, {'read.d.ts': text});
    const valid = 'export declare const read: () => string;';
    const {registry} = await create(valid);
    const session = createTemplateAnalysisSession(registry);
    for (const type of ['string', 'unknown', 'number', 'string']) {
      const text = valid.replace('string', type);
      await registry.update([
        {fileName: join(dirname(fileName), 'read.d.ts'), text},
      ]);
      const current = await session.analyzeFile(fileName);
      const other = await create(text);
      const fresh = await other.analyze();
      await other.registry.dispose();
      assert.deepEqual(current.diagnostics, fresh.diagnostics);
      assert.deepEqual(current.issues, fresh.issues);
      assert.deepEqual(fresh.codes, type === 'unknown' ? [unavailable] : []);
      assert.deepEqual(fresh.ids, type === 'number' ? [incompatible] : []);
    }
  });
}
