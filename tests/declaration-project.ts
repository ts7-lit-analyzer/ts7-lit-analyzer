import assert from 'node:assert/strict';
import {mkdirSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {type TestContext} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
  type MetadataOptions,
} from '../packages/analyzer-core/dist/index.js';
import {createTestProject} from './project-builder.js';

export const star = "export * from './lib/panel.js';";
export const direct = "export {Panel} from './lib/panel.js';";
export const forwarded =
  "import {Panel} from './lib/panel.js'; export {Panel};";
export const declaration = `
import {LitElement} from 'lit';
export interface Labels { title: string; }
export declare class Panel extends LitElement {
  count: number;
  disabledField: string;
  readonly serial: number;
  scale: number;
}
`;
export const implementation = `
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
export const mismatch = 'no-incompatible-type-binding';
const unknown = 'unknown-template-member';
export const modes = ['lazy', 'eager'] as const;
export type Mode = (typeof modes)[number];
type Form = 'direct' | 'pair' | 'loaded' | 'skipped';

export function setup(
  t: TestContext,
  form: Form = 'pair',
  linked = false,
  additionalRoots: string[] = []
) {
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
      files: ['view.ts', ...additionalRoots],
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
  async function open(
    eagerness: Mode,
    metadata: MetadataOptions = {},
    collectTiming = false
  ) {
    const work = {reads: 0, parses: 0};
    const registry = await createRegistrySession({
      mode: 'consumer',
      configFileName,
      collectTiming,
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
    file,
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
export function verified(row: State, source: string) {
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

export function unavailable(row: State) {
  assert.ok(row.present);
  assert.ok(!row.names.includes('quantity'));
  assert.deepEqual(
    row.diagnostics.map((d) => d.source),
    [mismatch]
  );
  assert.deepEqual(row.codes, [unknown, unknown]);
}
