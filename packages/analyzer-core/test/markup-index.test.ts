import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setImmediate} from 'node:timers/promises';
import {test, vi} from 'vitest';
import {
  AnalysisCapability,
  capabilityStatus,
  createTemplateAnalysisSession,
  type LazyRegistrySession,
  type MarkupIndexResult,
  type RegistrySession,
  type TemplateAnalysisSession,
} from '@ts7-lit-analyzer/analyzer-core';
import {builtins} from '../dist/template/rules/builtins.js';
import {contextFor} from '../dist/project-context.js';
import {
  currentDirectory,
  fileName,
  imports,
  markup,
  project,
} from './rule-fixture.js';

const disabled = {
  rules: Object.fromEntries(builtins.map(({id}) => [id, 'off'])),
};
const cardFile = join(currentDirectory, 'src/card.ts');
const card = [
  "import {LitElement} from 'lit';",
  'class Base extends LitElement {',
  '  static properties = {active: {attribute: "is-active", type: Boolean}};',
  '  active = false;',
  '  set itemCount(value: number) {}',
  '}',
  '/**',
  ' * @attribute label - Accessible name.',
  ' * @prop mode - Presentation.',
  ' * @event changed - First.',
  ' * @fires changed - Second.',
  ' * @slot heading - Header.',
  ' */',
  'export class Card extends Base {',
  '  announce() {',
  '    this.dispatchEvent(new Event("changed"));',
  '    this.dispatchEvent(new Event("sent"));',
  '  }',
  '}',
  'customElements.define("x-card", Card);',
].join('\n');

function assertFrozen(value: unknown) {
  if (value && typeof value === 'object') {
    assert.ok(Object.isFrozen(value));
    for (const child of Object.values(value)) {
      assertFrozen(child);
    }
  }
}

function checkIndex(index: MarkupIndexResult, registry: RegistrySession) {
  const view = registry.current()!;
  assert.equal(index.fileName, fileName);
  assert.equal(index.projectId, view.project.id);
  assert.equal(index.snapshotId, view.snapshotId);
  assert.equal(index.generation, view.generation);
  assertFrozen(index);
  assert.deepEqual(JSON.parse(JSON.stringify(index)), index);
}

async function checkDefinitions(
  session: TemplateAnalysisSession,
  index: MarkupIndexResult,
  source: string
) {
  let end = 0;
  for (const {kind, tagName, name, namespace, ...definition} of index.entries) {
    const range = definition.originRange;
    assert.ok(range.start >= end);
    end = range.end;
    assert.equal(source.slice(range.start, range.end), name);
    assert.deepEqual(
      await session.definition(fileName, range.start),
      definition,
      `Expected the same ${namespace} ${kind} definition for ${tagName} ${name}`
    );
  }
}

for (const mode of ['eager', 'lazy'] as const) {
  test(
    mode + ' indexes verified occurrences with the same targets as navigation',
    async (t) => {
      const source =
        imports +
        [
          "import './card.js';",
          'class Local extends HTMLElement { value = 0; }',
          'declare global { interface HTMLElementTagNameMap { "x-local": Local } }',
          'class Legacy extends HTMLElement {',
          '  static get properties() { return {configured: {type: Number}}; }',
          '  static get observedAttributes() { return ["observed"]; }',
          '  constructor() { super(); this.assigned = 1; }',
          '}',
          'customElements.define("x-legacy", Legacy);',
          'customElements.define("x-conflict", Legacy);',
          'customElements.define("x-conflict", Local);',
          'const listener = () => {};',
          markup(
            [
              '<!-- @ts-ignore -->',
              '<x-card .itemCount=${1} ?is-active=${true} @changed=${listener} @sent=${listener}>',
              '<span slot="heading"></span></x-card>',
              '<x-card is-active label="text" .mode=${1} @active=${listener}></x-card>',
              '<x-local .value=${1}></x-local>',
              '<x-legacy .assigned=${1} observed .configured=${1}></x-legacy>',
              '<x-conflict .value=${1}></x-conflict><x-unknown></x-unknown>',
            ].join('\n')
          ),
        ].join('\n');
      const {registry} = await project(t, source, mode, {'card.ts': card});
      const session = createTemplateAnalysisSession(registry, disabled);
      const index = await session.indexFile(fileName);
      checkIndex(index, registry);
      await checkDefinitions(session, index, source);
      assert.deepEqual(
        index.entries.map(({kind, name, target}) => {
          const declaration = target.fileName === cardFile ? card : source;
          const range = target.identifierRange!;
          return [kind, name, declaration.slice(range.start, range.end)];
        }),
        [
          ['tag', 'x-card', 'Card'],
          ['property', 'itemCount', 'itemCount'],
          ['boolean-attribute', 'is-active', 'active'],
          ['event-listener', 'changed', 'changed'],
          ['event-listener', 'sent', 'sent'],
          ['tag', 'x-card', 'Card'],
          ['attribute', 'is-active', 'active'],
          ['attribute', 'label', 'label'],
          ['property', 'mode', 'mode'],
          ['tag', 'x-local', 'Local'],
          ['property', 'value', 'value'],
          ['tag', 'x-legacy', 'Legacy'],
        ]
      );

      const event = index.entries[3];
      assert.equal(event.additionalTargets?.length, 1);
      assert.ok('kind' in event.target && event.target.kind === 'jsdoc');
      assert.ok(await session.definition(fileName, source.indexOf('heading')));
      for (const missing of [
        '@active=',
        '.assigned=',
        ' observed ',
        '.configured=',
        '<x-conflict',
      ]) {
        assert.equal(
          await session.definition(fileName, source.indexOf(missing) + 1),
          undefined
        );
      }

      const strict = createTemplateAnalysisSession(registry, {
        strict: true,
        rules: {'no-unknown-event': 'error'},
      });
      assert.deepEqual(
        (await strict.indexFile(fileName)).entries,
        index.entries
      );
    }
  );

  test(
    mode + ' selects only exact names across nested documents and namespaces',
    async (t) => {
      const source =
        imports +
        [
          "import {svg, css} from 'lit';",
          "import {html as staticHtml, unsafeStatic, literal} from 'lit/static-html.js';",
          "import './card.js';",
          'const other = () => 1;',
          'other`<x-card></x-card>`;',
          'css`x-card { color: red }`;',
          'html`🚦\\n<!-- <x-card> -->',
          '<x-card .item\\u0043ount=${1}>${html`<x-card .itemCount=${2}></x-card>`}</x-card>',
          '${"<x-card>"}<x-\\u0063ard></x-card><x-card .item${0}Count=${3}></x-card>',
          '<style>x-card { color: red }</style>`;',
          'svg`<svg viewBox="0 0 1 1"><foreignObject><x-card></x-card></foreignObject>',
          '<linearGradient/></svg>`;',
          'const name = literal`x-card`;',
          'staticHtml`<${name} .itemCount=${1}></${name}>`;',
          'staticHtml`${unsafeStatic("")}<x-card></x-card>${html`<x-card></x-card>`}`;',
        ].join('\r\n');
      const {registry} = await project(t, source, mode, {'card.ts': card});
      const session = createTemplateAnalysisSession(registry, disabled);
      const index = await session.indexFile(fileName);
      checkIndex(index, registry);
      await checkDefinitions(session, index, source);
      assert.deepEqual(
        index.entries.map(({namespace, name}) => [namespace, name]),
        [
          ['html', 'x-card'],
          ['html', 'x-card'],
          ['html', 'itemCount'],
          ['html', 'x-card'],
          ['svg', 'svg'],
          ['svg', 'viewBox'],
          ['svg', 'foreignObject'],
          ['html', 'x-card'],
          ['svg', 'linearGradient'],
          ['html', 'itemCount'],
          ['html', 'x-card'],
        ]
      );
      assert.equal(
        index.entries.at(-1)?.originRange.start,
        source.lastIndexOf('<x-card>') + 1
      );
    }
  );

  test(
    mode +
      ' verifies recovered openings and rejects dynamic receiver collisions',
    async (t) => {
      const source =
        imports +
        [
          "import {html as staticHtml, literal} from 'lit/static-html.js';",
          'class Card extends HTMLElement { itemCount = 0; }',
          'customElements.define("x-card", Card);',
          'customElements.define("x-__ts7_lit_0__", Card);',
          'const tag = "card";',
          'const name = literal`x-card`;',
          markup(
            '<div <x-card .itemCount=${1}></x-card><x-card .itemCount=${2}></x-card>'
          ),
          markup('<x-${tag} .itemCount=${3}></x-${tag}>'),
          markup('<x-__ts7_lit_0__ .itemCount=${4}></x-__ts7_lit_0__>'),
          markup('<x-\\u0063ard .itemCount=${5}></x-card>'),
          'staticHtml`<${name} .itemCount=${6}></${name}>`;',
        ].join('\n');
      const {registry} = await project(t, source, mode);
      const session = createTemplateAnalysisSession(registry, disabled);
      const index = await session.indexFile(fileName);
      const at = (value: number) =>
        source.indexOf('.itemCount=${' + value + '}') + 1;

      assert.deepEqual(
        index.entries.map(({originRange}) => originRange.start),
        [
          source.lastIndexOf('<x-card ') + 1,
          at(2),
          source.indexOf('<x-__ts7_lit_0__') + 1,
          at(4),
          at(5),
          at(6),
        ]
      );

      await checkDefinitions(session, index, source);
      for (const offset of [
        source.indexOf('<x-card ') + 1,
        source.indexOf('<x-${tag}') + 1,
        at(1),
        at(3),
      ]) {
        assert.equal(await session.definition(fileName, offset), undefined);
      }

      for (const value of [1, 3]) {
        assert.equal(
          await session.definitionProperty(fileName, at(value)),
          undefined
        );
      }

      for (const value of [2, 4, 5, 6]) {
        assert.ok(await session.definitionProperty(fileName, at(value)));
      }
    }
  );

  test(
    mode + ' preserves full UTF-16 tag origins from either end of the name',
    async (t) => {
      const tags = ['x-café', 'x-🍎'];
      const source =
        imports +
        [
          'class Card extends HTMLElement {}',
          ...tags.map((tag) => 'customElements.define("' + tag + '", Card);'),
          markup(tags.map((tag) => '<' + tag + '></' + tag + '>').join('')),
        ].join('\n');
      const {registry} = await project(t, source, mode);
      const session = createTemplateAnalysisSession(registry, disabled);
      const index = await session.indexFile(fileName);
      assert.deepEqual(
        index.entries.map(({name}) => name),
        tags
      );
      await checkDefinitions(session, index, source);

      for (const {name, target} of index.entries) {
        for (const prefix of ['<', '</']) {
          const start = source.indexOf(prefix + name) + prefix.length;
          const end = start + name.length;
          for (let cursor = start; cursor < end; cursor++) {
            assert.deepEqual(await session.definition(fileName, cursor), {
              originRange: {start, end},
              target,
            });
          }
        }
      }
    }
  );

  test(
    mode + ' matches a fresh project after overlay changes and removal',
    async (t) => {
      const source =
        imports +
        "import './card.js';\n" +
        markup('<x-card is-active enabled></x-card>');
      const edited = '// moved\n' + source;
      const renamed = '// new alias\n' + card.replace('is-active', 'enabled');
      const {registry} = await project(t, source, mode, {'card.ts': card});
      const session = createTemplateAnalysisSession(registry, disabled);
      const initial = await session.indexFile(fileName);
      const saved = JSON.stringify(initial);
      async function compare(consumer: string, declaration: string) {
        const fresh = await project(t, consumer, mode, {
          'card.ts': declaration,
        });
        const expected = await createTemplateAnalysisSession(
          fresh.registry,
          disabled
        ).indexFile(fileName);
        const actual = await session.indexFile(fileName);
        checkIndex(actual, registry);
        assert.deepEqual(actual.entries, expected.entries);
        assert.equal(
          actual.entries[1]?.name,
          declaration === card ? 'is-active' : 'enabled'
        );
      }

      await registry.update([{fileName, text: edited}]);
      await compare(edited, card);
      await registry.update([{fileName: cardFile, text: renamed}]);
      await compare(edited, renamed);
      await registry.removeOverlays([fileName, cardFile]);
      await compare(source, card);
      assert.equal(JSON.stringify(initial), saved);
    }
  );
}

const events =
  imports +
  [
    '/** @fires save */',
    'class First extends HTMLElement {}',
    '/** @fires save */',
    'class Second extends HTMLElement {}',
    'class Unused extends HTMLElement {}',
    'customElements.define("x-first", First);',
    'customElements.define("x-second", Second);',
    'customElements.define("x-unused", Unused);',
    markup(
      '<x-first @save=${() => {}}></x-first><x-second @save=${() => {}}></x-second>'.repeat(
        12
      )
    ),
  ].join('\n');

test('one analysis and one lazy enrichment cover repeated receivers', async (t) => {
  const {registry} = await project(t, events, 'lazy');
  const session = createTemplateAnalysisSession(registry, disabled);
  const enrich = vi.spyOn(registry as LazyRegistrySession, 'enrich');
  const extract = vi.spyOn(registry, 'extractTaggedTemplates');
  const point = vi.spyOn(session, 'definition');
  const index = await session.indexFile(fileName);
  checkIndex(index, registry);
  assert.equal(index.entries.length, 48);
  assert.equal(point.mock.calls.length, 0);
  assert.equal(extract.mock.calls.length, 1);
  const view = registry.current()!;
  assert.deepEqual(
    enrich.mock.calls.map(([ids]) => ids),
    [
      ['x-first', 'x-second'].map(
        (tag) => view.byTagName(tag)!.declarationEvidence.id
      ),
    ]
  );
  assert.equal(
    capabilityStatus(view.byTagName('x-unused')!, AnalysisCapability.semantics),
    'not-collected'
  );
  assert.ok(index.generation > session.current()!.generation);
  const eager = await project(t, events, 'eager');
  const eagerSession = createTemplateAnalysisSession(eager.registry, disabled);
  const other = await eagerSession.indexFile(fileName);
  await checkDefinitions(session, index, events);
  await checkDefinitions(eagerSession, other, events);

  // Optional export metadata can differ between discovery modes.
  function locations(result: MarkupIndexResult) {
    return result.entries.map(({target, ...entry}) => ({
      ...entry,
      fileName: target.fileName,
      range: target.range,
      identifierRange: target.identifierRange,
    }));
  }

  assert.deepEqual(locations(other), locations(index));
});

for (const race of ['abort', 'generation', 'snapshot', 'failure'] as const) {
  test('no partial index on ' + race + ' during lazy enrichment', async (t) => {
    const {registry} = await project(t, events, 'lazy');
    const session = createTemplateAnalysisSession(registry, disabled);
    const analysis = await session.analyzeFile(fileName);
    const lazy = registry as LazyRegistrySession;
    const enrich = lazy.enrich.bind(lazy);
    const controller = new AbortController();
    const failure = new Error('injected failure');
    vi.spyOn(lazy, 'enrich').mockImplementationOnce(async (...args) => {
      const next = await enrich(...args);
      if (race === 'abort') {
        controller.abort(failure);
      } else if (race === 'generation') {
        await enrich([]);
      } else if (race === 'snapshot') {
        await registry.update([{fileName, text: events + '\n'}]);
      } else {
        throw failure;
      }

      return next;
    });

    await assert.rejects(
      session.indexFile(fileName, {signal: controller.signal}),
      race === 'abort' || race === 'failure' ? failure : /superseded/
    );
    assert.equal(session.current(), analysis);
    const retry = await session.indexFile(fileName);
    checkIndex(retry, registry);
    assert.equal(retry.entries.length, 48);
  });
}

test('empty indexes validate cancellation and view identity even on cache hits', async (t) => {
  const {registry} = await project(t, imports + markup('<div></div>'));
  const session = createTemplateAnalysisSession(registry);
  const empty = await session.indexFile(fileName);
  checkIndex(empty, registry);
  assert.deepEqual(empty.entries, []);
  await assert.rejects(
    session.indexFile(fileName, {signal: AbortSignal.abort()}),
    /aborted/i
  );
  const controller = new AbortController();
  const cancelled = session.indexFile(fileName, {signal: controller.signal});
  controller.abort();
  await assert.rejects(cancelled, /aborted/i);

  const context = contextFor(registry);
  const read = context.read.bind(context);
  vi.spyOn(context, 'read').mockImplementationOnce(async (view, operation) => {
    const result = await read(view, operation);
    await (registry as LazyRegistrySession).enrich([]);
    return result;
  });

  await assert.rejects(session.indexFile(fileName), /superseded/);
  const retry = await session.indexFile(fileName);
  checkIndex(retry, registry);
  assert.ok(retry.generation > empty.generation);

  const pending = session.indexFile(fileName);
  const closed = registry.dispose();
  await assert.rejects(pending, /superseded|disposed/);
  await closed;
});

test('fallback records for one mixed assignment yield one occurrence', async (t) => {
  const source =
    imports +
    "import './card.js';\n" +
    markup('<x-card .itemCount=${1} .itemCount="${2}${3}"></x-card>');
  const {registry} = await project(t, source, 'lazy', {'card.ts': card});
  const session = createTemplateAnalysisSession(registry, disabled);
  const index = await session.indexFile(fileName);
  assert.deepEqual(
    index.entries.map(({name}) => name),
    ['x-card', 'itemCount', 'itemCount']
  );
  await checkDefinitions(session, index, source);
});

test('closing a registry drains the current SVG reader and discards its index', async (t) => {
  const {registry} = await project(t, imports + markup('<svg><circle/></svg>'));
  const session = createTemplateAnalysisSession(registry, disabled);
  await session.analyzeFile(fileName);
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await contextFor(registry).read(registry.current()!, async ({checker}) => {
    const resolve = checker.resolveName.bind(checker);
    vi.spyOn(checker, 'resolveName').mockImplementationOnce(async (...args) => {
      entered.resolve();
      await release.promise;
      return resolve(...args);
    });
  });

  const pending = session.indexFile(fileName);
  try {
    await Promise.race([
      entered.promise,
      pending.then(() => assert.fail('Expected SVG lookup')),
    ]);
    const rejected = assert.rejects(pending, /superseded|disposed|closed/i);
    let disposed = false;
    const closing = registry.dispose().then(() => {
      disposed = true;
    });
    await setImmediate();
    assert.equal(disposed, false);
    release.resolve();
    await rejected;
    await closing;
  } finally {
    release.resolve();
  }
});
