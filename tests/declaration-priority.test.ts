import assert from 'node:assert/strict';
import {unlinkSync} from 'node:fs';
import {test} from 'vitest';
import type {LazyRegistrySession} from '../packages/analyzer-core/dist/index.js';
import {
  direct,
  declaration,
  modes,
  setup,
  unavailable,
  verified,
} from './declaration-project.js';

const erased = "export type {Panel} from './lib/panel.js';";
const load = "import 'panels/leaf';\n";

function fill(project: ReturnType<typeof setup>, limit: 'files' | 'names') {
  if (limit === 'files') {
    return Array.from({length: 513}, (_, i) => {
      project.module(
        'types' + i + '.d.ts',
        'export interface Data' + i + ' {}'
      );
      return 'export type {Data' + i + "} from './types" + i + ".js';";
    }).join('\n');
  }
  const names = Array.from({length: 4097}, (_, i) => 'T' + i);
  project.module(
    'types.d.ts',
    names.map((n) => 'export type ' + n + ' = string;').join('\n')
  );
  return (
    'export {' +
    names.map((n) => 'type ' + n).join(',') +
    "} from './types.js';"
  );
}

for (const limit of ['files', 'names'] as const) {
  test(
    'erased names do not consume the ' + limit + ' budget before value routes',
    async (t) => {
      const p = setup(t, 'direct');
      const before = fill(p, limit);
      const omitted = p.module(
        limit === 'files' ? 'types0.js' : 'types.js',
        'export {};'
      );
      p.module(
        'lib/panel.d.ts',
        p.declared.replace('count: number;', 'active: boolean; count: number;')
      );
      p.module(
        'lib/panel.js',
        p.runtime.replace(
          'count: {',
          "active: {type: Boolean, attribute: 'raised'}, count: {"
        )
      );
      const source = p.source + '\nhtml`<x-panel ?raised=${true}></x-panel>`;';
      for (const mode of modes) {
        for (const separate of [false, true]) {
          p.module('index.d.ts', before + '\n' + (separate ? erased : direct));
          p.module('index.js', separate ? 'export {};' : direct);
          const src = source + (separate ? '\n' + load : '');
          p.write('app/view.ts', src);
          const reads = new Set<string>();
          const {check, registry, work} = await p.open(mode, {
            allowRead(path) {
              reads.add(path);
              return true;
            },
          });
          try {
            const first = await check();
            verified(first, src);
            assert.ok(first.names.includes('raised'));
            const configuration = registry
              .current()
              ?.byTagName('x-panel')
              ?.memberConfigurations?.find((c) => c.memberName === 'active');
            assert.deepEqual(
              configuration?.options.find((o) => o.name === 'type')?.value,
              {kind: 'reference', name: 'Boolean'}
            );
            assert.ok(reads.has(p.leaf));
            assert.ok(!reads.has(omitted));
            for (const path of reads)
              assert.doesNotMatch(path, /[\\/]types\d*\.js$/);
            const snapshot = {...work};
            assert.deepEqual(await check(), first);
            assert.deepEqual(work, snapshot);
          } finally {
            await registry.dispose();
          }
        }
      }
    }
  );

  test(
    'an omitted class beyond the ' + limit + ' limit stays incomplete',
    async (t) => {
      const p = setup(t);
      p.module('index.d.ts', fill(p, limit) + '\n' + erased);
      p.module('index.js', 'export {};');
      p.module('lib/panel.js', p.runtime.replace('x-panel', 'x-leak'));
      for (const mode of modes) {
        const row = await p.fresh(mode);
        unavailable(row);
        assert.equal(row.leaked, false);
      }
    }
  );
}

for (const mode of modes) {
  test(
    mode +
      ' keeps mixed type specifiers separate from value and mismatched exports',
    async (t) => {
      const p = setup(t, 'direct');
      p.module(
        'index.d.ts',
        "export {type Labels as B, Panel} from './lib/panel.js';"
      );
      p.module('lib/panel.js', p.runtime + 'export class Other {}');
      for (const js of [
        direct,
        "export {Other as B, Panel} from './lib/panel.js';",
      ]) {
        p.module('index.js', js);
        verified(await p.fresh(mode), p.source);
      }
      p.module(
        'index.d.ts',
        fill(p, 'names') + "\nexport {type Panel as B} from './lib/panel.js';"
      );
      p.module('index.js', "export {Other as B} from './lib/panel.js';");
      unavailable(await p.fresh(mode));
      p.module('index.js', "export {Panel as B} from './lib/panel.js';");
      verified(await p.fresh(mode), p.source);
    }
  );

  test(
    mode +
      ' preserves independent entry and side-effect registrations in either order',
    async (t) => {
      const p = setup(t);
      p.module(
        'index.d.ts',
        "import type {Panel} from './lib/panel.js'; export {Panel};"
      );
      p.module('index.js', 'export {};');
      p.module('lib/panel.js', p.runtime.replace('x-panel', 'x-other'));
      const alone = await p.fresh(mode);
      unavailable(alone);
      assert.equal(alone.other, false);
      for (const src of [load + p.source, p.source + '\n' + load]) {
        p.write('app/view.ts', src);
        const independent = await p.fresh(mode);
        verified(independent, src);
        assert.equal(independent.other, true);
      }
      p.write('app/view.ts', p.source);
      const effect = "import './lib/panel.js';";
      p.module('index.d.ts', erased + effect);
      p.module('index.js', effect);
      const loaded = await p.fresh(mode);
      verified(loaded, p.source);
      assert.equal(loaded.other, true);
    }
  );

  test(
    mode + ' withdraws and restores the value route across empty updates',
    async (t) => {
      const p = setup(t, 'direct');
      p.module('index.d.ts', direct);
      const {check, registry} = await p.open(mode);
      try {
        verified(await check(), p.source);
        for (const present of [false, true]) {
          p.module('index.d.ts', present ? direct : erased);
          p.module('index.js', present ? direct : 'export {};');
          await registry.update([]);
          const row = await check();
          if (present) verified(row, p.source);
          else unavailable(row);
          assert.deepEqual(row, await p.fresh(mode));
        }
      } finally {
        await registry.dispose();
      }
    }
  );
}

for (const mode of modes)
  for (const inherit of [false, true])
    test(
      mode +
        ' observes a displaced declaration for ' +
        (inherit ? 'an inherited' : 'a direct') +
        ' binding',
      async (t) => {
        const p = setup(t);
        const before = fill(p, 'files').split('\n').slice(0, 510).join('\n');
        const value = "export {Other} from './other.js';";
        p.module('other.d.ts', 'export declare class Other {}');
        p.module('other.js', 'export class Other {}');
        p.module('index.d.ts', before + '\n' + erased + value);
        p.module('index.js', value);
        const panel = inherit ? declaration : p.declared;
        p.module('lib/panel.d.ts', panel);
        if (inherit)
          p.write(
            'app/view.ts',
            "import type {Panel} from 'panels'; declare class Derived extends Panel {} " +
              "declare global { interface HTMLElementTagNameMap { 'x-derived': Derived } }\n" +
              p.source.replaceAll('x-panel', 'x-derived')
          );
        const {check, registry} = await p.open(mode);
        try {
          const first = await check();
          assert.deepEqual(first.codes, [
            'unknown-template-member',
            'unknown-template-member',
          ]);
          assert.deepEqual(
            first.diagnostics.map((d) => d.source),
            ['no-incompatible-type-binding']
          );
          p.module(
            'lib/panel.d.ts',
            panel.replace('count: number', 'count: string')
          );
          await registry.update([]);
          const next = await check();
          assert.deepEqual(next, await p.fresh(mode));
          assert.deepEqual(next.diagnostics, []);
          assert.deepEqual(next.codes, first.codes);
          unlinkSync(p.path('lib/panel.d.ts'));
          await registry.update([]);
          assert.deepEqual(await check(), await p.fresh(mode));
          p.module('lib/panel.d.ts', panel);
          await registry.update([]);
          assert.deepEqual(await check(), first);
          p.module(
            'lib/panel.d.ts',
            panel.replace('count: number', 'count: string')
          );
          await registry.update([]);
          p.module('lib/panel.d.ts', panel);
          await registry.update([]);
          assert.deepEqual(await check(), first);
        } finally {
          await registry.dispose();
        }
      }
    );

test('dropping the package restores isolated edit reuse after overflow', async (t) => {
  const p = setup(t);
  p.module('index.d.ts', fill(p, 'files') + '\n' + erased);
  p.module('index.js', 'export {};');
  p.write('app/widgets.ts', 'export class Widget extends HTMLElement {}');
  const {check, registry} = await p.open('lazy', {}, true);
  try {
    unavailable(await check());
    const text =
      "import {html} from 'lit';\nimport './widgets.js';\nexport const items = ['one'];";
    await registry.update([{fileName: p.file, text}]);
    await registry.resetTimingInfo();
    await registry.update([
      {fileName: p.file, text: text.replace('one', 'two')},
    ]);
    const {totals} = await registry.getTimingInfo();
    assert.equal(totals.sourceFilesFetched, 1);
  } finally {
    await registry.dispose();
  }
});

for (const importer of ['view', 'unopened'])
  test(
    'lazy scope changes keep the displaced declaration from ' + importer,
    async (t) => {
      const p = setup(t, 'direct', false, ['register.ts']);
      const second = p.write(
        'app/register.ts',
        importer === 'unopened' ? "import 'panels';" : 'export const extra = 1;'
      );
      if (importer === 'unopened')
        p.write('app/view.ts', p.source.replace("import 'panels';", ''));
      p.module('index.d.ts', fill(p, 'files') + '\n' + erased);
      p.module('index.js', 'export {};');
      const {check, registry} = await p.open('lazy');
      try {
        unavailable(await check());
        if (importer === 'view') {
          p.module('index.js', 'export const changed=true;');
          await (registry as LazyRegistrySession).collectScope([second]);
        } else {
          unlinkSync(p.path('lib/panel.d.ts'));
          await registry.update([]);
        }
        p.module(
          'lib/panel.d.ts',
          p.declared.replace('count: number', 'count: string')
        );
        await registry.update([]);
        const now = await check();
        assert.deepEqual(now, await p.fresh('lazy'));
        assert.deepEqual(now.diagnostics, []);
      } finally {
        await registry.dispose();
      }
    }
  );

test('unrelated imports cannot pin two retired packages or hide an active one', async (t) => {
  const p = setup(t);
  p.module('index.d.ts', fill(p, 'files') + '\n' + erased);
  p.module('index.js', 'export {};');
  const write = (file: string, text: string) =>
    p.write('node_modules/cards/' + file, text);
  const pkg = write(
    'package.json',
    JSON.stringify({
      name: 'cards',
      version: '1.0.0',
      type: 'module',
      types: './index.d.ts',
      main: './index.js',
    })
  );
  write('index.d.ts', "export type {Card} from './card.js';");
  write('index.js', 'export {};');
  const card = p.declared
    .replaceAll('Panel', 'Card')
    .replace('x-panel', 'x-card');
  write('card.d.ts', card);
  p.write(
    'app/view.ts',
    p.source +
      "\nimport 'cards';\nhtml`<x-card quantity=\"2\" .count=${'bad'}></x-card>`;"
  );
  const deny = new Set<string>();
  const metadata = {allowRead: (path: string) => !deny.has(path)};
  const {check, registry} = await p.open('lazy', metadata, true);
  try {
    assert.equal((await check()).diagnostics.length, 2);
    deny.add(p.path('package.json'));
    deny.add(pkg);
    await registry.update([]);
    write('card.d.ts', card.replace('count: number', 'count: string'));
    p.module(
      'lib/panel.d.ts',
      p.declared.replace('count: number', 'count: string')
    );
    await registry.update([]);
    const current = await check();
    assert.deepEqual(current, await p.fresh('lazy', metadata));
    assert.deepEqual(current.diagnostics, []);
    const text =
      "import {html} from 'lit';\nimport './lib/panel.js';\nexport const items = ['one'];";
    await registry.update([{fileName: p.file, text}]);
    await registry.resetTimingInfo();
    await registry.update([
      {fileName: p.file, text: text.replace('one', 'two')},
    ]);
    const {totals} = await registry.getTimingInfo();
    assert.equal(totals.sourceFilesFetched, 1);
  } finally {
    await registry.dispose();
  }
});

test('a change before lazy scope expansion cannot replace the original stamp', async (t) => {
  const p = setup(t, 'direct', false, ['additional.ts']);
  const extra = p.write('app/additional.ts', 'export const item = 1;');
  p.module('index.d.ts', erased);
  p.module('index.js', 'export {};');
  const {check, registry} = await p.open('lazy');
  try {
    unavailable(await check());
    p.module(
      'lib/panel.d.ts',
      p.declared.replace('count: number', 'count: string')
    );
    p.module('index.js', 'export const item = 2;');
    await (registry as LazyRegistrySession).collectScope([extra]);
    await registry.update([]);
    assert.deepEqual(await check(), await p.fresh('lazy'));
  } finally {
    await registry.dispose();
  }
});

test('retains the exact missing entry across updates until it can be resolved again', async (t) => {
  const p = setup(t);
  const entry = fill(p, 'files') + '\n' + erased;
  p.module('index.d.ts', entry);
  p.module('index.js', 'export {};');
  const {check, registry} = await p.open('lazy');
  try {
    const first = await check();
    unavailable(first);
    unlinkSync(p.path('index.d.ts'));
    unlinkSync(p.path('index.js'));
    await registry.update([]);
    await registry.update([]);
    assert.deepEqual(await check(), await p.fresh('lazy'));
    p.module('index.d.ts', entry);
    p.module('index.js', 'export {};');
    await registry.update([]);
    assert.deepEqual(await check(), first);
  } finally {
    await registry.dispose();
  }
});

test('retiring all installed inputs releases a saturated import fallback', async (t) => {
  const p = setup(t);
  const entry = {types: './index.d.ts', default: './index.js'};
  p.module(
    'package.json',
    JSON.stringify({
      name: 'panels',
      version: '1.0.0',
      type: 'module',
      exports: {'.': entry, './*': entry},
    })
  );
  p.module('index.d.ts', fill(p, 'files') + '\n' + erased);
  p.module('index.js', 'export {};');
  p.write(
    'app/view.ts',
    p.source +
      '\n' +
      Array.from(
        {length: 513},
        (_, i) => "import 'panels/item" + i + "';"
      ).join('\n')
  );
  p.write('app/widgets.ts', 'export class Widget extends HTMLElement {}');
  const {check, registry} = await p.open('lazy', {}, true);
  try {
    unavailable(await check());
    unlinkSync(p.path('index.d.ts'));
    unlinkSync(p.path('index.js'));
    await registry.update([]);
    const text = "import './widgets.js';\nexport const items = ['one'];";
    await registry.update([{fileName: p.file, text}]);
    await registry.resetTimingInfo();
    await registry.update([
      {fileName: p.file, text: text.replace('one', 'two')},
    ]);
    const {totals} = await registry.getTimingInfo();
    assert.equal(totals.sourceFilesFetched, 1);
  } finally {
    await registry.dispose();
  }
});
