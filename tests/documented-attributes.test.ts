import assert from 'node:assert/strict';
import {join} from 'node:path';
import {test, vi} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../packages/analyzer-core/dist/index.js';
import {sourceParsers} from '../packages/analyzer-core/dist/project-context.js';
import {
  currentDirectory,
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const mismatch = 'no-incompatible-type-binding';
const missing = 'attribute-conversion-unavailable';
const docs = `/**
 * @attr {| 'top' | 'bottom'} position - See {example}
 * @attribute {boolean} inline
 * @attr {string} caption
 * @attr {('t\\u006fp')} side
 */`;
const tagMap =
  'declare global { interface HTMLElementTagNameMap {"x-toast": Toast} }';
const toast = (tags: string) =>
  tags +
  '\nexport class Toast extends HTMLElement {}\ncustomElements.define("x-toast", Toast);' +
  tagMap;
const use = (attributes: string) =>
  markup('😀<x-toast ' + attributes + '></x-toast>') + '\n';
const installed = {
  '../node_modules/toast/package.json': JSON.stringify({
    name: 'toast',
    types: 'index.d.ts',
    main: 'index.js',
  }),
  '../node_modules/toast/index.d.ts':
    docs + '\nexport declare class Toast extends HTMLElement {}' + tagMap,
  '../node_modules/toast/index.js':
    'export class Toast extends HTMLElement {} customElements.define("x-toast", Toast);',
};

for (const mode of ['lazy', 'eager'] as const) {
  for (const packaged of [true, false]) {
    test(`${mode} checks documented HTML inputs in ${packaged ? 'a package' : 'source'}`, async (t) => {
      const source =
        imports +
        (packaged ? "import 'toast';" : toast(docs)) +
        `
        declare const good: 'top'|'bottom', bad: 'top'|'left', wide:string, flag:boolean|null;
        function check<T extends 'top'|'bottom', U extends T, V extends 'left'|'bottom'>(value: U, other: V) {
        ` +
        use('position=${value}') +
        use('position=${other}') +
        '}' +
        use('position="top" inline caption=${wide} side="top"') +
        use('position=${flag?"top":"bottom"} inline=""') +
        use('position=${good} ?inline=${flag}') +
        use('position=${nothing}') +
        use('position="sideways" inline="false"') +
        use('position=${bad} ?inline=${"oops"}') +
        use('position=${wide} side="bad"') +
        use('?position=${true}');
      const {analyze} = await project(
        t,
        source,
        mode,
        packaged ? installed : {}
      );
      const result = await analyze();
      assert.deepEqual(result.codes, []);
      assert.deepEqual(result.names, [
        'position',
        'position',
        'inline',
        'position',
        'inline',
        'position',
        'side',
        'position',
      ]);
      assert.deepEqual(result.ids, [
        mismatch,
        mismatch,
        'no-boolean-in-attribute-binding',
        mismatch,
        mismatch,
        mismatch,
        mismatch,
        'no-invalid-boolean-binding',
      ]);
      assert.deepEqual((await analyze({rules: {[mismatch]: 'off'}})).ids, [
        'no-boolean-in-attribute-binding',
        'no-invalid-boolean-binding',
      ]);
    });
  }

  test(`${mode} installed field ownership survives removal of the attribute placeholder`, async (t) => {
    const file = join(currentDirectory, 'src/incompatible-type-binding.ts');
    const pkg = join(
      currentDirectory,
      '../../../node_modules/@demo/foundation'
    );
    const content =
      imports +
      "import '@demo/foundation';" +
      use('owned="x" disabled="x" old="x" current="x" standalone="x"');
    const registry = await createRegistrySession({
      mode: 'consumer',
      eagerness: mode,
      configFileName: join(currentDirectory, 'tsconfig.json'),
      overlays: [
        {fileName: file, text: content},
        {
          fileName: join(pkg, 'index.d.ts'),
          text:
            `import {LitElement} from 'lit';
      /**
       * @attr {'top'} owned
       * @attr {'top'} disabled
       * @attr {'top'} old
       * @attr {'top'} standalone
       */
      export declare class Toast extends LitElement {owned:string; disabled:string; old:string}` +
            tagMap,
        },
        {
          fileName: join(pkg, 'index.js'),
          text: `import {LitElement} from 'lit'; export class Toast extends LitElement {
        static properties = {disabled:{attribute:false},old:{attribute:'current'}};
      }
      customElements.define('x-toast',Toast);`,
        },
      ],
    });
    t.onTestFinished(() => registry.dispose());
    const result =
      await createTemplateAnalysisSession(registry).analyzeFile(file);
    const attributes = registry.current()?.byTagName('x-toast')
      ?.declaration.attributes;
    assert.ok(
      attributes?.some(
        (item) => item.name === 'current' && item.fieldName === 'old'
      )
    );
    assert.ok(
      registry
        .current()
        ?.byTagName('x-toast')
        ?.bindingEvidence?.some(
          (item) => item.memberName === 'disabled' && item.status === 'disabled'
        )
    );
    assert.ok(
      attributes?.some((item) => item.name === 'owned' && !item.fieldName)
    );
    assert.deepEqual(
      result.diagnostics.map(({range}) =>
        content.slice(range.start, range.end)
      ),
      ['standalone']
    );
    assert.ok(result.issues.some((item) => item.code === missing));
  });

  test(`${mode} uses the checker for branded inputs and multiline alternatives`, async (t) => {
    const source =
      imports +
      toast(docs.replace(" | 'bottom'", " |\n * 'bottom'")) +
      "declare const branded: 'top' & {readonly __brand: 'Pos'};" +
      use('position=${branded}') +
      use('position="left"');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.codes, []);
    assert.deepEqual(result.ids, [mismatch]);
  });

  test(`${mode} rejects ambiguous and unsupported evidence`, async (t) => {
    const tags = `/**
 * @attr {'top'} duplicate
 * @attribute {string} duplicate - For {example} here
 * @attr {'top' |} broken
 * @attr {Side} alias
 * @attr {import('toast').Side} external
 * @attr {number} count
 * @attr {'top' ; type Extra = string} extra
 * @attr {'top'} owned
 */`;
    const source =
      imports +
      toast(tags).replace('HTMLElement {}', 'HTMLElement {owned!:string}') +
      use(
        'duplicate="x" broken="x" alias="x" external="x" count="x" extra="x" owned="x"'
      );
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, []);
    assert.deepEqual(result.codes, Array(7).fill(missing));
  });

  test(`${mode} retains independent outcomes and attribute precedence`, async (t) => {
    const source =
      imports +
      toast(docs) +
      `
      import type {DirectiveResult} from 'lit/directive.js';
      declare const mixed: 'left'|DirectiveResult, unresolved: unknown, nullable: string|null;
      ` +
      use('position=${mixed}') +
      use('position=${unresolved}') +
      use('position=${{}}') +
      use('caption=${nullable}') +
      use('position="to${"p"}"');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.ids, [
      mismatch,
      'no-complex-attribute-binding',
      'no-nullable-attribute-binding',
    ]);
    assert.deepEqual(result.codes, [
      'unsupported-lit-binding-value',
      'binding-type-unavailable',
    ]);
    const muted = await analyze({rules: {[mismatch]: 'off'}});
    assert.deepEqual(muted.ids, result.ids.slice(1));
    assert.deepEqual(muted.codes, result.codes);
  });

  test(`${mode} verified runtime options take precedence over documentation`, async (t) => {
    const source =
      imports +
      `
      /**
       * @attr {'top'} position
       * @attr {'top'} custom
       * @attr {'top'} old
       * @attr {'top'} disabled
       */
      class Toast extends LitElement {
        static properties = {
          position:{type:Number}, custom:{converter:{fromAttribute(){return 1}}},
          old:{attribute:'current',type:Boolean}, disabled:{attribute:false,type:Number}
        };
        position=1; custom=1; old=false; disabled=1;
      }
      customElements.define('x-toast',Toast);
    ` +
      use('position="5" custom="bad" old="bad" disabled="bad" current="bad"') +
      use('position="top"');
    const {analyze} = await project(t, source, mode);
    const result = await analyze();
    assert.deepEqual(result.names, ['current', 'position']);
    assert.ok(result.codes.includes(missing));
  });

  test(`${mode} finds a sole class with the same range as its source file`, async (t) => {
    const content =
      imports +
      "import {Toast} from './toast.js'; customElements.define('x-toast',Toast);" +
      tagMap +
      use('position="bad" .position=${42}');
    const {analyze} = await project(t, content, mode, {
      'toast.ts': docs + '\nexport class Toast extends HTMLElement {}',
    });
    const result = await analyze();
    assert.deepEqual(result.ids, [mismatch]);
    const control = await project(t, content, mode, {
      'toast.ts': 'export class Toast extends HTMLElement {}',
    });
    const propertyIssues = (await control.analyze()).issues.filter(
      (item) => item.range?.start === content.indexOf('.position') + 1
    );
    assert.equal(propertyIssues.length, 1);
    assert.deepEqual(result.issues, propertyIssues);
  });

  test(`${mode} invalidates documentation on edits`, async (t) => {
    const content = imports + "import './toast.js';" + use('position="left"');
    const {registry, analyze} = await project(t, content, mode, {
      'toast.ts': toast(docs),
    });
    assert.deepEqual((await analyze()).ids, [mismatch]);
    for (const tags of [
      docs.replace('top', 'left'),
      docs.replace("bottom'", "bottom' |"),
      docs,
    ]) {
      const text = toast(tags);
      await registry.update([
        {fileName: join(currentDirectory, 'src/toast.ts'), text},
      ]);
      const fresh = await project(t, content, mode, {'toast.ts': text});
      const expected = await fresh.analyze();
      const result = await analyze();
      assert.deepEqual(result.diagnostics, expected.diagnostics);
      assert.deepEqual(result.codes, expected.codes);
    }
    await registry.update([{fileName, text: content.replace('left', 'top')}]);
    const updated = await analyze();
    assert.deepEqual(updated.codes, []);
    assert.deepEqual(updated.ids, []);
  });
}

test('the owning parser releases detached files on rejection and cancellation', async (t) => {
  const {registry} = await project(
    t,
    imports +
      toast(docs.replace("bottom'", "bottom' |")) +
      use('position="top"')
  );
  const parse = sourceParsers.get(registry);
  assert.ok(parse);
  const controller = new AbortController();
  const released = vi.fn();
  let cancel = false;
  sourceParsers.set(registry, async (...args) => {
    const lease = await parse(...args);
    const dispose = lease.dispose.bind(lease);
    vi.spyOn(lease, 'dispose').mockImplementation(async () => {
      await dispose();
      released();
    });
    if (cancel) {
      controller.abort(new Error('cancelled detached parse'));
    }
    return lease;
  });
  const session = createTemplateAnalysisSession(registry);
  assert.equal((await session.analyzeFile(fileName)).issues[0]?.code, missing);
  assert.equal(released.mock.calls.length, 1);
  cancel = true;
  await assert.rejects(
    session.analyzeFile(fileName, {signal: controller.signal}),
    /cancelled detached parse/
  );
  assert.equal(released.mock.calls.length, 2);
});
