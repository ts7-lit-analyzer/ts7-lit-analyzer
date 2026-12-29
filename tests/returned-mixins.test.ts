import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {readFileSync, symlinkSync, writeFileSync, unlinkSync} from 'node:fs';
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
  body = uses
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
  async function open(eagerness: 'lazy' | 'eager') {
    const work = {reads: 0, parses: 0};
    const registry = await createRegistrySession({
      mode: 'consumer',
      configFileName,
      eagerness,
      metadata: {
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
  return {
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
