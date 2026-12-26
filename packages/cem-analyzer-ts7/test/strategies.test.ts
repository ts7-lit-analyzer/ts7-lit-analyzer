import assert from 'node:assert/strict';
import {test, vi} from 'vitest';

import dedent from 'ts-dedent';
import type {Checker, Program} from 'typescript/async';
import type {SourceFile} from 'typescript/ast';
import {API} from 'typescript/async';
import {createFileSystemWithLib} from 'typescript/fs';

import {collectFrameworkMetadata} from '../dist/strategies/index.js';
import {litFrameworkStrategy} from '../dist/strategies/lit.js';
import {vanillaFrameworkStrategy} from '../dist/strategies/vanilla.js';

import {spyOnSymbolLookup} from './semantic-test-program.js';

interface TestProject {
  program: Program;
  checker: Checker;
  sourceFile: SourceFile;
}

const litPackage = [
  '/virtual/node_modules/lit/package.json',
  JSON.stringify({
    name: 'lit',
    type: 'module',
    exports: {'.': './index.d.ts', './decorators': './decorators.d.ts'},
  }),
] as const;

const litDeclarations = [
  '/virtual/node_modules/lit/index.d.ts',
  'export declare class LitElement extends HTMLElement {}',
] as const;

const decoratorDeclarations = [
  '/virtual/node_modules/lit/decorators.d.ts',
  `export declare function customElement(tagName: string): any;
export declare function property(options?: {attribute?: string | boolean; reflect?: boolean}): any;
export declare function state(): any;`,
] as const;

async function withProject(
  files: Readonly<Record<string, string>>,
  run: (project: TestProject) => Promise<void>
): Promise<void> {
  const api = new API();
  try {
    const entries = Object.entries({
      '/virtual/tsconfig.json': JSON.stringify({
        compilerOptions: {
          target: 'esnext',
          module: 'nodenext',
          moduleResolution: 'nodenext',
          experimentalDecorators: true,
          strict: true,
        },
        files: Object.keys(files).filter(
          (fileName) => !fileName.includes('node_modules')
        ),
      }),
      ...files,
    });
    const snapshot = await api.createSnapshot({
      fileSystem: createFileSystemWithLib(entries),
      openProjects: ['/virtual/tsconfig.json'],
      ensurePrograms: true,
    });
    const project = snapshot.getConfiguredProject('/virtual/tsconfig.json');
    assert.ok(project);
    const sourceFile = await project.program.getSourceFile('/virtual/index.ts');
    assert.ok(sourceFile);
    await run({program: project.program, checker: project.checker, sourceFile});
  } finally {
    await api.close();
  }
}

test('supplementary Lit class verification looks up each decorator and receiver once', async () => {
  const text = [
    "import {LitElement} from 'lit';",
    "import {customElement as define} from 'lit/decorators.js';",
    "import {__decorate as apply} from 'tslib';",
    'var _View;',
    'var View = (_View = class View extends LitElement {}, _View);',
    "View = apply([define('x-view')], View);",
    'export {View};',
  ].join('\n');
  await withProject(
    {'/virtual/index.ts': text},
    async ({checker, program, sourceFile}) => {
      const calls: number[] = [];
      const read = checker.getSymbolAtLocation.bind(checker);
      spyOnSymbolLookup(checker).mockImplementation((node) => {
        calls.push(node.getStart());
        return read(node);
      });
      const fragments = await litFrameworkStrategy.collect({
        checker,
        program,
        sourceFiles: [sourceFile],
        supplementary: true,
      });
      assert.deepEqual(
        fragments.flatMap((f) => f.registrations.map((r) => r.tagName)),
        ['x-view']
      );
      const positions = [
        text.indexOf("define('"),
        text.indexOf('View);', text.indexOf('apply([')),
      ];
      assert.deepEqual(
        positions.map((start) => calls.filter((n) => n === start).length),
        [1, 1]
      );
    }
  );
});

test('indexing and collection share one global tag map lookup per checker', async () => {
  await withProject(
    {
      '/virtual/index.ts': dedent`
        export class List<T = string> extends HTMLElement {}
        interface HTMLElementTagNameMap { 'x-local': List; }
        declare global {
          interface HTMLElementTagNameMap { 'x-first': List; }
          interface HTMLElementTagNameMap { 'x-second': List<number>; }
        }
      `,
      '/virtual/other.ts': 'export class Other extends HTMLElement {}',
    },
    async ({checker, program, sourceFile}) => {
      const other = await program.getSourceFile('/virtual/other.ts');
      assert.ok(other);
      const lookups = vi.spyOn(checker, 'resolveName');
      const mapLookups = () =>
        lookups.mock.calls.filter(([name]) => name === 'HTMLElementTagNameMap');

      await vanillaFrameworkStrategy.index({
        checker,
        program,
        sourceFiles: [other],
      });
      assert.equal(mapLookups().length, 0);

      const context = {checker, program, sourceFiles: [sourceFile]};
      for (const fragments of [
        await vanillaFrameworkStrategy.index(context),
        await vanillaFrameworkStrategy.collect(context),
      ]) {
        assert.deepEqual(
          fragments.flatMap((f) => f.registrations.map((r) => r.tagName)),
          ['x-first', 'x-second']
        );
      }

      assert.equal(mapLookups().length, 1);
    }
  );
});

test('composes global, custom-registry, tag-map, and observed-attribute evidence', async () => {
  await withProject(
    {
      '/virtual/index.ts': dedent`export class VanillaElement extends HTMLElement {
  static get observedAttributes() { return ['count', 'label-text']; }
  get count(): number { return 1; }
  set count(value: number) {}
  get labelText(): string { return ''; }
  set labelText(value: string) {}
}
const registry = new CustomElementRegistry();
registry.define('x-custom', VanillaElement);
customElements.define('x-global', VanillaElement);
const alias = registry;
alias.define('x-not-direct', VanillaElement);
declare global {
  interface HTMLElementTagNameMap { 'x-mapped': VanillaElement; }
}`,
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      const fragment = fragments.find((item) =>
        item.declaration.id.endsWith('#VanillaElement')
      );
      assert.ok(fragment);
      assert.deepEqual(
        fragment.registrations.map((registration) => [
          registration.tagName,
          registration.scope,
        ]),
        [
          ['x-custom', 'custom'],
          ['x-global', 'global'],
          ['x-mapped', 'global'],
        ]
      );
      assert.match(
        fragment.registrations[0].registryDeclarationId ?? '',
        /registry$/
      );
      assert.deepEqual(fragment.frameworks, ['vanilla']);
      assert.deepEqual(fragment.attributes, [
        {name: 'count', fieldName: 'count'},
        {name: 'label-text', fieldName: 'labelText'},
      ]);
      const registrationText = sourceFile.text.slice(
        fragment.registrations[0].range.start,
        fragment.registrations[0].range.end
      );
      assert.equal(
        registrationText,
        "registry.define('x-custom', VanillaElement)"
      );
    }
  );
});

test('recognizes current Lit decorators and static properties through resolved class identity', async () => {
  await withProject(
    {
      '/virtual/index.ts': dedent`import {LitElement} from 'lit';
import {customElement, property, state} from 'lit/decorators';
@customElement('x-lit')
export class CurrentLit extends LitElement {
  @property({attribute: 'user-name', reflect: true}) userName: string = '';
  @state() internal: boolean = false;
  static properties = {
    count: {attribute: 'count-alias'},
    hidden: {attribute: false},
  };
}
class NotLit {
  static properties = {other: {attribute: 'other-name'}};
}`,
      [litPackage[0]]: litPackage[1],
      [litDeclarations[0]]: litDeclarations[1],
      [decoratorDeclarations[0]]: decoratorDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      const fragment = fragments.find((item) =>
        item.declaration.id.endsWith('#CurrentLit')
      );
      assert.ok(fragment);
      assert.deepEqual(fragment.frameworks, ['vanilla', 'lit']);
      assert.deepEqual(
        fragment.registrations.map((registration) => registration.tagName),
        ['x-lit']
      );
      assert.deepEqual(
        fragment.registrations.map((registration) => registration.strategy),
        ['lit']
      );
      assert.deepEqual(fragment.attributes, [
        {name: 'user-name', fieldName: 'userName'},
        {name: 'count-alias', fieldName: 'count'},
      ]);
      assert.deepEqual(fragment.members, [
        {
          kind: 'field',
          name: 'userName',
          attribute: 'user-name',
          reflects: true,
        },
        {kind: 'field', name: 'internal'},
        {kind: 'field', name: 'count', attribute: 'count-alias'},
        {kind: 'field', name: 'hidden'},
      ]);
      assert.equal(
        fragments.some((item) => item.declaration.id.endsWith('#NotLit')),
        false
      );
      const decoratorEvidence = fragment.evidence.find(
        (item) => item.kind === 'custom-element-decorator'
      );
      assert.ok(decoratorEvidence);
      assert.equal(
        sourceFile.text.slice(
          decoratorEvidence.range.start,
          decoratorEvidence.range.end
        ),
        "@customElement('x-lit')"
      );
    }
  );
});

test('supports static getter properties with super spread', async () => {
  await withProject(
    {
      '/virtual/index.ts': dedent`
        import {LitElement} from 'lit';
        export class GetterElement extends LitElement {
          static get properties() {
            return {
              ...super.properties,
              value: {attribute: 'value-alias', reflect: true},
              hidden: {attribute: false},
            };
          }
          value = '';
          hidden = true;
        }
      `,
      [litPackage[0]]: litPackage[1],
      [litDeclarations[0]]: litDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      const fragment = fragments.find((item) =>
        item.declaration.id.endsWith('#GetterElement')
      );
      assert.ok(fragment);
      assert.deepEqual(fragment.attributes, [
        {name: 'value-alias', fieldName: 'value'},
      ]);
      assert.deepEqual(fragment.members, [
        {
          kind: 'field',
          name: 'value',
          attribute: 'value-alias',
          reflects: true,
        },
        {kind: 'field', name: 'hidden'},
      ]);
      assert.deepEqual(fragment.issues, []);
    }
  );
});

test('rejects a shadowed DOM base name and recognizes generic mixin metadata', async () => {
  await withProject(
    {
      '/virtual/index.ts': dedent`
        import {LitElement} from 'lit';
        import {property} from 'lit/decorators';
        class HTMLElement {}
        export class FakeElement extends HTMLElement {}
        customElements.define('x-fake', FakeElement);

        type Constructor<T> = new (...args: any[]) => T;
        function ReactiveMixin<T extends Constructor<globalThis.HTMLElement>>(Base: T) {
          return class extends Base {
            @property({attribute: 'disabled-state'}) disabled = false;
          };
        }
        export class MixedElement extends ReactiveMixin(LitElement) {}
        customElements.define('x-mixed', MixedElement);
      `,
      [litPackage[0]]: litPackage[1],
      [litDeclarations[0]]: litDeclarations[1],
      [decoratorDeclarations[0]]: decoratorDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      assert.equal(
        fragments.some((item) => item.declaration.id.endsWith('#FakeElement')),
        false
      );
      const mixin = fragments.find(
        (item) =>
          item.declaration.id.endsWith('#default') &&
          item.members.some((member) => member.name === 'disabled')
      );
      assert.ok(mixin);
      assert.deepEqual(mixin.attributes, [
        {name: 'disabled-state', fieldName: 'disabled'},
      ]);
      const mixed = fragments.find((item) =>
        item.declaration.id.endsWith('#MixedElement')
      );
      assert.ok(mixed);
      assert.deepEqual(mixed.frameworks, ['vanilla', 'lit']);
    }
  );
});

test('supports legacy Lit and compiled decorator forms', async () => {
  await withProject(
    {
      '/virtual/index.ts': dedent`import {LitElement} from 'lit-element';
import {customElement, property} from 'lit-element/decorators.js';
declare function __decorate(...args: any[]): any;
export class LegacyLit extends LitElement { value = ''; }
__decorate([property({attribute: 'value-alias'})], LegacyLit.prototype, 'value', void 0);
__decorate([customElement('x-legacy')], LegacyLit);`,
      '/virtual/node_modules/lit-element/package.json': JSON.stringify({
        name: 'lit-element',
        type: 'module',
        exports: {'.': './index.d.ts', './decorators.js': './decorators.d.ts'},
      }),
      '/virtual/node_modules/lit-element/index.d.ts':
        'export declare class LitElement extends HTMLElement {}',
      '/virtual/node_modules/lit-element/decorators.d.ts': dedent`export declare function customElement(tagName: string): any;
export declare function property(options?: {attribute?: string | boolean; reflect?: boolean}): any;`,
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      const fragment = fragments.find((item) =>
        item.declaration.id.endsWith('#LegacyLit')
      );
      assert.ok(fragment);
      assert.deepEqual(fragment.frameworks, ['vanilla', 'lit']);
      assert.deepEqual(
        fragment.registrations.map((registration) => registration.tagName),
        ['x-legacy']
      );
      assert.deepEqual(fragment.members, [
        {kind: 'field', name: 'value', attribute: 'value-alias'},
      ]);
      assert.deepEqual(fragment.attributes, [
        {name: 'value-alias', fieldName: 'value'},
      ]);
      assert.ok(
        fragment.evidence.some((item) => item.kind === 'compiled-decorator')
      );
    }
  );
});

test('keeps attribute spelling, explicit defaults and conversion syntax across Lit forms', async () => {
  const options = `{'attribute': 'readonly', reflect: true, type: String, converter: codecs.flag}`;
  const source = dedent`
    import {LitElement} from 'lit';
    import {property, state} from 'lit/decorators';
    const String = () => { throw Error('shadowed'); };
    class Decorated extends LitElement {
      @property(${options}) readOnly = true;
      @property() someURL = '';
      @state() noAttr = true;
    }
    class Static extends LitElement {
      static properties = {'readOnly': ${options}, someURL: {attribute: true}, noAttr: {attribute:false}};
    }
    class Getter extends LitElement {
      static get properties() {
        return {readOnly: ${options}, someURL: {}, noAttr: {state: true, attribute:'ignored'}};
      }
    }
    class Compiled extends LitElement {}
    __decorate([property(${options})], Compiled.prototype, 'readOnly', void 0);
    __decorate([property({})], Compiled.prototype, 'someURL', void 0);
    __decorate([state()], Compiled.prototype, 'noAttr', void 0);
  `;
  await withProject(
    {
      '/virtual/index.ts': source,
      [litPackage[0]]: litPackage[1],
      [litDeclarations[0]]: litDeclarations[1],
      [decoratorDeclarations[0]]: decoratorDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      assert.equal(fragments.length, 4);
      for (const fragment of fragments) {
        assert.deepEqual(fragment.attributes, [
          {name: 'readonly', fieldName: 'readOnly'},
          {name: 'someurl', fieldName: 'someURL'},
        ]);
        assert.deepEqual(fragment.members[0], {
          kind: 'field',
          name: 'readOnly',
          attribute: 'readonly',
          reflects: true,
        });
        const [read, enabled, disabled] = fragment.memberConfigurations!;
        assert.deepEqual(read.attribute, {kind: 'explicit', name: 'readonly'});
        assert.deepEqual(enabled.attribute, {kind: 'default', name: 'someurl'});
        assert.deepEqual(disabled.attribute, {kind: 'disabled'});
        assert.deepEqual(
          read.options.map(({name, range, value}) => [
            name,
            source.slice(range.start, range.end),
            value,
          ]),
          [
            ['attribute', "'readonly'", {kind: 'literal', value: 'readonly'}],
            ['reflect', 'true', {kind: 'literal', value: true}],
            ['type', 'String', {kind: 'reference', name: 'String'}],
            [
              'converter',
              'codecs.flag',
              {kind: 'reference', name: 'codecs.flag'},
            ],
          ]
        );
      }
    }
  );
});

test('shared property options retain each decorator and the original option ranges', async () => {
  const source = dedent`
    import {property as field} from 'lit/decorators';
    const shared = ({attribute: 'aka', reflect: true, type: String}) as const;
    const disabled = {attribute: false} as const;
    const mapOptions = {attribute: 'other-name'};
    const uncertain = {attribute: 'before', ...extra, attribute: 'after'};
    const final = {...extra, state: false, attribute: 'final'};
    class First extends HTMLElement {
      @field(shared) label = '';
      @field(disabled) hidden = false;
      @field(uncertain) pending = '';
      @field(final) ready = '';
    }
    class Second extends HTMLElement {
      @field((shared)) title = '';
      static properties = {other: mapOptions};
    }
    function unrelated(shared: any) { shared.attribute = 'shadow'; }
  `;
  await withProject(
    {
      '/virtual/index.ts': source,
      [litPackage[0]]: litPackage[1],
      [decoratorDeclarations[0]]: decoratorDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const [first, second] = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });

      assert.deepEqual(first.attributes, [
        {name: 'aka', fieldName: 'label'},
        {name: 'final', fieldName: 'ready'},
      ]);
      assert.deepEqual(second.attributes, [{name: 'aka', fieldName: 'title'}]);
      assert.equal(first.memberConfigurations?.[1].attribute.kind, 'disabled');
      assert.equal(first.issues[0].range?.start, source.indexOf('...extra'));
      assert.equal(
        second.memberConfigurations?.[1].attribute.kind,
        'unresolved'
      );

      for (const [fragment, memberName, decorator] of [
        [first, 'label', '@field(shared)'],
        [second, 'title', '@field((shared))'],
      ] as const) {
        const config = fragment.memberConfigurations![0];
        assert.equal(config.memberName, memberName);
        assert.equal(config.owner, fragment.declaration.id);
        assert.equal(config.range.start, source.indexOf(decorator));
        assert.equal(
          source.slice(config.range.start, config.range.end),
          decorator
        );
        assert.deepEqual(
          config.options.map(({name, range}) => [
            name,
            source.slice(range.start, range.end),
          ]),
          [
            ['attribute', "'aka'"],
            ['reflect', 'true'],
            ['type', 'String'],
          ]
        );
      }
    }
  );
});

test('unproven property options keep uncertainty at the argument', async () => {
  const cases = [
    'missing',
    'imported',
    'mutable',
    'late',
    'dynamic',
    'alias',
    'exposed',
    'published',
    'escaped',
    'shorthand',
    'modified',
    'fake',
    'consumed',
    'ambiguous',
  ];
  const source = `
    import {property} from 'lit/decorators';
    import {imported} from './other.js';
    let mutable = {attribute: 'mutable'};
    const dynamic: {attribute: 'dynamic'} = make();
    const original = {attribute: 'original'};
    const alias = original;
    export const exposed = {attribute: 'exposed'};
    const published = {attribute: 'published'};
    export {published as publicOptions};
    const escaped = {attribute: 'escaped'};
    consume(escaped);
    const shorthand = {attribute: 'shorthand'};
    const container = {shorthand};
    const modified = {attribute: 'modified'};
    modified.attribute = 'changed';
    const fake = {attribute: 'fake'};
    function __decorate(...args: unknown[]) {}
    class Other extends HTMLElement { value = ''; }
    __decorate([property(fake)], Other.prototype, 'value', void 0);
    const consumed = {attribute: 'consumed'};
    function shadow(property: any) {
      class Inner { @property(consumed) another = ''; }
    }
    // 🎟 Conflicting bindings can have individual symbol identities.
    const ambiguous = {attribute: 'first'};
    const ambiguous = {attribute: 'second'};
    class Example extends HTMLElement {
      ${cases.map((name, i) => `@property(${name}) value${i} = '';`).join('\n')}
      @property({attribute: 'known'}) independent = '';
    }
    const late = {attribute: 'late'};
    factory();
    const early = {attribute: 'not-yet-initialized'};
    function factory() {
      class Early extends HTMLElement { @property(early) label = ''; }
    }
    const outer = {attribute: 'outer'};
    function nested(outer: unknown) {
      class Shadowed extends HTMLElement { @property(outer) label = ''; }
    }
  `;
  await withProject(
    {
      '/virtual/index.ts': source,
      '/virtual/other.ts': "export const imported = {attribute: 'imported'};",
      [litPackage[0]]: litPackage[1],
      [decoratorDeclarations[0]]: decoratorDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const fragments = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      const example = fragments.find((item) =>
        item.declaration.id.endsWith('#Example')
      );
      assert.ok(example);
      assert.deepEqual(example.attributes, [
        {name: 'known', fieldName: 'independent'},
      ]);
      assert.deepEqual(
        example.issues.map(({range}) => source.slice(range?.start, range?.end)),
        cases
      );
      for (const name of ['Other', 'Early', 'Shadowed']) {
        const record = fragments.find((item) =>
          item.declaration.id.endsWith('#' + name)
        );
        assert.equal(
          record?.memberConfigurations?.[0].attribute.kind,
          'unresolved',
          name
        );
      }
    }
  );
});

test('only verified installed helper calls can share constant options', async () => {
  const text = dedent`
    import {property as field} from 'lit/decorators.js';
    import {__decorate as apply} from 'tslib';
    function __decorate(...args: unknown[]) {}
    const shared = {attribute: 'shared'};
    const escaped = {attribute: 'escaped'};
    class First extends HTMLElement {}
    class Second extends HTMLElement {}
    class Other extends HTMLElement {}
    apply([field(shared)], First.prototype, 'title', void 0);
    apply([field(shared)], Second.prototype, 'label', void 0);
    apply([field(escaped)], First.prototype, 'value', void 0);
    __decorate([field(escaped)], Other.prototype, 'other', void 0);
  `;
  await withProject(
    {'/virtual/index.ts': text},
    async ({checker, program, sourceFile}) => {
      const fragments = await litFrameworkStrategy.collect({
        checker,
        program,
        sourceFiles: [sourceFile],
        supplementary: true,
      });

      const writes = fragments.flatMap((fragment) =>
        (fragment.configurationWrites ?? []).flatMap((write) =>
          write.kind === 'member' ? [write.configuration] : []
        )
      );
      assert.deepEqual(
        writes.map((entry) => [entry.memberName, entry.attribute.kind]),
        [
          ['title', 'explicit'],
          ['value', 'unresolved'],
          ['label', 'explicit'],
        ]
      );
    }
  );
});

test('retains converter forms without serializing source bodies or executing them', async () => {
  const source = dedent`
    import {LitElement} from 'lit';
    class Example extends LitElement {
      static properties = {
        custom: {converter},
        inline: {converter: () => {throw Error('secret');}},
        method: {converter(value) {return value;}},
        directions: {converter: {fromAttribute() {}, toAttribute: () => secret()}},
        partial: {converter: {...more, fromAttribute}},
        dynamic: {converter: choose(), attribute: 'dynamic-attr'},
      };
    }
  `;
  await withProject(
    {
      '/virtual/index.ts': source,
      [litPackage[0]]: litPackage[1],
      [litDeclarations[0]]: litDeclarations[1],
    },
    async ({program, checker, sourceFile}) => {
      const [fragment] = await collectFrameworkMetadata({
        program,
        checker,
        sourceFiles: [sourceFile],
      });
      const configs = fragment.memberConfigurations!;
      assert.deepEqual(
        configs.map((config) => config.options[0].value),
        [
          {kind: 'reference', name: 'converter'},
          {kind: 'function'},
          {kind: 'function'},
          {
            kind: 'object',
            keys: ['fromAttribute', 'toAttribute'],
            incomplete: false,
          },
          {kind: 'object', keys: ['fromAttribute'], incomplete: true},
          {kind: 'unresolved'},
        ]
      );
      assert.deepEqual(fragment.issues, []);
      assert.equal(fragment.members.at(-1)?.attribute, 'dynamic-attr');
      assert.doesNotMatch(JSON.stringify(configs), /secret|choose/);
      assert.deepEqual(JSON.parse(JSON.stringify(configs)), configs);
      const {start, end} = configs[1].options[0].range;
      assert.equal(source.slice(start, end), "() => {throw Error('secret');}");
    }
  );
});

test('bounds unknown option writes by member and recovers only proven facts', async () => {
  for (const write of ['...options', '[key]: true']) {
    const source = dedent`
      import {LitElement} from 'lit';
      class Example extends LitElement {
        static properties = {
          readOnly: {attribute:'old', ${write}, attribute:'new'},
          labelText: {${write}, state:false, attribute:'final-name'},
          ignored: {${write}, attribute:false},
          otherValue: {},
        };
      }
    `;
    await withProject(
      {
        '/virtual/index.ts': source,
        [litPackage[0]]: litPackage[1],
        [litDeclarations[0]]: litDeclarations[1],
      },
      async ({program, checker, sourceFile}) => {
        const [fragment] = await collectFrameworkMetadata({
          program,
          checker,
          sourceFiles: [sourceFile],
        });
        assert.deepEqual(fragment.attributes, [
          {name: 'final-name', fieldName: 'labelText'},
          {name: 'othervalue', fieldName: 'otherValue'},
        ]);
        assert.equal(fragment.issues.length, 1);
        const {start, end} = fragment.issues[0].range!;
        assert.equal(start, source.indexOf(write));
        assert.equal(source.slice(start, end), write.split(':')[0]);
      }
    );
  }
});

test('shared installed bases resolve each extends expression once', async () => {
  const text = [
    "import {LitElement} from 'lit';",
    'class Root extends LitElement {}',
    'class Shared extends Root {}',
    'class Primary extends Shared {static properties = {primary: {}};}',
    'class Secondary extends Shared {static properties = {secondary: {}};}',
    'class Nested extends Primary {static properties = {...super["properties"], nested: {}};}',
  ].join('\n');
  await withProject(
    {'/virtual/index.ts': text},
    async ({checker, program, sourceFile}) => {
      const starts = [...text.matchAll(/extends (\w+)/g)].map(
        (hit) => hit.index + 'extends '.length
      );
      const visits: number[] = [];
      const read = checker.getSymbolAtLocation.bind(checker);
      spyOnSymbolLookup(checker).mockImplementation((node) => {
        if (
          node.getSourceFile() === sourceFile &&
          starts.includes(node.getStart())
        )
          visits.push(node.getStart());
        return read(node);
      });
      const facts = await litFrameworkStrategy.collect({
        checker,
        program,
        sourceFiles: [sourceFile],
        supplementary: true,
      });
      assert.deepEqual(
        visits.sort((a, b) => a - b),
        starts
      );
      for (const [owner, key] of [
        ['Primary', 'primary'],
        ['Secondary', 'secondary'],
        ['Nested', 'nested'],
      ] as const) {
        const fragment = facts.find((f) => f.declaration.exportName === owner);
        assert.deepEqual(
          fragment?.evidence
            .filter((e) => e.kind === 'static-reactive-properties')
            .map((e) => e.memberName),
          [key],
          owner
        );
      }
    }
  );
});
