import assert from 'node:assert/strict';
import {
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {test, vi, type TestContext} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
  type MetadataOptions,
} from '../packages/analyzer-core/dist/index.js';
import {createTestProject} from './project-builder.js';

const star = "export * from './lib/panel.js';";
const direct = "export {Panel} from './lib/panel.js';";
const forwarded = "import {Panel} from './lib/panel.js'; export {Panel};";
const declaration = `
import {LitElement} from 'lit';
export interface Labels { title: string; }
export declare class Panel extends LitElement {
  count: number;
  disabledField: string;
  readonly serial: number;
  scale: number;
}
`;
const implementation = `
import {LitElement} from 'lit';
export class Panel extends LitElement {
  static properties = {
    count: {type: Number, attribute: 'quantity'},
    disabledField: {attribute: false},
    serial: {type: Number},
    scale: {type: Number, converter: value => Number(value)}
  };
}
`;
const mismatch = 'no-incompatible-type-binding';
const unknown = 'unknown-template-member';
const conversion = 'attribute-conversion-unavailable';
const modes = ['lazy', 'eager'] as const;
type Mode = (typeof modes)[number];
type Form = 'direct' | 'pair' | 'loaded' | 'skipped';

function setup(t: TestContext, form: Form = 'pair', linked = false) {
  const {root, write} = createTestProject(t.onTestFinished);
  const pkg = linked ? 'library' : 'node_modules/panels';
  const base = form === 'loaded' || form === 'skipped';
  const entry = base ? 'barrel' : 'index';
  const module = (file: string, text: string) => write(pkg + '/' + file, text);
  const path = (file: string) => join(root, pkg, file);
  const map = (name: string) =>
    "declare global { interface HTMLElementTagNameMap { 'x-panel': " +
    name +
    '; } }';
  write('package.json', '{"type":"module"}');
  module(
    'package.json',
    JSON.stringify({
      name: 'panels',
      version: '1.0.0',
      type: 'module',
      exports: {
        '.': {types: './index.d.ts', default: './index.js'},
        './leaf': {types: './lib/panel.d.ts', default: './lib/panel.js'},
        './other': {types: './other.d.ts', default: './other.js'},
        './barrel': {types: './barrel.d.ts', default: './barrel.js'},
        './clean': {types: './clean.d.ts', default: './clean.js'},
        './step': {types: './step23.d.ts', default: './step23.js'},
      },
    })
  );
  const declared = declaration + (base ? '' : map('Panel'));
  const runtime =
    implementation + (base ? '' : "customElements.define('x-panel', Panel);");
  const leaf = module('lib/panel.js', runtime);
  module('lib/panel.d.ts', declared);
  module(entry + '.d.ts', star);
  const barrel = module(entry + '.js', form === 'direct' ? direct : forwarded);
  if (base) {
    module(
      'index.d.ts',
      "import {Panel} from './barrel.js';export declare class Child extends Panel {}" +
        map('Child')
    );
    module(
      'index.js',
      (form === 'loaded' ? "import './barrel.js';" : '') +
        "import {Panel} from './lib/panel.js';export class Child extends Panel {} customElements.define('x-panel', Child);"
    );
  }
  mkdirSync(join(root, 'node_modules'), {recursive: true});
  if (linked)
    symlinkSync(join(root, pkg), join(root, 'node_modules/panels'), 'dir');
  symlinkSync(
    join(import.meta.dirname, 'fixtures/reference/node_modules/lit'),
    join(root, 'node_modules/lit'),
    'dir'
  );
  const configFileName = write(
    'app/tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'NodeNext',
        target: 'ESNext',
        types: [],
      },
      files: ['view.ts'],
    })
  );
  const source = [
    "import {html} from 'lit';",
    "import 'panels';",
    'html`<x-panel quantity="2"></x-panel>`;',
    'html`😀<x-panel quantity="bad"></x-panel>`;',
    "html`<x-panel .count=${'bad'}></x-panel>`;",
  ].join('\n');
  const file = write('app/view.ts', source);
  async function open(eagerness: Mode, metadata: MetadataOptions = {}) {
    const work = {reads: 0, parses: 0};
    const registry = await createRegistrySession({
      mode: 'consumer',
      configFileName,
      eagerness,
      metadata: {
        ...metadata,
        observe(event) {
          work[event]++;
        },
      },
    });
    const analyzer = createTemplateAnalysisSession(registry);
    async function check() {
      const result = await analyzer.analyzeFile(file);
      const view = registry.current()!;
      const record = view.byTagName('x-panel');
      return {
        present: !!record,
        names: record?.declaration.attributes?.map((a) => a.name).sort() ?? [],
        diagnostics: result.diagnostics.map(({source, range, message}) => ({
          source,
          range,
          message,
        })),
        codes: result.issues.map((i) => i.code),
        other: !!view.byTagName('x-other'),
        leaked: !!view.byTagName('x-leak'),
      };
    }
    return {check, registry, work};
  }
  async function fresh(mode: Mode, metadata?: MetadataOptions) {
    const {check, registry} = await open(mode, metadata);
    try {
      return await check();
    } finally {
      await registry.dispose();
    }
  }
  return {
    module,
    path,
    leaf,
    declared,
    runtime,
    barrel,
    source,
    write,
    open,
    fresh,
  };
}

type State = Awaited<ReturnType<ReturnType<typeof setup>['fresh']>>;
function verified(row: State, source: string) {
  assert.ok(row.present);
  assert.deepEqual(row.codes, []);
  assert.deepEqual(
    row.diagnostics.map((d) => d.source),
    [mismatch, mismatch]
  );
  assert.deepEqual(
    row.diagnostics.map(({range}) => source.slice(range.start, range.end)),
    ['quantity', 'count']
  );
  assert.ok(row.names.includes('quantity'));
  assert.ok(!row.names.includes('disabledfield'));
}

function unavailable(row: State) {
  assert.ok(row.present);
  assert.ok(!row.names.includes('quantity'));
  assert.deepEqual(
    row.diagnostics.map((d) => d.source),
    [mismatch]
  );
  assert.deepEqual(row.codes, [unknown, unknown]);
}

for (const mode of modes) {
  for (const form of ['direct', 'pair', 'loaded'] as const) {
    test(
      mode +
        ' recovers one named ' +
        form +
        ' export while retaining declaration types',
      async (t) => {
        const project = setup(t, form, form === 'pair');
        const {registry, work, check} = await project.open(mode);
        try {
          const first = await check();
          verified(first, project.source);
          const snapshot = {...work};
          assert.deepEqual(await check(), first);
          assert.deepEqual(work, snapshot);
          const record = registry.current()!.byTagName('x-panel')!;
          assert.match(
            record.members.find((m) => m.memberName === 'count')!.declaration
              .id,
            /panel\.d\.ts#Panel\.count$/
          );
          const id = record.declarationEvidence.id;
          const read = await registry.memberType(id, 'count');
          const write = await registry.memberWriteType(id, 'count');
          assert.ok(
            read &&
              write &&
              (await registry.isAssignable(read.reference, write.reference))
          );
          assert.equal(registry.isProjectSourceFile(project.leaf), false);
        } finally {
          await registry.dispose();
        }
      }
    );
  }

  test(
    mode + ' keeps uncertainty about writes after recovering a name',
    async (t) => {
      const project = setup(t);
      project.write(
        'app/view.ts',
        project.source + '\nhtml`<x-panel serial="4" scale="4"></x-panel>`;'
      );
      const result = await project.fresh(mode);
      assert.deepEqual(result.codes, [conversion, conversion]);
      assert.deepEqual(
        result.diagnostics.map((d) => d.source),
        [mismatch, mismatch]
      );
      assert.ok(
        result.names.includes('serial') && result.names.includes('scale')
      );
    }
  );

  test(
    mode +
      ' rebuilds after a changed barrel and alias while keeping the consumer unchanged',
    async (t) => {
      const project = setup(t, 'loaded');
      const {registry, check} = await project.open(mode);
      try {
        const initial = await check();
        verified(initial, project.source);
        const update = async () => {
          await registry.update([]);
          const next = await check();
          assert.deepEqual(next, await project.fresh(mode));
          return next;
        };
        for (const [file, text] of [
          ['barrel.js', forwarded],
          ['lib/panel.js', project.runtime],
        ]) {
          unlinkSync(project.path(file));
          unavailable(await update());
          project.module(file, text);
          assert.deepEqual(await update(), initial);
        }
        project.module('barrel.js', "export {Panel} from './other.js';");
        unavailable(await update());
        project.module('barrel.js', direct);
        assert.deepEqual(await update(), initial);
        project.module(
          'lib/panel.js',
          project.runtime.replace('quantity', 'amount')
        );
        const renamed = await update();
        assert.ok(
          renamed.names.includes('amount') &&
            !renamed.names.includes('quantity')
        );
        project.module('lib/panel.js', project.runtime);
        assert.deepEqual(await update(), initial);
      } finally {
        await registry.dispose();
      }
    }
  );
}

for (const [title, dts, js] of [
  ['a malformed export', star, direct + ' garbage;'],
  ['a malformed import', star, forwarded.replace(' from', '')],
  ['a type-only star', star.replace('*', 'type *'), forwarded],
  ['multiple stars', star + " export * from './other.js';", forwarded],
  ['a named conflict', star + " export {Panel} from './other.js';", direct],
  [
    'declaration attributes',
    star.replace(';', " with { type: 'json' };"),
    direct,
  ],
  ['additional statements', star, forwarded + " import './patch.js';"],
  [
    'a local alias',
    star,
    "import {Panel as X} from './lib/panel.js';export {X as Panel};",
  ],
  ['a namespace', star, "export * as Panel from './lib/panel.js';"],
  ['a default', star, "export {default as Panel} from './lib/panel.js';"],
  ['a duplicate', star, direct + direct],
  ['a type-only export', star, direct.replace('export', 'export type')],
  ['a renamed value', star, direct.replace('Panel', 'Other as Panel')],
  ['an extra name', star, direct.replace('Panel', 'Panel, Other')],
  [
    'attributes on an import',
    star,
    forwarded.replace(';', " with { type: 'json' };"),
  ],
  ['a shadowed import', star, forwarded + ' class Panel {}'],
  ['a different target', star, forwarded.replace('panel.js', 'other.js')],
  ['a different spelling', star, direct.replace('./lib/', './lib/../lib/')],
  ['a missing file', star, undefined],
] as const) {
  test('a declaration star cannot prove ' + title, async (t) => {
    const project = setup(t);
    project.module('other.d.ts', declaration);
    project.module(
      'other.js',
      implementation.replace('quantity', 'other-quantity')
    );
    project.module('index.d.ts', dts);
    if (js === undefined) unlinkSync(project.barrel);
    else project.module('index.js', js);
    for (const mode of modes) {
      const rejected = await project.fresh(mode);
      unavailable(rejected);
      assert.ok(!rejected.names.includes('other-quantity'));
    }
  });
}

test('the public name must identify a unique local class on both sides', async (t) => {
  const project = setup(t);
  project.module(
    'lib/panel.d.ts',
    project.declared + 'export declare class Other extends LitElement {}'
  );
  project.module(
    'lib/panel.js',
    project.runtime + 'export class Other extends LitElement {}'
  );
  unavailable(await project.fresh('lazy'));
  for (const [file, text] of [
    ['lib/panel.d.ts', project.declared],
    ['lib/panel.js', project.runtime],
  ]) {
    project.module(
      file,
      text
        .replaceAll('Panel', 'Other')
        .replace('export declare class', 'declare class')
        .replace('export class', 'class') + '\nexport {Other as Panel};'
    );
  }
  unavailable(await project.fresh('lazy'));
});

test('the star proof cannot authorize a skipped barrel', async (t) => {
  const project = setup(t, 'skipped');
  for (const mode of modes) unavailable(await project.fresh(mode));
});

test('the host may deny any required path', async (t) => {
  const project = setup(t, 'loaded');
  for (const path of [
    project.barrel,
    project.leaf,
    project.path('index.js'),
    project.path('barrel.d.ts'),
    project.path('lib/panel.d.ts'),
  ]) {
    unavailable(
      await project.fresh('lazy', {allowRead: (file) => file !== path})
    );
  }
});

for (const mode of modes) {
  test(
    mode +
      ' rejects changed physical identities and recovers when links are removed',
    async (t) => {
      const project = setup(t, 'loaded', true);
      const {check, registry} = await project.open(mode);
      try {
        const initial = await check();
        verified(initial, project.source);
        for (const path of [
          project.barrel,
          project.leaf,
          project.path('lib/panel.d.ts'),
          project.path('lib'),
        ]) {
          const moved = path + '.saved';
          renameSync(path, moved);
          symlinkSync(
            moved,
            path,
            path === project.path('lib') ? 'dir' : 'file'
          );
          await registry.update([]);
          const linked = await check();
          unavailable(linked);
          assert.deepEqual(linked, await project.fresh(mode));
          unlinkSync(path);
          renameSync(moved, path);
          await registry.update([]);
          assert.deepEqual(await check(), initial);
        }
      } finally {
        await registry.dispose();
      }
    }
  );
}

test('a rejected leaf cannot add registrations to an independent class', async (t) => {
  const project = setup(t);
  project.module(
    'other.d.ts',
    "import {LitElement} from 'lit';export declare class Other extends LitElement {} declare global {interface HTMLElementTagNameMap {'x-other':Other}}"
  );
  project.module(
    'other.js',
    "import {LitElement} from 'lit';export class Other extends LitElement {}"
  );
  project.module(
    'lib/panel.js',
    project.runtime +
      "import {Other} from '../other.js';customElements.define('x-leak',Other);export class Extra extends LitElement {}"
  );
  const source = "import 'panels/other';\n" + project.source;
  project.write('app/view.ts', source);
  for (const mode of modes) {
    const rejected = await project.fresh(mode);
    unavailable(rejected);
    assert.ok(rejected.other);
    assert.ok(!rejected.leaked);
  }
  const independent = "import 'panels/leaf';\n";
  for (const actual of [independent + source, source + '\n' + independent]) {
    project.write('app/view.ts', actual);
    for (const mode of modes) {
      const valid = await project.fresh(mode);
      verified(valid, actual);
      assert.ok(valid.leaked);
    }
  }
});

test('a restricted lookup of a different name cannot admit the forwarded class', async (t) => {
  const project = setup(t);
  project.module('barrel.d.ts', star);
  project.module('barrel.js', forwarded);
  for (const name of ['Labels', 'Panel']) {
    const reexport = 'export {' + name + "} from './barrel.js';";
    project.module('index.d.ts', reexport);
    project.module('index.js', reexport);
    const row = await project.fresh('lazy');
    if (name === 'Panel') verified(row, project.source);
    else {
      // This route requests a separate name. No Panel owner is visited.
      assert.ok(!row.names.includes('quantity'));
      assert.deepEqual(
        row.diagnostics.map((d) => d.source),
        [mismatch]
      );
      assert.deepEqual(row.codes, []);
    }
  }
});

test('the supplementary file limit bounds named export inspection', async (t) => {
  const project = setup(t);
  const before = Array.from({length: 513}, (_, i) => {
    const name = 'item' + i;
    project.module(name + '.d.ts', 'export type A' + i + ' = number;');
    return "export * from './" + name + ".js';";
  });
  project.module('barrel.d.ts', star);
  project.module('barrel.js', forwarded);
  project.module('index.js', "export * from './barrel.js';");
  const check = (count: number, mode: Mode) => {
    project.module(
      'index.d.ts',
      before.slice(0, count).join('\n') + "\nexport * from './barrel.js';"
    );
    return project.fresh(mode);
  };
  for (const mode of modes) {
    unavailable(await check(before.length, mode));
    verified(await check(2, mode), project.source);
  }
});

test('only a single exported value is allowed alongside types', async (t) => {
  const project = setup(t);
  project.module(
    'lib/panel.d.ts',
    project.declared.replace('export interface', 'interface') +
      'export type {Labels};'
  );
  verified(await project.fresh('lazy'), project.source);
  project.module('lib/panel.d.ts', project.declared);
  for (const value of [
    'export default class extends LitElement {}',
    'export default class Extra extends LitElement {}',
    'export const Extra = class extends LitElement {}',
    'export * as Extra from "./other.js";',
    'export default Panel;',
  ]) {
    project.module('lib/panel.js', project.runtime + value);
    unavailable(await project.fresh('lazy'));
  }
});

test('verified heritage precedes any contribution from a candidate leaf', async (t) => {
  const project = setup(t);
  project.module(
    'other.d.ts',
    "import {LitElement} from 'lit';export declare class Other extends LitElement {} declare global {interface HTMLElementTagNameMap {'x-other':Other}}"
  );
  project.module(
    'other.js',
    "import {LitElement} from 'lit';export class Other extends LitElement {}"
  );
  project.write('app/view.ts', "import 'panels/other';\n" + project.source);
  for (const body of [
    project.runtime.replace('extends LitElement', 'extends Other'),
    project.runtime.replace(
      "{LitElement} from 'lit'",
      "{Other as LitElement} from '../other.js'"
    ),
    project.runtime.replace(
      "{LitElement} from 'lit'",
      "{ReactiveElement as LitElement} from 'lit'"
    ),
    project.runtime.replace(
      'extends LitElement',
      'extends decorate(LitElement)'
    ),
  ]) {
    project.module(
      'lib/panel.js',
      body +
        "import {Other} from '../other.js';customElements.define('x-leak',Other);"
    );
    for (const mode of modes) {
      const rejected = await project.fresh(mode);
      assert.ok(rejected.other);
      assert.ok(!rejected.leaked);
      unavailable(rejected);
    }
  }
});

test('a redirected or type-only wrapper cannot introduce a value route', async (t) => {
  const project = setup(t);
  const outer = "export {Panel} from './barrel.js';";
  project.module('barrel.d.ts', star);
  project.module('barrel.js', forwarded);
  project.module('index.js', outer);
  project.module('index.d.ts', outer.replace('export', 'export type'));
  unavailable(await project.fresh('lazy'));
  project.module('index.d.ts', outer);
  project.module('index.js', outer.replace('export', 'export type'));
  unavailable(await project.fresh('lazy'));
  project.module('clean.d.ts', outer);
  project.module('clean.js', outer);
  project.module('index.js', outer);
  const moved = project.module('other/index.js', outer);
  unlinkSync(project.barrel);
  symlinkSync(moved, project.barrel, 'file');
  for (const mode of modes) {
    project.write('app/view.ts', project.source);
    unavailable(await project.fresh(mode));
    const valid = "import 'panels/clean';\n";
    for (const src of [valid + project.source, project.source + '\n' + valid]) {
      project.write('app/view.ts', src);
      verified(await project.fresh(mode), src);
    }
  }
});

test('a flattened import must include the plain side-effect edge', async (t) => {
  const project = setup(t, 'loaded');
  project.module(
    'index.js',
    "import './barrel.js' with {type:'json'};import {Panel} from './lib/panel.js';export class Child extends Panel {}"
  );
  unavailable(await project.fresh('lazy'));
});

test('a linked outer wrapper cannot displace an independently verified subclass', async (t) => {
  const project = setup(t, 'loaded');
  const outer = "export {Child} from './child.js';";
  for (const ext of ['.js', '.d.ts']) {
    renameSync(project.path('index' + ext), project.path('child' + ext));
    project.module('clean' + ext, outer);
  }
  project.module('index.d.ts', outer);
  const moved = project.module('other/index.js', outer);
  symlinkSync(moved, project.path('index.js'), 'file');
  for (const mode of modes) {
    project.write('app/view.ts', project.source);
    unavailable(await project.fresh(mode));
    const valid = "import 'panels/clean';\n";
    for (const src of [valid + project.source, project.source + '\n' + valid]) {
      project.write('app/view.ts', src);
      verified(await project.fresh(mode), src);
    }
  }
});

for (const exports of [star, direct])
  test(
    'removing and restoring a declaration invalidates inherited evidence for ' +
      exports,
    async (t) => {
      const project = setup(t, 'loaded');
      project.module('barrel.d.ts', exports);
      for (const mode of modes) {
        const {check, registry, work} = await project.open(mode);
        try {
          const initial = await check();
          verified(initial, project.source);
          const before = {...work};
          await registry.update([]);
          assert.deepEqual(await check(), initial);
          assert.deepEqual(work, before);
          for (const file of ['barrel.d.ts', 'lib/panel.d.ts']) {
            const path = project.path(file);
            const text = readFileSync(path, 'utf8');
            unlinkSync(path);
            await registry.update([]);
            const missing = await check();
            assert.ok(!missing.names.includes('quantity'));
            assert.deepEqual(missing, await project.fresh(mode));
            project.module(file, text);
            await registry.update([]);
            assert.deepEqual(await check(), initial);
          }
        } finally {
          await registry.dispose();
        }
      }
    }
  );

for (const length of [24, 25])
  test(
    'a visit through ' + length + ' barrels does not displace a shorter route',
    async (t) => {
      const project = setup(t);
      project.module('barrel.d.ts', star);
      project.module('barrel.js', forwarded);
      for (let i = 0; i < length; i++) {
        const name = i === 0 ? 'index' : 'step' + i;
        const target = i === length - 1 ? 'barrel' : 'step' + (i + 1);
        const edge = "export * from './" + target + ".js';";
        project.module(name + '.d.ts', edge);
        project.module(name + '.js', edge);
      }
      for (const mode of modes) {
        project.write('app/view.ts', project.source);
        const limited = await project.fresh(mode);
        unavailable(limited);
        for (const directEntry of [
          "import 'panels/barrel';\n",
          "import 'panels/step';\n",
        ])
          for (const src of [
            directEntry + project.source,
            project.source + '\n' + directEntry,
          ]) {
            project.write('app/view.ts', src);
            verified(await project.fresh(mode), src);
          }
      }
    }
  );

function installMixedPanel(project: ReturnType<typeof setup>) {
  project.module(
    'lib/mix.d.ts',
    `
    import {LitElement} from 'lit';
    export declare class Data { active:boolean; }
    export type Ctor<T> = new (...args: any[]) => T;
    export declare const mix: <T extends Ctor<LitElement>>(Base:T)=> Ctor<Data> & T;
  `
  );
  project.module(
    'lib/mix.js',
    'export function mix(Base){return class extends Base {}}'
  );
  project.module(
    'lib/panel.d.ts',
    project.declared.replace(
      'export declare class Panel extends LitElement',
      `
    type Ctor<T> = new (...args:any[])=>T;
    declare const Parent:Ctor<import('./mix.js').Data> & typeof LitElement;
    export declare class Panel extends Parent`
    )
  );
  const runtime =
    "import {mix} from './mix.js';" +
    project.runtime.replace('extends LitElement', 'extends mix(LitElement)');
  project.module('lib/panel.js', runtime);
  return runtime;
}

test('a verified mixin must preserve the declared imported class', async (t) => {
  const project = setup(t);
  const runtime = installMixedPanel(project);
  for (const mode of modes) {
    project.module('lib/panel.js', runtime);
    verified(await project.fresh(mode), project.source);
    project.module(
      'lib/panel.js',
      runtime.replace('mix(LitElement)', 'wrong(LitElement)')
    );
    unavailable(await project.fresh(mode));
  }
});

test('a flattened import cannot lend a mixin proof to a different file for the same declaration', async (t) => {
  const project = setup(t, 'loaded');
  const runtime = installMixedPanel(project);
  const json = JSON.parse(readFileSync(project.path('package.json'), 'utf8'));
  json.exports['./alternate'] = {
    types: './lib/panel.d.ts',
    default: './lib/alternate.js',
  };
  project.module('package.json', JSON.stringify(json));
  project.module(
    'index.js',
    "import './barrel.js';import {Panel} from './lib/alternate.js';export class Child extends Panel {}"
  );
  project.module(
    'lib/alternate.js',
    runtime.replace('mix(LitElement)', 'wrong(LitElement)')
  );
  const other = "import 'panels/alternate';\n";
  for (const src of [other + project.source, project.source + '\n' + other]) {
    project.write('app/view.ts', src);
    unavailable(await project.fresh('lazy'));
  }
});

test('import attributes on a direct base import block the proof', async (t) => {
  const project = setup(t, 'loaded');
  project.module(
    'index.js',
    "import './barrel.js';import {Panel} from './lib/panel.js' with {type:'json'};export class Child extends Panel {}"
  );
  unavailable(await project.fresh('lazy'));
});

test('changed declaration types replace inherited types and respect overlay priority', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const original = readFileSync(project.path(file), 'utf8');
  for (const mode of modes) {
    const {check, registry} = await project.open(mode);
    try {
      const initial = await check();
      verified(initial, project.source);
      project.module(file, original.replace('count: number', 'count: string'));
      await registry.update([]);
      const changed = await check();
      assert.notDeepEqual(changed, initial);
      assert.deepEqual(changed, await project.fresh(mode));
      await registry.update([{fileName: project.path(file), text: original}]);
      assert.deepEqual(await check(), initial);
      project.module(file, original.replace('count: number', 'count: boolean'));
      await registry.update([]);
      assert.deepEqual(await check(), initial);
      unlinkSync(project.path(file));
      await registry.update([]);
      // The overlay still supplies the write type. A missing physical file
      // cannot corroborate the installed JavaScript attribute mapping.
      const missing = await check();
      unavailable(missing);
      const reopened = await project.open(mode);
      try {
        await reopened.registry.update([
          {fileName: project.path(file), text: original},
        ]);
        assert.deepEqual(missing, await reopened.check());
      } finally {
        await reopened.registry.dispose();
      }
      project.module(file, original);
      await registry.removeOverlays([project.path(file)]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('denial or cancellation does not commit an obsolete declaration', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const path = project.path(file);
  const text = readFileSync(path, 'utf8');
  for (const mode of modes) {
    let deny = false;
    let cancel: AbortController | undefined;
    const metadata: MetadataOptions = {
      allowRead(file) {
        if (file !== path) return true;
        cancel?.abort();
        return !deny;
      },
    };
    const {registry, check} = await project.open(mode, metadata);
    try {
      const initial = await check();
      verified(initial, project.source);
      const view = registry.current();
      project.module(file, text.replace('count: number', 'count: string'));
      cancel = new AbortController();
      await assert.rejects(registry.update([], {signal: cancel.signal}), {
        name: 'AbortError',
      });
      assert.equal(registry.current(), view);
      cancel = undefined;
      await registry.update([]);
      assert.deepEqual(await check(), await project.fresh(mode, metadata));
      deny = true;
      unlinkSync(path);
      await registry.update([]);
      assert.deepEqual(await check(), await project.fresh(mode, metadata));
      project.module(file, text);
      await registry.update([]);
      assert.deepEqual(await check(), await project.fresh(mode, metadata));
      deny = false;
      await registry.update([]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('refresh checks reached mixin declarations as well as the exported class', async (t) => {
  const project = setup(t);
  installMixedPanel(project);
  const original = readFileSync(project.path('lib/mix.d.ts'), 'utf8');
  for (const mode of modes) {
    const {check, registry} = await project.open(mode);
    try {
      const initial = await check();
      verified(initial, project.source);
      project.module(
        'lib/mix.d.ts',
        original.replace(
          'Ctor<LitElement>',
          'Ctor<LitElement & { missing: boolean }>'
        )
      );
      await registry.update([]);
      const updated = await check();
      unavailable(updated);
      assert.deepEqual(updated, await project.fresh(mode));
      project.module('lib/mix.d.ts', original);
      await registry.update([]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('missing JavaScript cannot make a declaration change invisible', async (t) => {
  const project = setup(t);
  unlinkSync(project.leaf);
  const file = 'lib/panel.d.ts';
  project.write(
    'app/view.ts',
    project.source.replace("import 'panels';", "import 'panels/leaf';")
  );
  for (const mode of modes) {
    const {registry, check} = await project.open(mode);
    try {
      const initial = await check();
      project.module(
        file,
        project.declared.replace('count: number', 'count: string')
      );
      await registry.update([]);
      const updated = await check();
      assert.notDeepEqual(updated, initial);
      assert.deepEqual(updated, await project.fresh(mode));
      project.module(file, project.declared);
      await registry.update([]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('a failed attempt cannot publish its graph or discard the prior watch', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const original = readFileSync(project.path(file), 'utf8');
  for (const mode of modes) {
    const {registry, check} = await project.open(mode);
    try {
      const initial = await check();
      const view = registry.current();
      project.module(file, original.replace('count: number', 'count: string'));
      const requireSDK = createRequire(
        new URL('../packages/cem-analyzer/dist/index.js', import.meta.url)
      );
      const {API}: typeof import('typescript/async') = await import(
        requireSDK.resolve('typescript/async')
      );
      const create = vi.spyOn(API.prototype, 'createSnapshot');
      try {
        create.mockRejectedValueOnce(new Error('interrupted rebuild'));
        await assert.rejects(registry.update([]), /interrupted rebuild/);
      } finally {
        create.mockRestore();
      }
      assert.equal(registry.current(), view);
      assert.deepEqual(await check(), initial);
      await registry.update([]);
      const changed = await check();
      assert.notDeepEqual(changed, initial);
      assert.deepEqual(changed, await project.fresh(mode));
      project.module(file, original);
    } finally {
      await registry.dispose();
    }
  }
});

test('a late abort cannot commit the result of a deleted declaration', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const path = project.path(file),
    text = readFileSync(path, 'utf8');
  for (const mode of modes) {
    let controller: AbortController | undefined;
    let attempts = 0;
    const {registry, check} = await project.open(mode, {
      allowRead(file) {
        if (controller && file === path && ++attempts === 2) controller.abort();
        return true;
      },
    });
    try {
      const initial = await check();
      const view = registry.current();
      unlinkSync(path);
      controller = new AbortController();
      await assert.rejects(registry.update([], {signal: controller.signal}), {
        name: 'AbortError',
      });
      controller = undefined;
      assert.equal(registry.current(), view);
      await registry.update([]);
      assert.deepEqual(await check(), await project.fresh(mode));
      project.module(file, text);
      await registry.update([]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('a restoration during a rebuild cannot stamp a missing graph as current', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const path = project.path(file),
    text = readFileSync(path, 'utf8');
  for (const mode of modes) {
    let attempts = 0,
      active = false;
    const {registry, check} = await project.open(mode, {
      allowRead(fileName) {
        if (active && fileName === path && ++attempts === 2)
          project.module(file, text);
        return true;
      },
    });
    try {
      const initial = await check();
      const view = registry.current();
      unlinkSync(path);
      active = true;
      await assert.rejects(registry.update([]), {name: 'AbortError'});
      active = false;
      assert.equal(registry.current(), view);
      await registry.update([]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('declaration content alone can withdraw and restore a matching star', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'barrel.d.ts';
  for (const mode of modes) {
    const {check, registry} = await project.open(mode);
    try {
      const initial = await check();
      verified(initial, project.source);
      project.module(file, star + ' export interface Side {}');
      await registry.update([]);
      const ambiguous = await check();
      unavailable(ambiguous);
      assert.deepEqual(ambiguous, await project.fresh(mode));
      project.module(file, star);
      await registry.update([]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

for (const input of ['existing', 'new'] as const)
  test(
    'changes to ' +
      input +
      ' inputs during barrel resolution abort publication',
    async (t) => {
      const project = setup(t);
      const target = input === 'new' ? 'lib/other.d.ts' : 'lib/panel.d.ts';
      if (input === 'new') {
        project.module(target, project.declared);
        project.module('lib/other.js', project.runtime);
      }
      for (const mode of modes) {
        let active = false,
          reads = 0;
        const {registry, check} = await project.open(mode, {
          allowRead(file) {
            if (active && file === project.path(target) && ++reads === 2)
              project.module(
                target,
                project.declared.replace('count: number', 'count: string')
              );
            return true;
          },
        });
        try {
          const initial = await check();
          verified(initial, project.source);
          const view = registry.current();
          if (input === 'new') {
            project.module('index.d.ts', star.replace('panel.js', 'other.js'));
            project.module(
              'index.js',
              forwarded.replace('panel.js', 'other.js')
            );
          } else project.module('index.js', direct);
          active = true;
          await assert.rejects(registry.update([]), {name: 'AbortError'});
          active = false;
          assert.equal(registry.current(), view);
          await registry.update([]);
          const current = await check();
          assert.notDeepEqual(current, initial);
          assert.deepEqual(current, await project.fresh(mode));
          project.module('index.d.ts', star);
          project.module('index.js', forwarded);
          project.module(target, project.declared);
        } finally {
          await registry.dispose();
        }
      }
    }
  );

test('an unchanged refresh must confirm declaration continuity before reuse', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const original = readFileSync(project.path(file), 'utf8');
  for (const mode of modes) {
    let active = false,
      reads = 0;
    const {check, registry} = await project.open(mode, {
      allowRead(path) {
        if (active && path === project.path(file) && ++reads === 2)
          project.module(
            file,
            original.replace('count: number', 'count: string')
          );
        return true;
      },
    });
    try {
      const initial = await check();
      const view = registry.current();
      active = true;
      await assert.rejects(registry.update([]), {name: 'AbortError'});
      active = false;
      assert.equal(registry.current(), view);
      await registry.update([]);
      const next = await check();
      assert.notDeepEqual(next, initial);
      assert.deepEqual(next, await project.fresh(mode));
      project.module(file, original);
    } finally {
      await registry.dispose();
    }
  }
});

test('a concurrent template overlay cannot retain the previous installed write type', async (t) => {
  const project = setup(t, 'loaded');
  const file = 'lib/panel.d.ts';
  const original = readFileSync(project.path(file), 'utf8');
  for (const mode of modes) {
    const fileName = project.write('app/view.ts', project.source);
    const {registry, check, work} = await project.open(mode);
    try {
      const initial = await check();
      const tracked = {...work};
      const text = '\n' + project.source;
      await registry.update([{fileName, text}]);
      verified(await check(), text);
      assert.deepEqual(work, tracked);
      project.module(file, original.replace('count: number', 'count: string'));
      const updated = text + '\n';
      await registry.update([{fileName, text: updated}]);
      const current = await check();
      assert.equal(current.diagnostics.length, 1);
      project.write('app/view.ts', updated);
      assert.deepEqual(current, await project.fresh(mode));
      project.module(file, original);
      await registry.update([{fileName, text: project.source}]);
      assert.deepEqual(await check(), initial);
    } finally {
      await registry.dispose();
    }
  }
});

test('a star and matching value export cannot cross the package root', async (t) => {
  const project = setup(t);
  project.module('index.d.ts', "export * from '../outside.js';");
  project.module('index.js', "export {Panel} from '../outside.js';");
  project.module(
    'other.d.ts',
    "import {LitElement} from 'lit';export declare class Other extends LitElement {} declare global {interface HTMLElementTagNameMap {'x-other':Other}}"
  );
  project.module(
    'other.js',
    "import {LitElement} from 'lit';export class Other extends LitElement {}"
  );
  project.write('node_modules/outside.d.ts', project.declared);
  project.write(
    'node_modules/outside.js',
    project.runtime +
      "import {Other} from './panels/other.js';customElements.define('x-leak',Other);"
  );
  const extra = "import 'panels/other';\n";
  for (const src of [extra + project.source, project.source + '\n' + extra]) {
    project.write('app/view.ts', src);
    for (const mode of modes) {
      const row = await project.fresh(mode);
      assert.ok(row.other);
      assert.ok(!row.leaked && !row.names.includes('quantity'));
      assert.deepEqual(
        row.diagnostics.map((d) => d.source),
        [mismatch]
      );
    }
  }
});

test('an entry reached after the file limit cannot establish complete attributes', async (t) => {
  const project = setup(t);
  project.write(
    'node_modules/first/package.json',
    '{"name":"first","version":"1.0.0","type":"module","main":"./index.js","types":"./index.d.ts"}'
  );
  const names = Array.from({length: 511}, (_, index) => {
    const name = 'item' + index;
    project.write(
      'node_modules/first/' + name + '.d.ts',
      'export type T' + index + ' = number;'
    );
    return "export * from './" + name + ".js';";
  });
  project.write('node_modules/first/index.d.ts', names.join('\n'));
  project.write('node_modules/first/index.js', 'export {};');
  project.write('app/view.ts', "import 'first';\n" + project.source);
  for (const mode of modes) unavailable(await project.fresh(mode));
});

test('a depth-limited flattened lookup cannot displace a shorter named route', async (t) => {
  const project = setup(t, 'loaded');
  project.module('barrel.d.ts', direct);
  for (const ext of ['.js', '.d.ts']) {
    renameSync(project.path('index' + ext), project.path('step23' + ext));
    for (let i = 0; i < 23; i++) {
      const name = i === 0 ? 'index' : 'step' + i;
      project.module(name + ext, "export * from './step" + (i + 1) + ".js';");
    }
  }
  for (const mode of modes) {
    project.write('app/view.ts', project.source);
    unavailable(await project.fresh(mode));
    const short = "import 'panels/step';\n";
    for (const src of [short + project.source, project.source + '\n' + short]) {
      project.write('app/view.ts', src);
      verified(await project.fresh(mode), src);
    }
  }
});

for (const form of ['direct', 'pair'] as const)
  test(
    'a matching named ' + form + ' route follows declaration changes',
    async (t) => {
      const project = setup(t, form);
      project.module('index.d.ts', direct);
      const target = 'lib/other.d.ts';
      const renamed = direct.replace('panel.js', 'other.js');
      const other = project.declared.replace('count: number', 'count: string');
      for (const mode of modes) {
        project.module(target, other);
        const {check, registry} = await project.open(mode);
        try {
          const initial = await check();
          verified(initial, project.source);
          const changed = async () => {
            await registry.update([]);
            const row = await check();
            assert.deepEqual(row, await project.fresh(mode));
            return row;
          };
          project.module('index.d.ts', renamed);
          const redirected = await changed();
          assert.ok(
            redirected.present && !redirected.names.includes('quantity')
          );
          assert.deepEqual(redirected.diagnostics, []);
          unlinkSync(project.path(target));
          assert.ok(!(await changed()).present);
          project.module(target, other);
          assert.deepEqual(await changed(), redirected);
          project.module('index.d.ts', direct);
          assert.deepEqual(await changed(), initial);
        } finally {
          await registry.dispose();
        }
      }
    }
  );
