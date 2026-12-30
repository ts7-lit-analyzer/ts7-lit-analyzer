import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {
  existsSync,
  mkdirSync,
  renameSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
  unlinkSync,
} from 'node:fs';
import {test, type TestContext} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../packages/analyzer-core/dist/index.js';
import {createTestProject} from './project-builder.js';

const factory = `
import {LitElement} from 'lit';
import {property} from 'lit/decorators.js';
type Ctor<T> = new (...args: any[]) => T;
export declare abstract class Surface {label?:string}
export function withLabel<T extends Ctor<LitElement>>(Base:T) {
  class Added extends Base { @property({type:String}) label?:string; }
  return Added as Ctor<Surface> & T;
}
`;
const component = `
import {LitElement} from 'lit';
import {withLabel} from './mixin.js';
export class Field extends withLabel(LitElement) {}
customElements.define('x-field',Field);
declare global { interface HTMLElementTagNameMap {'x-field':Field} }
`;
const uses = [
  'html`<x-field label="OK"></x-field>`;',
  'html`😀<x-field label=${{bad:1}}></x-field>`;',
  'html`<x-field .label=${{bad:1}}></x-field>`;',
].join('\n');
const complex = 'no-complex-attribute-binding';
const mismatch = 'no-incompatible-type-binding';

function fixture(
  t: TestContext,
  installed: boolean,
  mixin = factory,
  entry = component,
  body = uses,
  modules: Record<string, string> = {}
) {
  const {root, write} = createTestProject(t.onTestFinished);
  const pkg = join(root, 'node_modules/fields');
  const app = join(root, 'app');
  const options = {
    strict: true,
    target: 'ES2022',
    module: 'NodeNext',
    skipLibCheck: true,
    experimentalDecorators: true,
    useDefineForClassFields: false,
  };
  write('package.json', '{"type":"module"}');
  write(
    'node_modules/fields/package.json',
    '{"name":"fields","type":"module","main":"./index.js","types":"./index.d.ts"}'
  );
  symlinkSync(
    join(import.meta.dirname, 'fixtures/reference/node_modules/lit'),
    join(root, 'node_modules/lit'),
    'dir'
  );
  const dir = installed ? 'lib' : 'app';
  write(dir + '/mixin.ts', mixin);
  write(dir + '/index.ts', entry);
  for (const [path, code] of Object.entries(modules))
    write(dir + '/' + path, code);
  if (installed) {
    write(
      'lib/tsconfig.json',
      JSON.stringify({
        compilerOptions: {...options, declaration: true, outDir: pkg},
      })
    );
    execFileSync(
      process.execPath,
      [join(import.meta.dirname, '../node_modules/typescript/bin/tsc')],
      {cwd: join(root, 'lib'), stdio: 'inherit'}
    );
  }
  const configFileName = write(
    'app/tsconfig.json',
    JSON.stringify({compilerOptions: options})
  );
  const text =
    "import {html} from 'lit';\nimport '" +
    (installed ? 'fields' : './index.js') +
    "';\n" +
    body;
  const file = write('app/use.ts', text);
  async function open(
    eagerness: 'lazy' | 'eager',
    allowRead?: (name: string) => boolean
  ) {
    const work = {reads: 0, parses: 0};
    const registry = await createRegistrySession({
      mode: 'consumer',
      configFileName,
      eagerness,
      metadata: {
        ...(allowRead && {allowRead}),
        observe(event) {
          work[event]++;
        },
      },
    });
    t.onTestFinished(() => registry.dispose());
    const session = createTemplateAnalysisSession(registry);
    const check = async () => {
      const result = await session.analyzeFile(file);
      const record = registry.current()?.byTagName('x-field');
      assert.ok(record);
      return {
        record,
        result,
        ids: result.diagnostics.map((item) => item.source),
        codes: result.issues.map((item) => item.code),
      };
    };
    return {check, registry, session, work};
  }
  async function fresh(eagerness: 'eager' | 'lazy') {
    const {check, registry} = await open(eagerness);
    try {
      return await check();
    } finally {
      await registry.dispose();
    }
  }
  return {
    fresh,
    app,
    file,
    text,
    open,
    helper: installed ? join(pkg, 'mixin.js') : join(app, 'mixin.ts'),
  };
}

for (const installed of [false, true]) {
  const form = installed ? 'installed' : 'source';
  test(
    form +
      ' mixin uses the effective field and keeps independent property checks',
    async (t) => {
      const {open, text, helper} = fixture(t, installed);
      for (const mode of ['lazy', 'eager'] as const) {
        const {check, registry} = await open(mode);
        const {record, result, ids, codes} = await check();
        assert.deepEqual(codes, []);
        assert.deepEqual(ids, [complex, mismatch]);
        assert.deepEqual(
          result.diagnostics.map(({range}) =>
            text.slice(range.start, range.end)
          ),
          ['label', 'label']
        );
        const config = record.memberConfigurations?.find(
          (c) => c.memberName === 'label'
        );
        assert.ok(
          config?.owner && config.owner !== record.declarationEvidence.id
        );
        assert.match(
          record.members.find((m) => m.memberName === 'label')!.declaration.id,
          /#Surface\.label$/
        );
        assert.equal(!!config.supplemental, installed);
        if (installed) {
          assert.equal(registry.isProjectSourceFile(helper), false);
        }
        const id = record.declarationEvidence.id;
        const read = await registry.memberType(id, 'label');
        const write = await registry.memberWriteType(id, 'label');
        assert.ok(read && write);
        assert.ok(await registry.isAssignable(read.reference, write.reference));
        assert.equal(
          await registry.getTypeText(write.reference),
          'string | undefined'
        );
      }
    }
  );
}

for (const installed of [false, true]) {
  const form = installed ? 'installed' : 'source';
  test(
    form + ' scopes repeated class names and aliases to their own factories',
    async (t) => {
      const mixin =
        factory.replace('type:String', "type:String,attribute:'a-label'") +
        factory
          .slice(factory.indexOf('export declare'))
          .replaceAll('Surface', 'Note')
          .replaceAll('label', 'note')
          .replace('withLabel', 'withNote')
          .replace('type:String', "type:String,attribute:'b-note'");
      const entry = component
        .replace('{withLabel}', '{withLabel,withNote}')
        .replace('withLabel(LitElement)', 'withNote(withLabel(LitElement))')
        .replace(
          'export class Field',
          "import {property} from 'lit/decorators.js'; export class Field"
        )
        .replace(') {}', ") { @property({attribute:'z-own'}) local=''; }");
      const html =
        'html`<x-field ></x-field><x-field a-label=${{}} b-note=${{}} z-own=${{}}></x-field>`;';
      const {open, text, file} = fixture(t, installed, mixin, entry, html);
      for (const mode of ['lazy', 'eager'] as const) {
        const {check, session} = await open(mode);
        const {ids, record, codes} = await check();
        assert.deepEqual(codes, []);
        assert.deepEqual(ids, [complex, complex, complex]);
        const owners = record.memberConfigurations?.map(
          (item) =>
            item.owner ??
            record.bindingEvidence?.find(
              (binding) => binding.memberName === item.memberName
            )?.owner
        );
        assert.equal(new Set(owners).size, 3);
        const items = await session.complete(
          file,
          text.indexOf(' ></x-field>') + 1
        );
        const names = items
          .map((item) => item.label)
          .filter((name) => ['a-label', 'b-note', 'z-own'].includes(name));
        assert.deepEqual(names, ['z-own', 'a-label', 'b-note']);
      }
    }
  );

  test(
    form +
      ' refreshes changed and restored evidence without rewriting previous views',
    async (t) => {
      const {file, text, open, helper} = fixture(t, installed);
      const original = readFileSync(helper, 'utf8');
      const changed = original.replace(
        /type:\s*String/,
        "type:String,attribute:'caption'"
      );
      for (const mode of ['lazy', 'eager'] as const) {
        const {check, registry, work} = await open(mode);
        const {record} = await check();
        const parses = work.parses;
        await registry.update([{fileName: file, text: text + '\n'}]);
        assert.deepEqual((await check()).ids, [complex, mismatch]);
        assert.equal(work.parses, parses);
        for (const value of installed
          ? [changed, undefined, original]
          : [changed, original]) {
          if (value === undefined) {
            unlinkSync(helper);
          } else {
            writeFileSync(helper, value);
          }
          await registry.update(
            installed ? [] : [{fileName: helper, text: value!}]
          );
          const actual = await check();
          const fresh = await (await open(mode)).check();
          assert.deepEqual(actual.ids, fresh.ids);
          assert.deepEqual(actual.codes, fresh.codes);
          assert.deepEqual(
            actual.record.declaration.attributes,
            fresh.record.declaration.attributes
          );
          assert.deepEqual(
            actual.ids,
            value === original ? [complex, mismatch] : [mismatch]
          );
          assert.equal(record.declaration.attributes?.[0]?.name, 'label');
        }
      }
    }
  );

  test(
    form +
      ' applies receiver overrides without changing other users of a factory',
    async (t) => {
      const derived = (name: string, tag: string, option: string) => `
      export class ${name} extends withLabel(LitElement) {
        @property({type:String,attribute:${option}}) override label?:string;
      }
      customElements.define('${tag}',${name});
      declare global {interface HTMLElementTagNameMap {'${tag}':${name}}}
    `;
      const entry =
        component +
        "import {property} from 'lit/decorators.js';" +
        derived('Other', 'x-other', "'caption'") +
        derived('Hidden', 'x-hidden', 'false');
      const {open, helper} = fixture(
        t,
        installed,
        factory,
        entry,
        uses +
          'html`<x-other label="x" caption=${{}}></x-other><x-hidden label="x"></x-hidden>`;'
      );
      for (const mode of ['lazy', 'eager'] as const) {
        const {check, registry} = await open(mode);
        const names = (tag: string) =>
          registry
            .current()
            ?.byTagName(tag)
            ?.declaration.attributes?.map((a) => a.name) ?? [];
        const first = await check();
        assert.deepEqual(first.ids, [complex, mismatch, complex]);
        assert.deepEqual(names('x-field'), ['label']);
        assert.deepEqual(names('x-other'), ['caption']);
        assert.deepEqual(names('x-hidden'), []);
        if (installed) {
          const original = readFileSync(helper, 'utf8');
          unlinkSync(helper);
          await registry.update([]);
          assert.deepEqual((await check()).ids, [mismatch, complex]);
          assert.deepEqual(names('x-field'), []);
          assert.deepEqual(names('x-other'), ['caption']);
          writeFileSync(helper, original);
        }
      }
    }
  );
}

test('mismatched and ambiguous installed implementations cannot claim fields', async (t) => {
  const {open, helper} = fixture(t, true);
  const original = readFileSync(helper, 'utf8');
  for (const edited of [
    original.replace('return Added;', 'if(Base) return Base; return Added;'),
    original.replace('extends Base', 'extends HTMLElement'),
    original.replace('function withLabel', 'function unrelated'),
    original.replace('class Added', 'const __decorate=()=>{}; class Added'),
    original.replace('property({', 'other({'),
    original + '\nif(true) withLabel = Base => Base;',
    original.replace(
      'return Added;',
      "unknown([], Added.prototype,'other');return Added;"
    ),
  ]) {
    assert.notEqual(edited, original);
    writeFileSync(helper, edited);
    const {ids, codes} = await (await open('lazy')).check();
    assert.deepEqual(ids, [mismatch]);
    assert.ok(codes.includes('unknown-template-member'));
  }
});

for (const installed of [false, true]) {
  const form = installed ? 'installed' : 'source';
  test(form + ' forwards evidence through a named base', async (t) => {
    const entry = component.replace(
      'export class Field extends withLabel(LitElement) {}',
      'export class Parent extends withLabel(LitElement) {} export class Field extends Parent {}'
    );
    const {open} = fixture(t, installed, factory, entry);
    for (const mode of ['lazy', 'eager'] as const) {
      const {ids, codes} = await (await open(mode)).check();
      assert.deepEqual(ids, [complex, mismatch]);
      assert.deepEqual(codes, []);
    }
  });

  test(form + ' honors static overrides and attribute disabling', async (t) => {
    const entry = component.replace(
      ') {}',
      ') { static get properties(){return {label:{attribute:false as const}}} }'
    );
    const {open} = fixture(t, installed, factory, entry);
    const {ids, record} = await (await open('lazy')).check();
    assert.deepEqual(ids, [mismatch]);
    assert.ok(!record.declaration.attributes?.length);
  });

  test(
    form + ' confines conflicting aliases to the fields involved',
    async (t) => {
      const mixin = factory
        .replace(
          'label?:string}',
          'label?:string;note?:string;visible?:string}'
        )
        .replace(
          '@property({type:String}) label?:string;',
          `
      @property({attribute:'caption'}) label?:string;
      @property({attribute:'caption'}) note?:string;
      @property() visible?:string;`
        );
      const {open} = fixture(
        t,
        installed,
        mixin,
        component,
        'html`<x-field caption=${{}} visible=${{}}></x-field>`;'
      );
      const {ids, codes, record} = await (await open('lazy')).check();
      assert.deepEqual(ids, [complex]);
      assert.deepEqual(codes, ['unknown-template-member']);
      assert.ok(record.analysis.issues.length);
      assert.deepEqual(
        record.declaration.attributes?.map((a) => a.name),
        ['visible']
      );
    }
  );
}

test('ambiguous source factory bodies cannot donate attributes', async (t) => {
  for (const edited of [
    factory.replace('return Added', 'if (Base) return Base; return Added'),
    factory.replace('extends Base', 'extends HTMLElement'),
    factory.replace('class Added', '@replace class Added'),
    factory + '\nif(true) withLabel=Base=>Base;',
    factory.replace('type:String', 'attribute:false'),
  ]) {
    const {open} = fixture(t, false, edited);
    const {record} = await (await open('eager')).check();
    assert.ok(
      !record.declaration.attributes?.some((item) => item.name === 'label')
    );
  }
});

test('installed surface identity follows augmentation and repair', async (t) => {
  const {open, text, file} = fixture(t, true);
  const added =
    "\ndeclare module 'fields/mixin.js' {interface Surface {label?:string}}";
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const initial = await check();
    for (const suffix of [added, '']) {
      writeFileSync(file, text + suffix);
      await registry.update([{fileName: file, text: text + suffix}]);
      const next = await check();
      const fresh = await (await open(mode)).check();
      assert.deepEqual(
        next.record.declaration.attributes,
        fresh.record.declaration.attributes
      );
      assert.deepEqual(next.ids, suffix ? [mismatch] : initial.ids);
    }
  }
});

test('a different declaration with the same shape cannot supply an attribute', async (t) => {
  const {open, helper} = fixture(t, true);
  const file = join(helper, '../index.d.ts');
  const original = readFileSync(file, 'utf8');
  const declaration =
    original.replace('import("./mixin.js").Surface', 'Copy') +
    '\ndeclare class Copy {label?:string}';
  assert.ok(declaration.includes('=> Copy'));
  writeFileSync(file, declaration);
  const {ids, codes} = await (await open('lazy')).check();
  assert.deepEqual(ids, [mismatch]);
  assert.ok(codes.includes('unknown-template-member'));
});

const nested = `
import {LitElement} from 'lit';
import {property} from 'lit/decorators.js';
type Ctor<T> = new (...args: any[]) => T;
function first<T extends Ctor<LitElement>>(Base:T) {
  class A extends Base { a = 1; }
  return A as Ctor<{a:number}> & T;
}
function second<T extends Ctor<LitElement>>(Base:T) {
  class B extends Base { b = 2; }
  return B as Ctor<{b:number}> & T;
}
export class Field extends second(first(LitElement)) {
  @property({type:Boolean}) checked = false;
}
customElements.define('x-field',Field);
declare global { interface HTMLElementTagNameMap {'x-field':Field} }
`;
const toggles = [
  'html`<x-field ?checked=${true}></x-field>`;',
  'html`😀<x-field ?checked=${"bad"}></x-field>`;',
  'html`<x-field .checked=${"bad"}></x-field>`;',
].join('\n');

for (const form of ['source', 'single', 'nested'] as const) {
  test(
    form + ' mixins preserve a component’s own Boolean decorator',
    async (t) => {
      const {open, text} = fixture(
        t,
        form !== 'source',
        '',
        form === 'single'
          ? nested.replace('second(first(LitElement))', 'first(LitElement)')
          : nested,
        toggles
      );
      for (const mode of ['lazy', 'eager'] as const) {
        const {record, result, ids, codes} = await (await open(mode)).check();
        assert.deepEqual(codes, []);
        assert.deepEqual(ids, [mismatch, mismatch]);
        assert.deepEqual(
          result.diagnostics.map(({range}) => range.start),
          [text.lastIndexOf('?checked') + 1, text.indexOf('.checked') + 1]
        );
        assert.deepEqual(
          result.diagnostics.map(({range}) =>
            text.slice(range.start, range.end)
          ),
          ['checked', 'checked']
        );
        assert.deepEqual(
          record.declaration.attributes?.map((a) => a.name),
          ['checked']
        );
      }
    }
  );
}

test('nested local helpers preserve only the current own decorator', async (t) => {
  const {helper, open, text} = fixture(
    t,
    true,
    '',
    nested,
    toggles + '\nhtml`<x-field ?active=${"bad"}></x-field>`;'
  );
  const path = join(helper, '../index.js');
  const js = readFileSync(path, 'utf8');
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const original = await check();
    for (const [code, alias] of [
      [
        js.replace('type: Boolean', "type: Boolean, attribute:'active'"),
        'active',
      ],
      [
        js.replace('type: Boolean', 'type: Boolean, attribute:false'),
        undefined,
      ],
      [js.replace('__decorate([', '__decorate=()=>{};__decorate(['), undefined],
      [js, 'checked'],
      [undefined, undefined],
      [js, 'checked'],
    ] as const) {
      if (code === undefined) unlinkSync(path);
      else writeFileSync(path, code);
      await registry.update([]);
      const next = await check();
      const fresh = await (await open(mode)).check();
      assert.deepEqual(
        next.record.declaration.attributes,
        fresh.record.declaration.attributes
      );
      assert.deepEqual(next.codes, fresh.codes);
      assert.deepEqual(
        next.record.declaration.attributes?.map((a) => a.name) ?? [],
        alias ? [alias] : []
      );
      assert.deepEqual(next.ids, alias ? [mismatch, mismatch] : [mismatch]);
      assert.deepEqual(next.ids, fresh.ids);
      if (alias === 'active') {
        for (const view of [next, fresh]) {
          const diagnostic = view.result.diagnostics.at(-1)!;
          assert.equal(
            text.slice(diagnostic.range.start, diagnostic.range.end),
            'active'
          );
          assert.match(diagnostic.message, /boolean/);
        }
      }
    }
    assert.equal(original.record.declaration.attributes?.[0]?.name, 'checked');
  }
});

test('nested helper ownership follows current declarations and augmentations', async (t) => {
  const {helper, open, file, text} = fixture(t, true, '', nested, toggles);
  const path = join(helper, '../index.d.ts');
  const dts = readFileSync(path, 'utf8');
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    await check();
    for (const [target, code, known] of [
      [path, dts.replace('a: number', 'a: string'), true],
      [path, dts.replace('a: number', 'checked: boolean'), false],
      [
        path,
        dts
          .replace('checked: boolean;', '')
          .replace('a: number', 'checked: boolean'),
        false,
      ],
      [path, dts, true],
      [
        file,
        text + "\ndeclare module 'fields' {interface Field {checked:boolean}}",
        false,
      ],
      [file, text, true],
    ] as const) {
      writeFileSync(target, code);
      await registry.update([{fileName: target, text: code}]);
      const next = await check();
      const fresh = await (await open(mode)).check();
      assert.deepEqual(
        next.ids,
        known ? [mismatch, mismatch] : [mismatch],
        code
      );
      assert.deepEqual(next.codes, fresh.codes);
      assert.deepEqual(
        next.record.declaration.attributes,
        fresh.record.declaration.attributes
      );
      if (code.includes('a: string')) {
        const type = await registry.memberType(
          next.record.declarationEvidence.id,
          'a'
        );
        assert.ok(type);
        assert.equal(await registry.getTypeText(type.reference), 'string');
      }
    }
  }
});

test('ambiguous nested local helpers cannot authorize an attribute', async (t) => {
  const {helper, open} = fixture(t, true, '', nested, toggles);
  const path = join(helper, '../index.js');
  const js = readFileSync(path, 'utf8');
  for (const code of [
    js.replace('this.a =', 'this.b ='),
    js.replace('this.a =', 'this.checked ='),
    js.replace('this.a =', 'this.id ='),
    js.replace('first(LitElement)', 'first(HTMLElement)'),
    js.replace('return A;', 'return Base;'),
    js.replace('Field.prototype,', 'Other.prototype,'),
    js.replace('__decorate([', 'other(['),
    js.replace('export class Field', 'first=second; export class Field'),
    js + '\nField.prototype={};',
    js + '\nField.properties={checked:{attribute:false}};',
    js.replace('"checked",', '"a",'),
  ]) {
    assert.notEqual(code, js);
    writeFileSync(path, code);
    for (const mode of ['lazy', 'eager'] as const) {
      const {ids, codes, record} = await (await open(mode)).check();
      assert.deepEqual(ids, [mismatch], code.slice(-360));
      assert.ok(codes.includes('unknown-template-member'));
      assert.ok(!record.declaration.attributes?.length);
    }
  }
});

test('nested own decorators survive unrelated static entries and private members', async (t) => {
  const entry = nested.replace(
    'checked = false;',
    `checked = false;
  #timer = 0;
  'format'(){return '';}
  static properties = { label: { type:String } };
  label = '';
  @property() title = '';`
  );
  const {open} = fixture(
    t,
    true,
    '',
    entry,
    toggles + "\ndeclare module 'fields' {interface Field {title:string}}"
  );
  for (const mode of ['lazy', 'eager'] as const) {
    const {ids, record} = await (await open(mode)).check();
    assert.deepEqual(ids, [mismatch, mismatch]);
    assert.deepEqual(
      record.declaration.attributes?.map((a) => a.name),
      ['checked']
    );
  }
});
test('a nested local chain cannot pass unverified inherited options to a descendant', async (t) => {
  const mixin = `
  import {LitElement} from 'lit';
  import {property} from 'lit/decorators.js';
  export class Base extends LitElement {
    @property({reflect:true,attribute:'base-ready'}) ready = false;
  }
  customElements.define('x-base',Base);
  declare global {interface HTMLElementTagNameMap {'x-base':Base}}`;
  const entry =
    "import {Base} from './mixin.js';\n" +
    nested.replace('first(LitElement)', 'first(Base)') +
    `
  export class Child extends Field { @property() extra = ''; }
  customElements.define('x-child',Child);
  declare global {interface HTMLElementTagNameMap {'x-child':Child}}`;
  const {open} = fixture(
    t,
    true,
    mixin,
    entry,
    toggles +
      '\nhtml`<x-base base-ready></x-base><x-child ?checked=${true} extra="ok"></x-child>`;'
  );
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const {record} = await check();
    const base = registry.current()?.byTagName('x-base');
    const child = registry.current()?.byTagName('x-child');
    assert.ok(
      base?.declaration.attributes?.some((a) => a.name === 'base-ready')
    );
    assert.ok(child?.declaration.attributes?.some((a) => a.name === 'extra'));
    for (const view of [record, child]) {
      assert.ok(view && view.declaration.attributes);
      assert.ok(
        view?.declaration.attributes?.some((a) => a.name === 'checked')
      );
      assert.ok(
        !view.declaration.attributes.some((a) => a.name === 'base-ready')
      );
      const ready = view.declaration.members?.find((m) => m.name === 'ready');
      assert.ok(ready?.kind === 'field');
      assert.ok(!('reflects' in ready && ready.reflects));
      assert.ok(!('attribute' in ready && ready.attribute));
      assert.ok(
        !view.memberConfigurations?.some((c) => c.memberName === 'ready')
      );
    }
  }
});

const withData = `
import {LitElement} from 'lit';
export type Ctor<T> = new (...args: any[]) => T;
export declare class Data { data: ElementInternals; }
export const first = <T extends Ctor<LitElement>>(Base:T) => {
  class WithData extends Base {
    data: ElementInternals;
    constructor(...args:any[]) { super(...args); this.data = this.attachInternals(); }
  }
  return WithData as Ctor<Data> & T;
};`;

const withStatus = `
import {LitElement} from 'lit';
import type {Ctor, Data} from './mixin.js';
export declare class Status { readonly status: boolean; }
export function second<T extends Ctor<LitElement & Data>>(Base:T) {
  class WithStatus extends Base {
    get status() { return true; }
  }
  return WithStatus as Ctor<Status> & T;
}`;

function importedFixture(t: TestContext, flattened = true, extra = false) {
  const entry = `
    import {Base} from './base.js';
    import {property} from 'lit/decorators.js';
    import {first} from './mixin.js';
    import {second as outer} from './outer.js';
    export class Field extends outer(first(Base)) {
      @property({type:Boolean}) checked = false;
      @property({attribute:'quantity', type:Number, noAccessor:true})
      get count():number {return 1}
      set count(value:string | number) {}
      static properties = {plain:{type:Boolean}};
      plain = false;
    }
    customElements.define('x-field',Field);
    declare global {interface HTMLElementTagNameMap {'x-field':Field}}
  `;
  const result = fixture(
    t,
    true,
    withData,
    extra
      ? entry.replace(
          'export class Field extends outer(first(Base))',
          "import {third} from './third.js'; export class Field extends third(outer(first(Base)))"
        )
      : entry,
    toggles +
      '\nhtml`<x-field .count=${"1"}></x-field><x-field .count=${{}}></x-field>`;',
    {
      'third.ts': `
        import {LitElement} from 'lit';
        import type {Ctor} from './mixin.js';
        import type {Status} from './outer.js';
        export declare class Extra { message():string; }
        export function third<T extends Ctor<LitElement & Status>>(Base:T) {
          class WithMessage extends Base { message() { return 'ok'; } }
          return WithMessage as T & Ctor<Extra>;
        }`,
      'base.ts':
        "import {LitElement} from 'lit'; export class Base extends LitElement {}",
      'barrel.ts': "export {Base} from './base.js';",
      'outer.ts': flattened ? withStatus : withStatus.replace(' & Data', ''),
    }
  );
  const path = (file: string) => join(result.helper, '..', file);
  if (flattened) {
    const declaration = path('index.d.ts');
    writeFileSync(
      declaration,
      readFileSync(declaration, 'utf8').replace('./base.js', './barrel.js')
    );
  }
  return {...result, path};
}

for (const [flattened, extra] of [
  [true, false],
  [false, false],
  [true, true],
] as const) {
  test(
    'imported plain subclasses preserve concrete controls with ' +
      (flattened ? 'dependent' : 'independent') +
      (extra ? ' constraints and reversed third intersection' : ' constraints'),
    async (t) => {
      const {open, fresh, text, file, path} = importedFixture(
        t,
        flattened,
        extra
      );
      const barrel = path('barrel.js');
      writeFileSync(
        barrel,
        readFileSync(barrel, 'utf8') +
          "\nexport class Side extends HTMLElement {} customElements.define('x-side',Side);"
      );
      const outer = path('outer.js');
      const js = readFileSync(outer, 'utf8');
      for (const mode of ['lazy', 'eager'] as const) {
        const {check, registry, work} = await open(mode);
        const {record, result, ids, codes} = await check();
        assert.deepEqual(codes, []);
        assert.deepEqual(ids, [mismatch, mismatch, mismatch]);
        assert.equal(registry.current()?.byTagName('x-side'), undefined);
        assert.deepEqual(
          result.diagnostics.map(({range}) => range.start),
          [
            text.lastIndexOf('?checked') + 1,
            text.indexOf('.checked') + 1,
            text.lastIndexOf('.count') + 1,
          ]
        );
        assert.deepEqual(
          result.diagnostics.map(({range}) =>
            text.slice(range.start, range.end)
          ),
          ['checked', 'checked', 'count']
        );
        assert.deepEqual(
          record.declaration.attributes?.map((a) => a.name).sort(),
          ['checked', 'quantity']
        );
        assert.ok(
          record.analysis.issues.some(
            (i) => i.code === 'attribute-metadata-unavailable'
          )
        );
        const read = await registry.memberType(
          record.declarationEvidence.id,
          'count'
        );
        const write = await registry.memberWriteType(
          record.declarationEvidence.id,
          'count'
        );
        assert.ok(read && write);
        assert.equal(await registry.getTypeText(read.reference), 'number');
        assert.ok(
          !(await registry.isAssignable(write.reference, read.reference))
        );
        const before = {...work};
        await registry.update([{fileName: file, text: text + '\n'}]);
        assert.deepEqual((await check()).ids, ids);
        assert.deepEqual(work, before);
        unlinkSync(outer);
        await registry.update([]);
        const missing = await check();
        assert.deepEqual(missing.ids, [mismatch, mismatch]);
        assert.deepEqual(missing.codes, [
          'unknown-template-member',
          'unknown-template-member',
        ]);
        assert.deepEqual(missing.record.declaration.attributes ?? [], []);
        assert.deepEqual(missing.codes, (await fresh(mode)).codes);
        writeFileSync(outer, js);
        await registry.update([]);
        assert.deepEqual((await check()).ids, ids);
        const leaf = path('base.js');
        const base = readFileSync(leaf, 'utf8');
        for (const write of [
          'if (true) Base = class Other extends HTMLElement {};',
          'Base.prototype.constructor = Object;',
          'Base.prototype.attachInternals = () => ({});',
        ]) {
          writeFileSync(leaf, base + '\n' + write);
          await registry.update([]);
          const updated = await check();
          assert.deepEqual(
            updated.record.declaration.attributes ?? [],
            [],
            write
          );
          assert.deepEqual(updated.codes, (await fresh(mode)).codes);
        }
        writeFileSync(leaf, base);
        await registry.update([]);
        assert.deepEqual((await check()).ids, ids);
      }
    }
  );
}

test('imported plain subclasses require matching intermediate types, ownership and current artifacts', async (t) => {
  const {open, fresh: readFresh, path} = importedFixture(t);
  const variants = [
    ['outer.d.ts', 'LitElement & Data', 'LitElement & Status', []],
    ['outer.d.ts', 'Ctor<Status>', 'Ctor<Data>', []],
    ['barrel.js', './base.js', './other.js', []],
    ['mixin.js', 'super(...args);', 'super(...args);return {};', []],
    ['mixin.js', 'this.data =', 'this.checked =', ['quantity']],
    [
      'mixin.js',
      'return WithData;',
      'WithData.prototype.attachInternals = () => ({}); return WithData;',
      [],
    ],
    [
      'mixin.js',
      'return WithData;',
      '__decorate([property()],WithData.prototype,"data",void 0); return WithData;',
      [],
    ],
    ['outer.js', 'extends Base', 'extends HTMLElement', []],
    [
      'index.js',
      /$/,
      '\nField.prototype.attachInternals = function () {this.checked=true; return {};};',
      [],
    ],
    [
      'index.js',
      /$/,
      '\nBase.prototype.attachInternals = function () {this.checked=true; return {};};',
      [],
    ],
    [
      'base.js',
      'extends LitElement {',
      'extends LitElement { constructor(){super(); this.attachInternals = () => ({});}',
      [],
    ],
    [
      'index.d.ts',
      /$/,
      '\ndeclare global {interface HTMLElement {attachInternals():ElementInternals;}}',
      ['checked', 'quantity'],
    ],
    [
      'index.d.ts',
      /$/,
      '\ndeclare global {interface HTMLElement {attachInternals():number;}}',
      [],
    ],
    ['mixin.js', 'this.attachInternals()', 'this.seed()', []],
    [
      'outer.js',
      'get status',
      'attachInternals(){this.checked=false;} get status',
      [],
    ],
    ['index.js', 'get count', 'attachInternals(){return {};} get count', []],
    [
      'index.d.ts',
      'get count',
      'attachInternals():ElementInternals; get count',
      [],
    ],
    ['index.js', 'second as outer', 'other as outer', []],
    ['outer.js', 'get status', 'static get properties', []],
    ['outer.js', /$/, '\nif(true) second = Base=>Base;', []],
    ['outer.js', 'get status', 'get count', ['checked']],
    ['outer.d.ts', 'readonly status', 'readonly checked', ['quantity']],
    ['index.d.ts', /set count\(value: [^)]+\);/, '', ['checked']],
    [
      'index.d.ts',
      /get count\(\): number;\s+set count\(value: [^)]+\);/,
      'protected get count():number; protected set count(value:string | number);',
      ['checked'],
    ],
    [
      'index.d.ts',
      'get count(): number;',
      'get count():number; get count():number;',
      ['checked'],
    ],
    [
      'index.d.ts',
      /$/,
      '\ndeclare global {interface HTMLElement {attachInternals():unknown;}}',
      [],
    ],
    [
      'index.js',
      'type: Boolean })',
      'type: Boolean, attribute:"ready" })',
      ['quantity', 'ready'],
    ],
    [
      'index.js',
      'type: Boolean })',
      'type: Boolean, attribute:false })',
      ['quantity'],
    ],
  ] as const;
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const original = await check();
    for (const [name, from, to, names] of variants) {
      const f = path(name);
      const content = readFileSync(f, 'utf8');
      const changed = content.replace(from, to);
      assert.notEqual(changed, content, name);
      const update = async (value: string) => {
        writeFileSync(f, value);
        await registry.update(
          name.endsWith('.ts') ? [{fileName: f, text: value}] : []
        );
        return check();
      };
      const next = await update(changed);
      assert.deepEqual(
        next.record.declaration.attributes?.map((a) => a.name).sort() ?? [],
        names,
        changed
      );
      const fresh = await readFresh(mode);
      assert.deepEqual(
        next.record.declaration.attributes,
        fresh.record.declaration.attributes
      );
      assert.deepEqual(next.ids, fresh.ids);
      assert.deepEqual(next.codes, fresh.codes);
      const restored = await update(content);
      assert.deepEqual(
        restored.record.declaration.attributes,
        original.record.declaration.attributes
      );
      assert.deepEqual(restored.ids, original.ids);
    }
  }
});

test('missing nested decorators preserve only independent concrete overrides', async (t) => {
  const mixin =
    factory +
    factory
      .slice(factory.indexOf('export declare'))
      .replaceAll('Surface', 'Note')
      .replaceAll('label', 'note')
      .replace('withLabel', 'withNote');
  const entry =
    "import {property} from 'lit/decorators.js';\n" +
    component.replace('{withLabel}', '{withLabel,withNote}').replace(
      'withLabel(LitElement) {}',
      `withNote(withLabel(LitElement)) {
    @property({attribute:'caption'}) override label?:string;
    @property({attribute:false}) override note?:string;
    @property() unrelated='';
  }`
    );
  const {helper, open, fresh} = fixture(
    t,
    true,
    mixin,
    entry,
    uses + 'html`<x-field caption=${{}}></x-field>`;'
  );
  const js = readFileSync(helper, 'utf8');
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const original = await check();
    assert.deepEqual(
      original.record.declaration.attributes?.map((a) => a.name).sort(),
      ['caption', 'unrelated']
    );
    unlinkSync(helper);
    await registry.update([]);
    const current = await check();
    assert.deepEqual(
      current.record.declaration.attributes?.map((a) => a.name),
      ['caption']
    );
    assert.deepEqual(current.ids, [mismatch, complex]);
    assert.deepEqual(current.ids, (await fresh(mode)).ids);
    writeFileSync(helper, js);
    await registry.update([]);
    assert.deepEqual(
      (await check()).record.declaration.attributes,
      original.record.declaration.attributes
    );
  }
});

test('a present plain helper cannot become override evidence when a different helper disappears', async (t) => {
  const {open, fresh, path} = importedFixture(t, false);
  const surface = path('mixin.d.ts');
  writeFileSync(
    surface,
    readFileSync(surface, 'utf8').replace(
      'data: ElementInternals;',
      'checked: boolean;'
    )
  );
  const outer = path('outer.js');
  const js = readFileSync(outer, 'utf8');
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const original = await check();
    assert.deepEqual(
      original.record.declaration.attributes?.map((a) => a.name),
      ['quantity']
    );
    unlinkSync(outer);
    await registry.update([]);
    const current = await check();
    assert.deepEqual(current.record.declaration.attributes ?? [], []);
    assert.deepEqual(current.ids, (await fresh(mode)).ids);
    writeFileSync(outer, js);
    await registry.update([]);
    assert.deepEqual(
      (await check()).record.declaration.attributes,
      original.record.declaration.attributes
    );
  }
});

test('caller-side prototype identity is checked even without platform calls', async (t) => {
  const {open, fresh, path} = importedFixture(t, false);
  const inner = path('mixin.js');
  writeFileSync(
    inner,
    readFileSync(inner, 'utf8').replace('this.attachInternals()', 'null')
  );
  const entry = path('index.js');
  const js = readFileSync(entry, 'utf8');
  for (const mode of ['lazy', 'eager'] as const) {
    writeFileSync(entry, js + '\nBase.prototype.attachInternals=()=>({});');
    const {check, registry} = await open(mode);
    const original = await check();
    assert.deepEqual(
      original.record.declaration.attributes?.map((a) => a.name).sort(),
      ['checked', 'quantity']
    );
    writeFileSync(entry, js + '\nBase.prototype.constructor = Object;');
    await registry.update([]);
    const current = await check();
    assert.deepEqual(current.record.declaration.attributes ?? [], []);
    assert.deepEqual(current.codes, (await fresh(mode)).codes);
    writeFileSync(entry, js);
    await registry.update([]);
    assert.deepEqual(
      (await check()).record.declaration.attributes,
      original.record.declaration.attributes
    );
  }
});

function singleImportedFixture(t: TestContext, baseFirst: boolean) {
  const imported = "import {Base} from './barrel.js';";
  const entry = `
    import {property} from 'lit/decorators.js';
    import {first} from './mixin.js';
    ${imported}
    export class Field extends first(Base) {
      @property({type:Boolean}) checked = false;
      @property({type:String,attribute:'caption'}) label = '';
      @property({attribute:false}) hiddenValue = '';
      plain = false;
    }
    export class Child extends Field {}
    ${baseFirst ? "customElements.define('x-field',Field); customElements.define('x-child',Child);" : "customElements.define('x-child',Child); customElements.define('x-field',Field);"}
    declare global {interface HTMLElementTagNameMap {'x-field':Field; 'x-child':Child}}
  `;
  const base = `
    import {LitElement} from 'lit';
    import {property} from 'lit/decorators.js';
    export class Base extends LitElement {
      @property({attribute:'base-ready',type:Boolean}) ready=false;
    }
    customElements.define('x-base',Base);
    declare global {interface HTMLElementTagNameMap {'x-base':Base}}
  `;
  const barrel = `export {Base, Base as default} from './base.js'; import './side.js';`;
  const side = `export class Side extends HTMLElement {}
    customElements.define('x-side',Side);`;
  const result = fixture(
    t,
    true,
    withData.replace(
      'export type Ctor<T> = new (...args: any[]) => T;',
      'declare global { type Ctor<T> = new (...args: any[]) => T; }'
    ),
    entry,
    toggles + '\nhtml`<x-field caption="ok"></x-field>`;',
    {
      'base.ts': base,
      'barrel.ts': barrel,
      'side.ts': side,
      'other.ts': base.replaceAll('x-base', 'x-other'),
    }
  );
  const path = (file: string) => join(result.helper, '..', file);
  const js = path('index.js');
  const implementation = readFileSync(js, 'utf8').replace(
    './barrel.js',
    './base.js'
  );
  assert.match(
    readFileSync(path('index.d.ts'), 'utf8'),
    /Ctor<import\("\.\/mixin\.js"\)\.Data> & typeof Base/
  );
  writeFileSync(js, implementation);
  const baseImport = "import 'fields/base.js';\n";
  const text =
    (baseFirst ? baseImport + result.text : result.text + '\n' + baseImport) +
    'html`<x-base ?base-ready=${true}></x-base><x-child .plain=${true}></x-child>`;';
  writeFileSync(result.file, text);
  return {...result, text, path, js, implementation};
}

const ownAliases = ['caption', 'checked'];
for (const baseFirst of [true, false]) {
  test(
    'one flattened helper preserves only own evidence, base first ' + baseFirst,
    async (t) => {
      const {open, text, file, js, path, implementation, fresh} =
        singleImportedFixture(t, baseFirst);
      const helper = path('mixin.js');
      const original = readFileSync(helper, 'utf8');
      for (const mode of ['lazy', 'eager'] as const) {
        const {registry, check, work} = await open(mode);
        const inspect = async (loaded = false) => {
          const result = await check();
          const names = (tag: string) =>
            registry
              .current()
              ?.byTagName(tag)
              ?.declaration.attributes?.map((a) => a.name)
              .sort();
          assert.deepEqual(result.codes, []);
          assert.deepEqual(result.ids, [mismatch, mismatch]);
          assert.deepEqual(
            result.result.diagnostics.map(({range}) => range.start),
            [text.lastIndexOf('?checked') + 1, text.indexOf('.checked') + 1]
          );
          assert.deepEqual(names('x-base'), ['base-ready']);
          for (const tag of ['x-field', 'x-child'])
            assert.deepEqual(
              names(tag),
              loaded ? ['base-ready', ...ownAliases] : ownAliases,
              tag
            );
          assert.equal(
            !!registry.current()?.byTagName('x-side'),
            loaded,
            'barrel registration'
          );
          assert.equal(
            result.record.memberConfigurations?.find(
              (c) => c.memberName === 'hiddenValue'
            )?.attribute.kind,
            'disabled'
          );
        };
        await inspect();
        const initial = {...work};
        await registry.update([{fileName: file, text: text + '\n'}]);
        await inspect();
        assert.deepEqual(work, initial);
        for (const entry of [
          "import './barrel.js';\n" + implementation,
          implementation.replace('./base.js', './barrel.js'),
          implementation,
        ]) {
          writeFileSync(js, entry);
          await registry.update([]);
          await inspect(entry !== implementation);
        }
        for (const target of ['first(Base)', 'Field']) {
          const spread = implementation.replace(
            'extends ' + target + ' {',
            'extends ' + target + ' { static properties={...super.properties};'
          );
          assert.notEqual(spread, implementation);
          writeFileSync(js, spread);
          await registry.update([]);
          const current = await check();
          for (const tag of ['x-field', 'x-child']) {
            const attributes =
              registry.current()?.byTagName(tag)?.declaration.attributes ?? [];
            assert.ok(!attributes.some((a) => a.name === 'base-ready'), tag);
          }
          assert.deepEqual(current.ids, (await fresh(mode)).ids);
        }
        writeFileSync(js, implementation);
        unlinkSync(helper);
        await registry.update([]);
        const missing = await check();
        assert.deepEqual(missing.ids, [mismatch]);
        assert.deepEqual(missing.codes, (await fresh(mode)).codes);
        assert.deepEqual(missing.record.declaration.attributes ?? [], []);
        writeFileSync(helper, original);
        await registry.update([]);
        await inspect();
      }
    }
  );
}
test('one flattened helper tracks barrel identity, decorators and factory changes', async (t) => {
  const {open, fresh, js, implementation, path} = singleImportedFixture(
    t,
    true
  );
  const barrel = path('barrel.js'),
    helper = path('mixin.js');
  const exported = readFileSync(barrel, 'utf8');
  const body = readFileSync(helper, 'utf8');
  const signature = path('mixin.d.ts');
  const types = readFileSync(signature, 'utf8');
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const initial = await check();
    assert.deepEqual(initial.ids, [mismatch, mismatch]);
    for (const [artifact, updated, expected] of [
      [
        js,
        implementation.replace("'caption'", "'label-text'"),
        ['checked', 'label-text'],
      ],
      [
        js,
        implementation.replace("attribute: 'caption'", 'attribute: false'),
        ['checked'],
      ],
      [barrel, exported.replace('./base.js', './other.js'), []],
      [helper, body.replace('this.attachInternals()', 'install(this)'), []],
      [
        signature,
        types.replace(
          'extends Ctor<LitElement>',
          'extends Ctor<LitElement & {required: true}>'
        ),
        [],
      ],
      [
        signature,
        types.replace('data: ElementInternals', 'checked: boolean'),
        ['caption'],
      ],
      [js, "import {Base as Extra} from './barrel.js';\n" + implementation, []],
      [js, "import Side from './barrel.js';\n" + implementation, []],
      [js, "import './dir/../barrel.js';\n" + implementation, []],
      ...(existsSync(path('Barrel.js'))
        ? [[js, "import './Barrel.js';\n" + implementation, []] as const]
        : []),
      [
        js,
        "import {Base as Extra} from '../fields/barrel.js';\n" + implementation,
        [],
      ],
      [
        js,
        "import * as other from './dir/../barrel.js';\n" + implementation,
        [],
      ],
      [js, "export {Base as Extra} from './barrel.js';\n" + implementation, []],
      [js, "export * from './barrel.js';\n" + implementation, []],
      [js, implementation + '\nBase.prototype.constructor = Object;', []],
    ] as const) {
      const original = readFileSync(artifact, 'utf8');
      assert.notEqual(updated, original);
      const update = async (text: string) => {
        writeFileSync(artifact, text);
        await registry.update(
          artifact === signature ? [{fileName: artifact, text}] : []
        );
      };
      await update(updated);
      const current = await check();
      const clean = await fresh(mode);
      const names = (item: typeof current) =>
        (item.record.declaration.attributes ?? []).map((a) => a.name).sort();
      assert.deepEqual(names(current), expected, updated);
      assert.deepEqual(names(current), names(clean));
      assert.deepEqual(current.ids, clean.ids);
      assert.deepEqual(current.codes, clean.codes);
      assert.equal(
        current.ids.length,
        expected.some((name) => name === 'checked') ? 2 : 1
      );
      await update(original);
      const restored = await check();
      assert.deepEqual(names(restored), ownAliases);
      assert.deepEqual(restored.ids, initial.ids);
      assert.deepEqual(restored.codes, []);
    }
  }
});

test('one flattened helper tracks the physical targets of other static imports', async (t) => {
  const {open, fresh, js, implementation, path, app} = singleImportedFixture(
    t,
    true
  );
  const alias = path('bridge.js');
  const outside = join(app, 'outside.js');
  writeFileSync(outside, 'export class Base {}');
  const redirect = (target: string | undefined) => {
    if (existsSync(alias)) {
      unlinkSync(alias);
    }
    if (target) {
      symlinkSync(target, alias, 'file');
    }
  };
  for (const mode of ['lazy', 'eager'] as const) {
    writeFileSync(js, implementation);
    const initial = await open(mode);
    await initial.check();
    const counts = {...initial.work};
    await initial.registry.dispose();
    writeFileSync(
      js,
      "import {Base as Extra} from './bridge.js';\n" + implementation
    );
    redirect(path('other.js'));
    const {check, registry, work} = await open(mode);
    const original = await check();
    assert.deepEqual(original.ids, [mismatch, mismatch]);
    assert.deepEqual(work, counts);
    for (const target of [
      path('barrel.js'),
      outside,
      undefined,
      path('other.js'),
    ]) {
      redirect(target);
      await registry.update([]);
      const value = await check();
      const control = await fresh(mode);
      assert.deepEqual(value.codes, control.codes);
      assert.deepEqual(value.ids, control.ids);
      assert.deepEqual(
        value.ids,
        target === path('other.js') ? [mismatch, mismatch] : [mismatch],
        target ?? 'missing referenced file'
      );
      assert.equal(registry.current()?.byTagName('x-side'), undefined);
    }
    for (const deniedFile of ['other.js', 'barrel.js']) {
      const denied = await open(mode, (file) => file !== path(deniedFile));
      assert.deepEqual((await denied.check()).ids, [mismatch], deniedFile);
    }
  }
});

test('one flattened helper rejects a moved importer or barrel with a different relative base', async (t) => {
  const {fresh, js, implementation, path} = singleImportedFixture(t, true);
  mkdirSync(path('dist'));
  symlinkSync(path('mixin.js'), path('dist/mixin.js'), 'file');
  symlinkSync(path('side.js'), path('dist/side.js'), 'file');
  symlinkSync(path('other.js'), path('dist/base.js'), 'file');
  symlinkSync(path('barrel.js'), path('dist/bridge.js'), 'file');
  symlinkSync(path('other.js'), path('bridge.js'), 'file');
  writeFileSync(
    js,
    "import {Base as Extra} from './bridge.js';\n" + implementation
  );
  for (const name of ['barrel.js', 'index.js']) {
    const source = path(name);
    const moved = path('dist/' + name);
    renameSync(source, moved);
    symlinkSync(moved, source, 'file');
    for (const mode of ['lazy', 'eager'] as const) {
      const value = await fresh(mode);
      assert.deepEqual(value.ids, [mismatch], name);
      assert.deepEqual(value.record.declaration.attributes ?? [], [], name);
    }
    unlinkSync(source);
    renameSync(moved, source);
    assert.deepEqual((await fresh('lazy')).ids, [mismatch, mismatch]);
  }
});

test('one flattened helper cannot bypass the artifact budget through unrelated import identities', async (t) => {
  const {open, fresh, js, implementation, path} = singleImportedFixture(
    t,
    true
  );
  const imports = Array.from({length: 512}, (_, index) => {
    const name = 'extra-' + index + '.js';
    writeFileSync(path(name), 'export {};');
    return "import {} from './" + name + "';";
  });
  const oversized = [...imports, implementation].join('\n');
  for (const mode of ['lazy', 'eager'] as const) {
    const {check, registry} = await open(mode);
    const original = await check();
    writeFileSync(js, oversized);
    await registry.update([]);
    const current = await check();
    assert.deepEqual(current.ids, [mismatch]);
    assert.deepEqual(current.codes, (await fresh(mode)).codes);
    writeFileSync(js, implementation);
    await registry.update([]);
    const restored = await check();
    assert.deepEqual(restored.ids, original.ids);
    assert.deepEqual(restored.codes, []);
  }
});
