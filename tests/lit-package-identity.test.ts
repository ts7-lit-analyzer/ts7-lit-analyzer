import assert from 'node:assert/strict';
import {dirname, join} from 'node:path';
import {test} from 'vitest';
import {createTemplateAnalysisSession} from '../packages/analyzer-core/dist/index.js';
import {contextFor} from '../packages/analyzer-core/dist/project-context.js';
import {canonicalLanguage} from '../packages/analyzer-core/dist/template/semantics/lit-exports.js';
import {
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const manifest = 'node_modules/lit-html/package.json';
const owner = (name: string) =>
  JSON.stringify({name, type: 'module', version: '3.3.3'});
const tag = '(strings: TemplateStringsArray, ...values: unknown[]) => unknown';
const impostor = {
  [manifest]: owner('unrelated-widget'),
  'node_modules/lit-html/lit-html.d.ts': `export declare const html: ${tag}, svg: ${tag};`,
  'node_modules/lit-html/static.d.ts': `export declare const html: ${tag}, literal: ${tag};`,
  'node_modules/lit-html/directives/cache.d.ts':
    'export declare const cache: (value: string) => string;',
  'node_modules/lit-html/directives/live.d.ts':
    'export declare const live: (value: number) => string;',
  'node_modules/@lit/reactive-element/package.json': owner('other-styles'),
  'node_modules/@lit/reactive-element/css-tag.d.ts': `export declare const css: ${tag};`,
};
const placement = 'no-invalid-directive-binding';
const incompatible = 'no-incompatible-type-binding';

for (const mode of ['lazy', 'eager'] as const) {
  for (const [kind, request] of [
    ['default', "import h from './barrel.js';"],
    ['qualified', "import * as tags from 'lit'; import h = tags.html;"],
    ['assignment', "import h = require('./common.cjs');"],
    ['local', "import {html as h} from './local.js';"],
    ['local assignment', "import {h} from './assigned.js';"],
    ['exported assignment', "import {h} from './exported.js';"],
  ]) {
    test(`${mode} genuine Lit through a cold ${kind} alias`, async (t) => {
      const {analyze, registry} = await project(
        t,
        request + 'h`<input .value=${42}>`;',
        mode,
        {
          'barrel.ts': "import {html} from 'lit'; export default html;",
          'common.cts': "import {html} from 'lit'; export = html;",
          'local.ts': "import {html} from 'lit'; export {html};",
          'exported.ts':
            "import * as tags from 'lit'; export import h = tags.html;",
          'assigned.ts':
            "import * as tags from 'lit'; import h = tags.html; export {h};",
        }
      );
      const result = await analyze();
      assert.deepEqual(result.ids, [incompatible]);
      assert.deepEqual(result.codes, []);
      const [record] = await registry.extractTaggedTemplates(fileName);
      await contextFor(registry).read(
        registry.current()!,
        async ({program}) => {
          // Startup can only access the program before indexing.
          assert.equal(await canonicalLanguage({program}, record), 'html');
          for (const names of [['different'], ['lit-html', 'different']]) {
            assert.equal(
              await canonicalLanguage(
                {program, resolvedPackageNames: () => names},
                record
              ),
              undefined
            );
          }
        }
      );
    });
  }

  test(`${mode} conflicting literal and configured HTML exports lack canonical semantics`, async (t) => {
    const source = [
      imports,
      "import {html as view} from 'lit-html/lit-html.js';",
      "import {literal} from 'lit-html/static.js';",
      "import {html as fixed} from 'lit/static-html.js';",
      "class ListBox extends HTMLElement {items!: ('one'|'two')[];}",
      "customElements.define('list-box', ListBox);",
      "view`<list-box .items=${['one']}></list-box>`;",
      "html`<list-box .items=${['one']}></list-box>`;",
      'fixed`<${literal`button`} .value=${42}></button>`;',
    ].join('\n');
    const {analyze} = await project(t, source, mode, impostor);
    const result = await analyze({htmlTemplateTags: ['view']});
    assert.deepEqual(result.ids, [incompatible]);
    assert.deepEqual(result.names, ['items']);
    assert.equal(
      result.diagnostics[0].range.start,
      source.indexOf('.items') + 1
    );
    assert.ok(result.codes.includes('static-value-uncertainty'));
    const control = await project(t, source, mode, {
      ...impostor,
      [manifest]: owner('lit-html'),
    });
    const real = await control.analyze({htmlTemplateTags: ['view']});
    assert.deepEqual(real.codes, []);
    assert.deepEqual(real.names, ['value']);
  });

  test(`${mode} versionless package evidence and relative re-exports`, async (t) => {
    const source = [
      imports,
      "import {html as local, cache} from './relative.js';",
      'local`<input .value=${42}>`;',
      markup('<div title=${cache("hi")}></div>'),
    ].join('\n');
    for (const name of ['lit-html', 'unrelated-widget', '']) {
      const {analyze} = await project(t, source, mode, {
        ...impostor,
        [manifest]: JSON.stringify({name, type: 'module'}),
        'relative.ts':
          "export * from './node_modules/lit-html/lit-html.js'; export * from './node_modules/lit-html/directives/cache.js';",
      });
      const result = await analyze();
      assert.deepEqual(
        result.ids,
        name === 'lit-html' ? [incompatible, placement] : []
      );
      assert.deepEqual(result.codes, []);
    }
  });

  test(`${mode} copied tags require package evidence unless configured`, async (t) => {
    const source = [
      "import {copy as view, genuine} from './mixed.js';",
      "import {html as fixed} from 'lit-html/static.js';",
      "import {css} from '@lit/reactive-element/css-tag.js';",
      'view`<input .value=${42}>`;',
      'fixed`<input .value=${42}>`;',
      'css`div {color: red}`;',
    ].join('\n');
    const files = Object.fromEntries(
      Object.entries(impostor).filter(([key]) => !key.endsWith('/package.json'))
    );
    const {analyze} = await project(t, source, mode, {
      ...files,
      'mixed.ts':
        "export {html as copy} from './node_modules/lit-html/lit-html.js';export {html as genuine} from 'lit';",
    });
    const auto = await analyze();
    assert.deepEqual(auto.documents, []);
    assert.deepEqual(auto.cssDocuments, []);
    const explicit = await analyze({
      htmlTemplateTags: ['view'],
      cssTemplateTags: ['css'],
    });
    assert.equal(explicit.documents.length, 1);
    assert.equal(explicit.cssDocuments.length, 1);
    assert.deepEqual(explicit.ids, [incompatible]);
  });

  test(`${mode} conflicting packages keep their own function results and explicit languages`, async (t) => {
    const source = [
      imports,
      "import {html as view, svg} from 'lit-html/lit-html.js';",
      "import {html as fixed} from 'lit-html/static.js';",
      "import {css} from '@lit/reactive-element/css-tag.js';",
      "import {cache} from 'lit-html/directives/cache.js';",
      "import {live} from 'lit-html/directives/live.js';",
      "import {cache as real} from 'lit/directives/cache.js';",
      'view`<input .value=${42}>`;',
      'svg`<rect .id=${42} />`;',
      'fixed`<input .value=${42}>`;',
      'css`div {color: red}`;',
      markup('<div title=${cache("hi")}></div>'),
      markup('<input .value=${live(42)}>'),
      markup('<input .valueAsNumber=${live(42)}>'),
      markup('<div title=${real("hi")}></div>'),
    ].join('\n');
    const {analyze} = await project(t, source, mode, impostor);
    const result = await analyze();
    assert.equal(result.documents.length, 4);
    assert.deepEqual(result.cssDocuments, []);
    assert.deepEqual(result.ids, [incompatible, placement]);
    assert.deepEqual(result.names, ['valueAsNumber', 'title']);
    assert.deepEqual(result.codes, []);
    const explicit = await analyze({
      htmlTemplateTags: ['view'],
      cssTemplateTags: ['css'],
    });
    assert.equal(explicit.documents.length, 5);
    assert.equal(explicit.cssDocuments.length, 1);
    assert.deepEqual(explicit.ids, [incompatible, ...result.ids]);
  });

  test(`${mode} only the owning installation decides through a chain of re-exports`, async (t) => {
    const source = [
      imports,
      "import * as facade from './facade.js';",
      "import {viaAlias, html as other} from './facade.js';",
      'other`<input .value=${42}>`;',
      markup('<div title=${viaAlias("a")}></div>'),
      markup('<div title=${facade.fake.cache("b")}></div>'),
      markup('<div title=${facade.real("c")}></div>'),
    ].join('\n');
    const {analyze, registry} = await project(t, source, mode, {
      ...impostor,
      'node_modules/lit-html/index.d.ts':
        "export * from './directives/cache.js'; export {html} from './lit-html.js';",
      'facade.ts':
        "export * from './barrel.js';export * as fake from 'lit-html/index.js';export {cache as real} from 'lit/directives/cache.js';",
      'barrel.ts':
        "import {cache} from 'lit-html/index.js'; export {cache as viaAlias}; export {html} from 'lit-html/index.js'; export * from './facade.js';",
    });
    const first = await analyze();
    assert.equal(first.documents.length, 3);
    assert.deepEqual(first.ids, [placement]);
    assert.deepEqual(first.codes, []);
    assert.equal(first.diagnostics[0].range.start, source.lastIndexOf('title'));

    await registry.update([
      {
        fileName: join(dirname(fileName), 'barrel.ts'),
        text: "export {cache as viaAlias} from 'lit/directives/cache.js'; export {html} from 'lit';",
      },
    ]);
    const next = await analyze();
    assert.equal(next.documents.length, 4);
    assert.deepEqual(next.ids, [incompatible, placement, placement]);
    assert.deepEqual(next.codes, []);
  });

  test(`${mode} package-name edits at fixed declaration paths agree with fresh analysis`, async (t) => {
    const source = [
      imports,
      "import {cache} from './forward.js';",
      "import {html as local} from './forward.js';",
      'local`<input .value=${42}>`;',
      markup('<div title=${cache("ok")}></div>'),
    ].join('\n');
    const create = (name: string) =>
      project(t, source, mode, {
        ...impostor,
        [manifest]: owner(name),
        'forward.ts': "export * from 'lit-html/index.js';",
        'node_modules/lit-html/index.d.ts':
          "export * from './directives/cache.js';export * from './lit-html.js';",
      });
    const {registry} = await create('unrelated-widget');
    const session = createTemplateAnalysisSession(registry);
    for (const name of ['unrelated-widget', 'lit-html', 'unrelated-widget']) {
      await registry.update([
        {fileName: join(dirname(fileName), manifest), text: owner(name)},
      ]);
      const current = await session.analyzeFile(fileName);
      await contextFor(registry).read(registry.current()!, async (access) => {
        const entry = join(
          dirname(fileName),
          'node_modules/lit-html/index.d.ts'
        );
        assert.deepEqual(access.resolvedPackageNames(entry), [name]);
      });
      const fresh = await (await create(name)).analyze();
      assert.equal(current.documents.length, name === 'lit-html' ? 2 : 1);
      assert.deepEqual(current.diagnostics, fresh.diagnostics);
      assert.deepEqual(
        fresh.ids,
        name === 'lit-html' ? [incompatible, placement] : []
      );
      assert.deepEqual(current.issues, []);
      assert.deepEqual(fresh.issues, []);
    }
  });
}
