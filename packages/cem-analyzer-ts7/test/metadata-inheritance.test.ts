import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'vitest';
import {API} from 'typescript/async';

import dedent from 'ts-dedent';
import {createTestProject} from '../../../tests/project-builder.js';
import {
  fieldBindings,
  fixture,
} from '../../../tests/helpers/declaration-metadata.js';

import {
  createEmbeddedDiscovery,
  ProjectContext,
  withAnalyzerWork,
  type AnalyzerWork,
} from '../dist/embedded.js';
import {
  AnalysisCapability,
  createDiscoverySession,
  type DiscoveryResult,
  type DiscoverySession,
  type LazyDiscoverySession,
} from '../dist/index.js';

async function withSession(
  files: Readonly<Record<string, string>>,
  run: (session: DiscoverySession, result: DiscoveryResult) => Promise<void>,
  rootFile = '/virtual/index.ts'
): Promise<void> {
  const session = await createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    rootFiles: [rootFile],
    files: Object.entries(files).map(([fileName, text]) => ({fileName, text})),
  });
  try {
    await run(session, await session.collect());
  } finally {
    await session.dispose();
  }
}

function component(result: DiscoveryResult, name: string) {
  const found = result.components.find(
    (candidate) => candidate.declaration.name === name
  );
  assert.ok(found, `Expected component ${name}`);
  return found;
}

test('inherits dependency base class events with base-declaration evidence', async () => {
  await withSession(
    {
      '/virtual/consumer.ts': "export {ChildElement} from 'dep';",
      '/virtual/node_modules/dep/package.json': JSON.stringify({
        name: 'dep',
        type: 'module',
        exports: './index.js',
      }),
      '/virtual/node_modules/dep/base.js': dedent`
        /**
         * @fires {Event} open - Opened.
         * @fires {Event} close - Closed.
         */
        export class BaseElement extends HTMLElement {}
      `,
      '/virtual/node_modules/dep/index.js': dedent`
        import {BaseElement} from './base.js';
        export class ChildElement extends BaseElement {}
        customElements.define('x-child', ChildElement);
      `,
    },
    async (_session, result) => {
      assert.deepEqual(
        result.components.map((candidate) => candidate.declaration.name),
        ['ChildElement']
      );
      const child = component(result, 'ChildElement');
      assert.deepEqual(child.declaration.events, [
        {name: 'open', type: {text: 'Event'}, description: 'Opened.'},
        {name: 'close', type: {text: 'Event'}, description: 'Closed.'},
      ]);
      assert.ok(
        child.documentationEvidence?.some(
          (evidence) =>
            evidence.tagName === 'fires' &&
            /dep\/base\.js$/.test(evidence.fileName)
        ),
        'Expected inherited event evidence identifying the base declaration'
      );
    },
    '/virtual/consumer.ts'
  );
});

test('inherits local base class slots and CSS metadata', async () => {
  await withSession(
    {
      '/virtual/index.ts': dedent`
        /**
         * @slot - Default content.
         * @slot header - Header content.
         * @csspart label - Label part.
         * @cssprop [--text-color=red] - Text color.
         */
        class BaseElement extends HTMLElement {}
        export class ChildElement extends BaseElement {}
        customElements.define('x-child', ChildElement);
      `,
    },
    async (_session, result) => {
      assert.deepEqual(
        result.components.map((candidate) => candidate.declaration.name),
        ['ChildElement']
      );
      const declaration = component(result, 'ChildElement').declaration;
      assert.deepEqual(declaration.slots, [
        {name: '', description: 'Default content.'},
        {name: 'header', description: 'Header content.'},
      ]);
      assert.deepEqual(declaration.cssParts, [
        {name: 'label', description: 'Label part.'},
      ]);
      assert.deepEqual(declaration.cssProperties, [
        {name: '--text-color', default: 'red', description: 'Text color.'},
      ]);
    }
  );
});

test('subclass documentation takes precedence over inherited base facts', async () => {
  await withSession(
    {
      '/virtual/index.ts': dedent`
        /**
         * @fires {Event} change - Base change.
         * @slot header - Base header.
         */
        class BaseElement extends HTMLElement {}
        /**
         * @fires {CustomEvent<string>} change - Child change.
         * @slot header - Child header.
         */
        export class ChildElement extends BaseElement {}
        customElements.define('x-child', ChildElement);
      `,
    },
    async (_session, result) => {
      const declaration = component(result, 'ChildElement').declaration;
      assert.deepEqual(declaration.events, [
        {
          name: 'change',
          type: {text: 'CustomEvent<string>'},
          description: 'Child change.',
        },
      ]);
      assert.deepEqual(declaration.slots, [
        {name: 'header', description: 'Child header.'},
      ]);
    }
  );
});

test('inherited metadata follows declaration authority for a dual base package', async () => {
  await withSession(
    {
      '/virtual/index.ts': dedent`
        import {BaseElement} from 'dep';
        /** @fires {Event} child-event - Child event. */
        export class ChildElement extends BaseElement {}
        customElements.define('x-child', ChildElement);
      `,
      '/virtual/node_modules/dep/package.json': JSON.stringify({
        name: 'dep',
        type: 'module',
        types: './base.d.ts',
        exports: './base.js',
      }),
      '/virtual/node_modules/dep/base.d.ts': dedent`
        /** @fires {Event} declared-event - From declaration. */
        export declare class BaseElement extends HTMLElement {}
      `,
      '/virtual/node_modules/dep/base.js': dedent`
        /** @fires {Event} impl-event - From implementation. */
        export class BaseElement extends HTMLElement {}
      `,
    },
    async (_session, result) => {
      const events = component(result, 'ChildElement').declaration.events ?? [];
      assert.deepEqual(events.map((event) => event.name).sort(), [
        'child-event',
        'declared-event',
      ]);
      assert.equal(
        events.some((event) => event.name === 'impl-event'),
        false
      );
    }
  );
});

test('unregistered documented base classes do not become component records', async () => {
  await withSession(
    {
      '/virtual/index.ts': dedent`
        /**
         * @slot - Base default slot.
         * @fires {Event} base-event - Base event.
         */
        export class BaseElement extends HTMLElement {}
        export class ChildElement extends BaseElement {}
        customElements.define('x-child', ChildElement);
      `,
    },
    async (_session, result) => {
      assert.deepEqual(
        result.components.map((candidate) => candidate.declaration.name),
        ['ChildElement']
      );
      const child = component(result, 'ChildElement');
      assert.deepEqual(child.declaration.slots, [
        {name: '', description: 'Base default slot.'},
      ]);
      assert.deepEqual(child.declaration.events, [
        {name: 'base-event', type: {text: 'Event'}, description: 'Base event.'},
      ]);
    }
  );
});

test('lazy enrichment inherits base class documentation on demand', async () => {
  const indexFile = '/virtual/index.ts';
  const session = (await createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    eagerness: 'lazy',
    rootFiles: [indexFile],
    files: [
      {
        fileName: indexFile,
        text: dedent`
          /** @fires {Event} base-event - Base event. */
          class BaseElement extends HTMLElement {}
          export class ChildElement extends BaseElement {}
          customElements.define('x-child', ChildElement);
        `,
      },
    ],
  })) as LazyDiscoverySession;
  try {
    const scoped = await session.collectScope([indexFile]);
    const indexed = scoped.components.find(
      (candidate) => candidate.declaration.name === 'ChildElement'
    );
    assert.ok(indexed);
    assert.deepEqual(indexed.declaration.events ?? [], []);

    const enriched = await session.enrich([indexed.declarationEvidence.id]);
    const child = enriched.components.find(
      (candidate) => candidate.declaration.name === 'ChildElement'
    );
    assert.ok(child);
    assert.deepEqual(child.declaration.events, [
      {name: 'base-event', type: {text: 'Event'}, description: 'Base event.'},
    ]);
  } finally {
    await session.dispose();
  }
});

test('a compiled mixin preserves the unique class constructor as documentation owner', async () => {
  await withSession(
    {
      '/virtual/index.ts': "import './panel.js';",
      '/virtual/panel.d.ts': [
        'type Constructor<T> = new (...args: any[]) => T;',
        'declare class Extras { active: boolean; }',
        '/** @fires {Event} reset - Reset the state. */',
        'declare abstract class Parent extends HTMLElement { count: number; }',
        'declare const Mixed: Constructor<Extras> & typeof Parent;',
        'export declare class Panel extends Mixed {}',
        'declare global { interface HTMLElementTagNameMap { "x-panel": Panel } }',
      ].join('\n'),
    },
    async (_session, result) => {
      const entry = component(result, 'Panel').documentationEvidence?.find(
        (item) => item.name === 'reset'
      );
      assert.equal(entry?.inheritanceDepth, 1);
      assert.ok(entry?.identifierRange);
    }
  );
});

test('installed decorator options follow body and template edits outside the consumer program', async (t) => {
  const {root} = createTestProject(t.onTestFinished);
  const app = await fixture(root, {installed: true});
  const file = join(app, 'view.ts');
  const js = join(root, 'node_modules/metadata-kit/dist/base.js');
  const configFileName = join(app, 'tsconfig.json');
  const options = {
    mode: 'consumer',
    currentDirectory: app,
    configFileName,
  } as const;
  const runtime =
    (await readFile(js, 'utf8'))
      .replace(
        'export class Base',
        [
          "const options = {type: String, attribute: 'appearance'};",
          'function configure() {}',
          'configure();',
          'export class Base',
        ].join('\n')
      )
      .replace(
        "property({ type: String, attribute: 'appearance' })",
        'property(options)'
      ) + '\nconst another = {}; tag`value: ${another}`;';
  await writeFile(js, runtime);

  const api = new API({cwd: app, runExternalCode: false});
  t.onTestFinished(() => api.close());
  async function acquire() {
    const snapshot = await api.createSnapshot({
      openProjects: [configFileName],
      openFiles: [file],
      ensurePrograms: true,
    });
    const project = snapshot.getConfiguredProject(configFileName);
    assert.ok(project);
    assert.equal(await project.program.getSourceFile(js), undefined);
    return {snapshot, project, scope: [file]};
  }

  const context = new ProjectContext(api, 0, await acquire());
  t.onTestFinished(() => context.dispose());
  const supplied = await createEmbeddedDiscovery(
    {...options, eagerness: 'lazy'},
    context
  );
  const lazy = await createDiscoverySession({...options, eagerness: 'lazy'});
  t.onTestFinished(() => lazy.dispose());
  await lazy.collectScope([file]);

  async function read(session: LazyDiscoverySession) {
    const id = component(await session.collect(), 'Direct').declarationEvidence
      .id;
    return component(await session.enrich([id]), 'Direct');
  }

  let retained = [await read(supplied), await read(lazy)];
  const aliases = [{name: 'appearance', fieldName: 'variant'}];
  let previousText = runtime;

  for (const text of [
    runtime.replace(
      'configure() {}',
      "configure() { options.attribute = 'other'; }"
    ),
    runtime,
    runtime.replace('${another}', '${options}'),
    runtime,
  ]) {
    const {snapshotId} = await supplied.collect();
    const work: AnalyzerWork = {counts: {}, decisions: [], paths: []};
    await withAnalyzerWork(work, () =>
      context.refresh(
        async () => ({
          ...(await acquire()),
          metadataOverlays: new Map([[js, text]]),
          documentEdit: {
            fileName: js,
            previousText,
            text,
            baseSnapshotId: snapshotId,
          },
          assertCurrent() {},
          async validate() {},
        }),
        {observedEdit: true}
      )
    );

    assert.ok(
      work.decisions.includes('metadata-changed'),
      work.decisions.join(', ')
    );
    const observed = await read(supplied);
    await writeFile(js, text);
    await lazy.update([]);
    const refreshed = await read(lazy);
    const fresh = await createDiscoverySession(options);
    try {
      const expected = component(await fresh.collect(), 'Direct');
      assert.deepEqual(
        expected.declaration.attributes,
        text === runtime ? aliases : []
      );
      assert.equal(
        !!(expected.analysis.incomplete & AnalysisCapability.attributes),
        text !== runtime
      );

      for (const record of [observed, refreshed]) {
        assert.deepEqual(
          record.declaration.attributes,
          expected.declaration.attributes
        );
        assert.deepEqual(
          record.memberConfigurations,
          expected.memberConfigurations
        );
        assert.deepEqual(record.bindingEvidence, expected.bindingEvidence);
        assert.equal(record.analysis.incomplete, expected.analysis.incomplete);
      }

      for (const prior of retained) {
        assert.deepEqual(
          prior.declaration.attributes,
          previousText === runtime ? aliases : []
        );
      }
    } finally {
      await fresh.dispose();
    }

    retained = [observed, refreshed];
    previousText = text;
  }
});

for (const installed of [false, true]) {
  const layout = installed ? 'copied' : 'linked';
  for (const runtime of [true, false]) {
    const artifacts = runtime ? 'JS and declarations' : 'declarations alone';
    test(`local mixin in a ${layout} package with ${artifacts}`, async (t) => {
      const {root} = createTestProject(t.onTestFinished);
      const app = await fixture(root, {
        installed,
        runtime,
        includeFields: true,
      });
      const consumer = join(app, 'view.ts');
      await writeFile(consumer, fieldBindings);

      const options = {
        mode: 'consumer',
        currentDirectory: app,
        configFileName: join(app, 'tsconfig.json'),
      } as const;

      for (const eagerness of ['eager', 'lazy'] as const) {
        const lazy =
          eagerness === 'lazy'
            ? await createDiscoverySession({...options, eagerness})
            : undefined;
        const session = lazy ?? (await createDiscoverySession(options));
        t.onTestFinished(() => session.dispose());

        const result = lazy
          ? await collectFields(lazy, consumer, installed)
          : await session.collect();
        const attributes = (name: string) =>
          component(result, name)
            .declaration.attributes?.map((a) => a.name)
            .sort();
        const mixed = component(result, 'MixedField');
        const plain = component(result, 'PlainField');
        assert.deepEqual(
          attributes('PlainField'),
          runtime ? ['is-ready', 'name'] : []
        );
        assert.deepEqual(attributes('MixedField'), attributes('PlainField'));
        assert.deepEqual(
          attributes('MixedTextField'),
          runtime ? ['status'] : []
        );
        assert.deepEqual(
          attributes('RenamedField'),
          runtime ? ['available', 'name'] : []
        );
        assert.deepEqual(attributes('PrivateField'), runtime ? ['name'] : []);
        assert.ok(mixed.members.some((item) => item.memberName === 'active'));

        if (runtime) {
          const evidence = mixed.bindingEvidence?.find(
            (item) => item.name === 'is-ready'
          );
          assert.ok(evidence);
          assert.equal(evidence.source, 'implementation');
          assert.match(evidence.owner, /cards\.d\.ts#BaseField$/);
          assert.equal(
            evidence.owner,
            plain.bindingEvidence?.find((item) => item.name === 'is-ready')
              ?.owner
          );
          assert.equal(
            component(result, 'PrivateField').bindingEvidence?.find(
              (entry) => entry.memberName === 'ready'
            )?.status,
            'disabled'
          );

          for (const [member, name] of [
            ['ready', 'Boolean'],
            ['name', 'String'],
          ]) {
            const configuration = mixed.memberConfigurations?.find(
              (entry) => entry.memberName === member
            );
            assert.deepEqual(
              configuration?.options.find((option) => option.name === 'type')
                ?.value,
              {kind: 'reference', name}
            );
            assert.deepEqual(
              configuration,
              plain.memberConfigurations?.find(
                (entry) => entry.memberName === member
              )
            );
          }
        } else {
          for (const record of [plain, mixed]) {
            assert.ok(
              record.analysis.incomplete & AnalysisCapability.attributes
            );
            assert.equal(record.memberConfigurations?.length ?? 0, 0);
          }
        }

        for (const [name, type] of [
          ['MixedField', 'boolean'],
          ['MixedTextField', 'string'],
        ]) {
          const field = component(result, name);
          if (lazy) {
            const write = await lazy.getMemberWriteType(
              field.declarationEvidence.id,
              'ready'
            );
            assert.equal(write?.text, type);
          } else {
            const write = field.members.find(
              (member) => member.memberName === 'ready'
            )?.writeType;
            assert.ok(write);
            assert.equal(await session.getTypeText(write), type);
          }
        }
      }
    });
  }
}

async function collectFields(
  lazy: LazyDiscoverySession,
  file: string,
  reverse: boolean
) {
  const scope = await lazy.collectScope([file]);
  const ids = scope.components
    .filter((record) => record.declaration.name.endsWith('Field'))
    .map((record) => record.declarationEvidence.id);
  return lazy.enrich(reverse ? ids.reverse() : ids);
}
