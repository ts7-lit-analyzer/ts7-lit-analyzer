import assert from 'node:assert/strict';
import {renameSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {test, vi, type TestContext} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
  type LazyRegistrySession,
  type TemplateAnalysisOptions,
} from '../packages/analyzer-core/dist/index.js';
import {
  contextFor,
  sourceParsers,
} from '../packages/analyzer-core/dist/project-context.js';
import {CurrentResults} from '../packages/analyzer-core/dist/template/current-results.js';
import {ContextualWrites} from '../packages/analyzer-core/dist/template/semantics/contextual-writes.js';
import {
  withAnalyzerWork,
  type AnalyzerWork,
} from '../packages/cem-analyzer/dist/embedded.js';
import {Artifacts} from '../packages/cem-analyzer/dist/recovery/artifacts.js';
import type {SnapshotRetention} from '../packages/cem-analyzer/dist/session/snapshot-retention.js';
import {imports, markup} from '../packages/analyzer-core/test/rule-fixture.js';
import {createTestProject} from './project-builder.js';
import {
  pkg,
  files,
  header,
  implementation,
  barrel,
  repaired,
  guard,
  manifest,
} from './scenarios/installed-factory.js';

const missing = 'binding-type-unavailable';
const opaque = 'unsupported-lit-binding-value';
const mismatch = 'no-incompatible-type-binding';
const placement = 'no-invalid-directive-binding';
const use =
  imports +
  `
import {watch as mark} from 'marks/all';
import {watch} from 'marks/one';
import type {DirectiveResult} from 'lit/directive.js';
import {repeat} from 'lit/directives/repeat.js';
declare const flag: boolean, uncertain: unknown, other: DirectiveResult;
`;
const element = (expression: string) =>
  markup('😀<div ${' + expression + '}></div>');

function fixture(t: TestContext, eagerness: 'eager' | 'lazy', source: string) {
  const {root, write} = createTestProject(t.onTestFinished);
  write('package.json', '{"type":"module"}');
  const configFileName = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        skipLibCheck: true,
        module: 'NodeNext',
        target: 'ES2022',
      },
      files: ['use.ts'],
    })
  );
  for (const [name, text] of Object.entries(files)) {
    write(pkg + name, text);
  }
  symlinkSync(
    join(import.meta.dirname, 'fixtures/reference/node_modules/lit'),
    join(root, 'node_modules/lit'),
    'dir'
  );
  const file = write('use.ts', source);
  async function open(deny?: string) {
    const registry = await createRegistrySession({
      mode: 'consumer',
      configFileName,
      eagerness,
      ...(deny && {
        metadata: {allowRead: (name: string) => name !== join(root, pkg, deny)},
      }),
    });
    t.onTestFinished(() => registry.dispose());
    const session = createTemplateAnalysisSession(registry);
    async function run(options?: TemplateAnalysisOptions) {
      const current = options
        ? createTemplateAnalysisSession(registry, options)
        : session;
      const result = await current.analyzeFile(file);
      return {
        issues: result.issues.map(({code, range}) => [
          code,
          range && source.slice(range.start, range.end),
        ]),
        diagnostics: result.diagnostics.map(({source: id, range}) => [
          id,
          source.slice(range.start, range.end),
        ]),
      };
    }
    return {registry, run, session};
  }
  return {open, write, root, file};
}

for (const eagerness of ['eager', 'lazy'] as const) {
  test(
    eagerness +
      ' element contracts survive an unresolvable result wrapper and its repair',
    async (t) => {
      const verified = [
        'mark()',
        'watch()',
        'flag ? (mark()) : nothing',
        'flag ? noChange : watch()',
      ];
      const bad = ['flag ? mark() : 42', 'flag ? 0 : watch()', '42'];
      const source =
        use +
        [...verified, ...bad, 'other', 'uncertain', 'repeat([1], x => x)']
          .map(element)
          .join('\n');
      const {open, write} = fixture(t, eagerness, source);
      const {registry, run} = await open();
      const issues = [
        [opaque, 'other'],
        [missing, 'uncertain'],
      ];
      const diagnostics = [
        ...bad.map((x) => [mismatch, x]),
        [placement, 'repeat([1], x => x)'],
      ];
      assert.deepEqual(await run(), {issues, diagnostics});
      for (const off of [mismatch, placement]) {
        assert.deepEqual(await run({rules: {[off]: 'off'}}), {
          issues,
          diagnostics: diagnostics.filter(([id]) => id !== off),
        });
      }
      const fileName = write(pkg + 'leaf.d.ts', repaired);
      await registry.update([{fileName, text: repaired}]);
      assert.deepEqual(await run(), {issues, diagnostics});
      assert.deepEqual(await (await open()).run(), await run());
    }
  );
  test(
    eagerness + ' element evidence cannot authorize a value-bearing part',
    async (t) => {
      const source =
        use +
        markup(
          '<input .checked=${mark()} title=${mark()} ?hidden=${mark()} @input=${mark()}>'
        ) +
        markup('<p>${watch()}</p>');
      const {open, write} = fixture(t, eagerness, source);
      for (const [text, reason] of [
        [header, missing],
        [repaired, opaque],
      ] as const) {
        write(pkg + 'leaf.d.ts', text);
        const {run} = await open();
        assert.deepEqual(await run(), {
          diagnostics: [],
          issues: ['checked', 'title', 'hidden', 'input', 'watch()'].map(
            (expr) => [reason, expr]
          ),
        });
      }
    }
  );
  test(
    eagerness +
      ' installed evidence belongs to the selected entry and its current files',
    async (t) => {
      const source = use + element('mark()') + element('watch()');
      const {open, write} = fixture(t, eagerness, source);
      const {registry, run} = await open();
      const good = {issues: [], diagnostics: []};
      const unavailable = {
        issues: [
          [missing, 'mark()'],
          [missing, 'watch()'],
        ],
        diagnostics: [],
      };
      assert.deepEqual(await run(), good);
      assert.deepEqual(await (await open('leaf.js')).run(), unavailable);
      for (const [path, text, expected] of [
        [
          'main.js',
          "export {watch} from './missing.js';",
          {issues: [[missing, 'mark()']], diagnostics: []},
        ],
        ['main.js', barrel, good],
        ['leaf.js', implementation.replace(guard, ''), unavailable],
        ['leaf.js', implementation, good],
        ['leaf.d.ts', header.replace('typeof retain', 'unknown'), unavailable],
        ['leaf.d.ts', header, good],
      ] as const) {
        write(pkg + path, text);
        await registry.update([]);
        assert.deepEqual(await run(), expected, path);
        const fresh = await open();
        assert.deepEqual(await fresh.run(), expected, path);
        await fresh.registry.dispose();
      }
    }
  );
}

test('unverified installed behavior does not erase the other branch or grant compatibility', async (t) => {
  const source =
    use +
    ['mark()', 'flag ? mark() : 42', 'flag ? 0 : mark()']
      .map(element)
      .join('\n');
  const {open, write} = fixture(t, 'lazy', source);
  const {run, registry} = await open();
  const expected = {
    diagnostics: [
      [mismatch, 'flag ? mark() : 42'],
      [mismatch, 'flag ? 0 : mark()'],
    ],
    issues: ['mark()', 'flag ? mark() : 42', 'flag ? 0 : mark()'].map(
      (expr) => [missing, expr]
    ),
  };
  for (const [needle, change] of [
    ["from 'lit/async-directive.js'", "from './local.js'"],
    ['make(Observe)', 'make(Other)'],
    ['make(Observe)', 'helper(Observe)'],
    ['Kind.ELEMENT', 'Kind.CHILD'],
    ['Observe.subscribe(this);', 'part["set" + "Value"](42);'],
    ['Observe.subscribe(this);', 'this["set" + "Value"](42);'],
    ['Observe.subscribe(this);', 'part._$setValue(42);'],
    ['export {watch};', "export {watch}; export {watch} from './other.js';"],
    ['var Observe', 'Kind.ELEMENT = 2; var Observe'],
    ['export {watch};', 'if (true) { var watch = () => 42; } export {watch};'],
    ['Observe.subscribe(this);', '(this)["set" + "Value"](42);'],
    ['Observe.subscribe(this);', 'arguments[0].type = 2;'],
    ['this.ids = new Set();', 'this.ids = (arguments[0].type = 2);'],
    ['this.ids = new Set();', 'this.ids = capture(this);'],
    [
      'Observe.subscribe(this);',
      'const self = this; self["set" + "Value"](42);',
    ],
    [
      'refresh() {}',
      'refresh() { const self = this; self["set" + "Value"](42); }',
    ],
    ['super(info);', ''],
    ['super(info);', 'super(info = {type: Kind.ELEMENT});'],
    ['this.ids = new Set();', 'this.ids = (info.type = Kind.ELEMENT);'],
    ['this.ids = new Set();', 'this.ids = (Kind.ELEMENT = 2);'],
    ['this.ids = new Set();', 'this._$resolve = () => 42;'],
    ['this.ids = new Set();', 'this.__proto__ = replacement;'],
    ['if (part.type', 'part.type = 2; if (part.type'],
    ['if (part.type', 'part = other; if (part.type'],
    ['if (part.type', 'Kind.ELEMENT++; if (part.type'],
    [
      'if (part.type',
      "Object.defineProperty(this, 'update', {}); if (part.type",
    ],
    ['var watch', 'var Observe = replacement; var watch'],
    ['var watch', 'Observe.prototype.update = replacement; var watch'],
    ['var watch', 'patch(Observe); var watch'],
    ['refresh() {}', 'refresh() {} _$resolve() { return 42; }'],
    ['render() {', "['update']() { return 42; } render() {"],
    [guard, 'if (info.skip) return; ' + guard],
    [guard, guard + ' this.update = alternate;'],
    [guard, guard + ' this.setValue(42);'],
    [guard, guard + ' this["setValue"](42);'],
    ['return retain;', 'return 1;'],
    ['if (!this.isConnected)', 'const retain = 1; if (!this.isConnected)'],
    ['var watch = make(Observe);', 'var watch = make(Observe); watch = other;'],
    ['export {watch};', 'export {other as watch};'],
  ] as const) {
    const text = implementation.replace(needle, change);
    assert.notEqual(text, implementation);
    write(pkg + 'leaf.js', text);
    await registry.update([]);
    assert.deepEqual(await run(), expected, change);
  }
  write(pkg + 'leaf.js', implementation);
  await registry.update([]);
  const result = await run();
  assert.deepEqual(result, {diagnostics: expected.diagnostics, issues: []});
});

test('declarations and signature identities are independent evidence', async (t) => {
  const source = use + element('mark()');
  const {open, write} = fixture(t, 'lazy', source);
  const {registry, run} = await open();
  const expected = {diagnostics: [], issues: [[missing, 'mark()']]};
  for (const [needle, change] of [
    ['typeof Observe', 'typeof Other'],
    ['lit-html/directive.js', 'some-library/directive.js'],
    ['typeof retain', 'Missing'],
    ['typeof retain', 'symbol'],
    ['typeof retain', 'any'],
    ['typeof retain', 'unknown'],
    ['extends Base', 'extends Lookalike'],
    ['DirectiveResult<', 'OtherResult<'],
  ] as const) {
    const text = header.replace(needle, change);
    const fileName = write(pkg + 'leaf.d.ts', text);
    await registry.update([{fileName, text}]);
    assert.deepEqual(await run(), expected, change);
  }
  const fileName = write(pkg + 'leaf.d.ts', header);
  await registry.update([{fileName, text: header}]);
  assert.deepEqual(await run(), {diagnostics: [], issues: []});
  write(
    pkg + 'node_modules/lit-html/package.json',
    '{"name":"lit-html","type":"module","exports":{"./directive.js":"./directive.d.ts"}}'
  );
  write(
    pkg + 'node_modules/lit-html/directive.d.ts',
    'export type Missing = never;'
  );
  assert.deepEqual(await (await open()).run(), expected);
});

test('an installed factory requires both the original call and the actual alternative', async (t) => {
  const uncertain = [
    'mark?.()',
    'mark(...args)',
    'flag ? mark() : uncertain',
    'flag ? alias : mark()',
    'flag ? mark() : borrowed.noChange',
    'flag ? mark() : (alias as typeof nothing)',
    'flag ? mark() : placeholder()',
    'stored()',
    'true ? mark() : 42',
  ];
  const source =
    use +
    `
 declare const args: [], alias: unique symbol, borrowed:typeof import('lit');
 declare function placeholder():typeof nothing;
 const stored=mark;
 ` +
    uncertain.map(element).join('\n');
  const {open} = fixture(t, 'lazy', source);
  const {run} = await open();
  assert.deepEqual(await run(), {
    issues: uncertain.map((expr) => [missing, expr]),
    diagnostics: [],
  });
});

test('changing or retiring an installed source revokes the captured evidence', async (t) => {
  const source = use + element('mark()');
  const {root, open} = fixture(t, 'lazy', source);
  const {registry, run} = await open();
  const entry = join(root, pkg, 'main.d.ts');
  const fileName = join(root, pkg, 'leaf.js');
  const good = {issues: [], diagnostics: []};
  const missingSource = {issues: [[missing, 'mark()']], diagnostics: []};
  assert.deepEqual(await run(), good);

  const view = registry.current();
  assert.ok(view);
  const lookup = await contextFor(registry).read(view, async (access) => {
    const current = () => access.installedFactory(entry, 'marks/all', 'watch');
    assert.equal(current()?.fileName, fileName);
    assert.equal(
      access.installedFactory(entry, 'marks/one', 'watch'),
      undefined
    );
    assert.equal(
      access.installedFactory(entry, 'marks/all', 'absent'),
      undefined
    );
    return current;
  });
  assert.throws(lookup, /expired/);
  const text = implementation.replace(guard, '');
  await registry.update([{fileName, text}]);
  assert.deepEqual(await run(), missingSource);
  const fresh = await open();
  await fresh.registry.update([{fileName, text}]);
  assert.deepEqual(await fresh.run(), missingSource);
  await registry.update([{fileName, text: implementation}]);
  assert.deepEqual(await run(), good);
});

test('one installed implementation is parsed once across entry points', async (t) => {
  const {open, root} = fixture(
    t,
    'lazy',
    use + element('mark()') + element('watch()') + element('mark()')
  );
  const {registry, run} = await open();
  const parse = sourceParsers.get(registry);
  assert.ok(parse);
  let parses = 0;
  sourceParsers.set(registry, async (file, text) => {
    if (file === join(root, pkg, 'leaf.js')) {
      parses++;
    }
    return parse(file, text);
  });
  const result = await run();
  assert.deepEqual(result, {issues: [], diagnostics: []});
  assert.deepEqual(await run({strict: true}), result);
  assert.equal(parses, 1);
});

for (const entry of ['one', 'all']) {
  test(
    'only ' +
      entry +
      ' is imported while a declaration is replaced and restored',
    async (t) => {
      const code =
        imports +
        "import {watch} from 'marks/" +
        entry +
        "';" +
        element('watch()');
      const {open, write} = fixture(t, 'lazy', code);
      const {registry, run} = await open();
      const good = {issues: [], diagnostics: []};
      assert.deepEqual(await run(), good);
      write(pkg + 'leaf.d.ts', 'export declare const watch: () => unknown;');
      await registry.update([]);
      assert.deepEqual(await run(), {
        issues: [[missing, 'watch()']],
        diagnostics: [],
      });
      write(pkg + 'leaf.d.ts', header);
      await registry.update([]);
      assert.deepEqual(await run(), good);
      assert.deepEqual(await (await open()).run(), good);
    }
  );
}

test('a different runtime export cannot borrow a genuine class or sentinel', async (t) => {
  const {open, write} = fixture(t, 'lazy', use + element('mark()'));
  for (const [module, name, local] of [
    ['lit', 'noChange', 'export const noChange:42;'],
    [
      'lit/async-directive.js',
      'AsyncDirective',
      'export class AsyncDirective {}',
    ],
  ] as const) {
    const from = "'" + module + "'";
    const facade = "'./bridge.js'";
    write(
      pkg + 'bridge.d.ts',
      'export * from ' +
        from +
        '; export {' +
        name +
        ' as original} from ' +
        from +
        ';' +
        local
    );
    write(
      pkg + 'leaf.d.ts',
      header.replace(from, facade).replace(name + ' as', 'original as')
    );
    write(pkg + 'leaf.js', implementation.replace(from, facade));
    const {run} = await open();
    assert.deepEqual(
      await run(),
      {diagnostics: [], issues: [[missing, 'mark()']]},
      name
    );
  }
});

test('independent typed calls keep their own failures', async (t) => {
  const bad = ['flag ? mark() : size()', 'flag ? size() : watch()'];
  const {open} = fixture(
    t,
    'lazy',
    use + 'declare function size():number;' + bad.map(element).join('\n')
  );
  const {run} = await open();
  assert.deepEqual(await run(), {
    diagnostics: bad.map((x) => [mismatch, x]),
    issues: [],
  });
});

test('unpaired, denied or oversized inputs cannot replace a registered component', async (t) => {
  const code =
    imports +
    "import {watch} from 'marks/all';" +
    element('watch()') +
    "class Badge extends HTMLElement {} customElements.define('x-badge', Badge);";
  const {open, root, write} = fixture(t, 'lazy', code);
  const unknown = {diagnostics: [], issues: [[missing, 'watch()']]};
  async function check() {
    const {registry, run} = await open();
    const result = await run({
      strict: false,
      rules: {'no-missing-element-type-definition': 'off'},
    });
    assert.deepEqual(result, unknown);
    assert.ok(registry.current()?.byTagName('x-badge'));
    await registry.dispose();
  }

  for (const text of ['broken(', ' '.repeat(1024 * 1024) + implementation]) {
    write(pkg + 'leaf.js', text);
    await check();
  }

  write(pkg + 'leaf.js', implementation);
  for (const text of [
    "export {watch} from '../other/leaf.js';",
    "export {watch} from './unpaired.js';",
    "export {watch} from './leaf.js'; export {watch} from './other.js';",
  ]) {
    write(pkg + 'main.js', text);
    write('node_modules/other/leaf.js', implementation);
    write(pkg + 'unpaired.js', implementation);
    await check();
  }
  write(pkg + 'main.js', barrel);
  const leaf = join(root, pkg, 'leaf.js');
  const moved = join(root, pkg, 'moved.js');
  renameSync(leaf, moved);
  await check();
  symlinkSync(moved, leaf);
  await check();
});

test('the verified package manifest cannot be a second link', async (t) => {
  const {root, open, write} = fixture(t, 'lazy', use + element('watch()'));
  const alternate = write(pkg + 'other.json', manifest);
  const file = join(root, pkg, 'package.json');
  renameSync(file, join(root, pkg, 'previous.json'));
  symlinkSync(alternate, file);
  const {run} = await open();
  assert.deepEqual(await run(), {
    diagnostics: [],
    issues: [[missing, 'watch()']],
  });
});

for (const mode of ['replace', 'abort']) {
  test('a late eager collection cannot publish after ' + mode, async (t) => {
    const {open, root} = fixture(t, 'eager', use + element('mark()'));
    const {registry, run} = await open();
    const context = contextFor(registry);
    // Gate only the initial collection, without exposing retention to consumers.
    const {retention} = context as typeof context & {
      readonly retention: SnapshotRetention;
    };
    const enter = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    const acquire = retention.run.bind(retention);
    retention.run = (snapshot, operation) =>
      acquire(snapshot, async () => {
        retention.run = acquire;
        enter.resolve();
        await gate.promise;
        return operation();
      });
    const ctrl = new AbortController();
    const pending = registry.collect({signal: ctrl.signal});
    try {
      await enter.promise;
      if (mode === 'abort') {
        ctrl.abort(new Error('cancelled consumer'));
      } else {
        await registry.update([
          {
            fileName: join(root, pkg, 'leaf.js'),
            text: implementation.replace(guard, ''),
          },
        ]);
      }
    } finally {
      gate.resolve();
    }
    if (mode === 'abort') {
      await assert.rejects(pending, /cancelled consumer/);
      assert.equal(registry.current(), undefined);
      assert.deepEqual(await run(), {diagnostics: [], issues: []});
    } else {
      await pending;
      const view = registry.current();
      assert.ok(view);
      assert.equal(context.committedResult?.snapshotId, view.snapshotId);
      assert.deepEqual(await run(), {
        diagnostics: [],
        issues: [[missing, 'mark()']],
      });
    }
  });
}

test('the presence of an unrelated installed factory cannot change a different failing call', async (t) => {
  const isolated =
    imports +
    "import {other} from './other.js'; declare const flag:boolean;" +
    element('flag ? other() : 42');
  const results = [];
  for (const extra of ['', "import {watch} from 'marks/one';"]) {
    const {open, write} = fixture(t, 'lazy', extra + isolated);
    write('other.d.ts', 'export declare const other:()=>Missing;');
    const {run} = await open();
    results.push(await run());
  }
  assert.deepEqual(results[0], results[1]);
});

test('multiple declaration stars require a unique value route to the selected factory', async (t) => {
  const {open, write} = fixture(
    t,
    'lazy',
    use + element('mark()') + element('watch()')
  );
  const good = {issues: [], diagnostics: []};
  const missingEntry = {issues: [[missing, 'mark()']], diagnostics: []};
  const original = files['main.d.ts'];
  write(pkg + 'main.d.ts', original + "export * from './other.js';");
  write(pkg + 'other.d.ts', 'export declare const second: () => void;');
  assert.deepEqual(await (await open()).run(), good);
  assert.deepEqual(await (await open('nested.d.ts')).run(), missingEntry);
  write(pkg + 'other.d.ts', "export * from './leaf.js';");
  assert.deepEqual(await (await open()).run(), good);
  write(pkg + 'other.d.ts', "export * from './main.js';");
  assert.deepEqual(await (await open()).run(), missingEntry);
  write(pkg + 'other.d.ts', 'export declare const watch: () => unknown;');
  assert.deepEqual(await (await open()).run(), missingEntry);
  for (const entry of [
    "export type {watch} from './leaf.js';",
    "export type * from './leaf.js';",
    original + "export * from './missing.js';",
  ]) {
    write(pkg + 'main.d.ts', entry);
    assert.deepEqual(await (await open()).run(), missingEntry, entry);
  }
  write(pkg + 'main.d.ts', "export {watch} from './leaf.js';");
  assert.deepEqual(await (await open()).run(), good);
});

test('an installed factory without a Lit wrapper cannot change an unrelated conditional', async (t) => {
  const expression = 'flag ? watch() : 42';
  const {open, write} = fixture(t, 'lazy', use + element(expression));
  write(
    pkg + 'leaf.d.ts',
    'declare class C {} export declare const watch: () => Missing<typeof C>;'
  );
  write(pkg + 'leaf.js', 'export const watch = () => 0;');
  assert.deepEqual(await (await open()).run(), {
    issues: [[missing, expression]],
    diagnostics: [],
  });
});

test('a different export cannot borrow the type of the original sentinel', async (t) => {
  const {open, write} = fixture(t, 'lazy', use + element('mark()'));
  write(
    pkg + 'bridge.d.ts',
    "export declare const noChange: typeof import('lit').noChange;"
  );
  write(pkg + 'bridge.js', 'export const noChange = 42;');
  write(pkg + 'leaf.d.ts', header.replace("from 'lit'", "from './bridge.js'"));
  write(
    pkg + 'leaf.js',
    implementation.replace("from 'lit'", "from './bridge.js'")
  );
  assert.deepEqual(await (await open()).run(), {
    issues: [[missing, 'mark()']],
    diagnostics: [],
  });
});

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode +
      ' snapshots release removed entries and reuse unchanged implementation text',
    async (t) => {
      const {open, file, root} = fixture(t, mode, use + element('mark()'));
      const read = vi.spyOn(Artifacts.prototype, 'read');
      t.onTestFinished(() => {
        read.mockRestore();
      });
      const {registry, run} = await open();
      const entry = join(root, pkg, 'main.d.ts');
      async function source() {
        const current = registry.current();
        assert.ok(current);
        return contextFor(registry).read(current, async (access) =>
          access.installedFactory(entry, 'marks/all', 'watch')
        );
      }
      const good = {issues: [], diagnostics: []};
      assert.deepEqual(await run(), good);
      assert.ok(await source());
      assert.deepEqual(await run({strict: true}), good);
      await registry.update([]);
      assert.deepEqual(await run(), good);
      assert.equal(
        read.mock.calls.filter(
          ([, path]) => path === join(root, pkg, 'leaf.js')
        ).length,
        1
      );
      await registry.update([
        {fileName: file, text: imports + markup('<div></div>')},
      ]);
      assert.deepEqual(await run(), good);
      assert.equal(await source(), undefined);
    }
  );
}

test('unrelated entry points do not consume the declaration watch budget', async (t) => {
  const {root, open, write} = fixture(
    t,
    'lazy',
    imports + "import {watch} from 'marks/one';" + element('watch()')
  );
  write(pkg + 'leaf.d.ts', 'export declare const watch:()=>unknown;');
  const observe = vi.spyOn(Artifacts.prototype, 'watchDeclaration');
  t.onTestFinished(() => {
    observe.mockRestore();
  });
  const {run} = await open();
  assert.deepEqual(await run(), {
    diagnostics: [],
    issues: [[missing, 'watch()']],
  });
  assert.equal(
    observe.mock.calls.some(
      ([, path]) => path === join(root, pkg, 'leaf.d.ts')
    ),
    false
  );
});

test('a type-only facade is not evidence for the paired JavaScript imports', async (t) => {
  const {open, write} = fixture(t, 'lazy', use + element('mark()'));
  for (const name of ['lit', 'lit/async-directive.js']) {
    const original = "'" + name + "'";
    write(pkg + 'bridge.d.ts', 'export type * from ' + original + ';');
    write(pkg + 'bridge.js', 'export {};');
    write(pkg + 'leaf.d.ts', header.replace(original, "'./bridge.js'"));
    write(pkg + 'leaf.js', implementation.replace(original, "'./bridge.js'"));
    assert.deepEqual(await (await open()).run(), {
      issues: [[missing, 'mark()']],
      diagnostics: [],
    });
  }
});

test('constructor and update may use the same local parameter spelling', async (t) => {
  const {open, write} = fixture(t, 'lazy', use + element('mark()'));
  write(pkg + 'leaf.js', implementation.replaceAll('info', 'part'));
  assert.deepEqual(await (await open()).run(), {issues: [], diagnostics: []});
});

test('reachable ordinary alternatives retain the same element diagnostic as direct expressions', async (t) => {
  const ordinary = ['({})', '[]', 'null', 'undefined'];
  const expressions = ordinary.flatMap((x) => [
    x,
    'flag ? mark() : ' + x,
    'flag ? ' + x + ' : mark()',
  ]);
  const {open, write} = fixture(
    t,
    'lazy',
    use + expressions.map(element).join('\n')
  );
  const diagnostics = expressions.map((x) => [mismatch, x]);
  const {run, registry} = await open();
  assert.deepEqual(await run(), {issues: [], diagnostics});
  write(pkg + 'leaf.js', implementation.replace(guard, ''));
  await registry.update([]);
  const issues = expressions
    .filter((x) => x.includes('mark()'))
    .map((x) => [missing, x]);
  assert.deepEqual(await run(), {issues, diagnostics});
});

test('one project can resolve identical public names from two installations', async (t) => {
  const source =
    imports + "import {watch} from 'marks/one';" + element('watch()');
  const {open, write, file} = fixture(t, 'lazy', source);
  const second = write('nested/use.ts', source);
  write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        skipLibCheck: true,
        module: 'NodeNext',
        target: 'ES2022',
      },
      files: ['use.ts', 'nested/use.ts'],
    })
  );
  for (const [name, text] of Object.entries(files)) {
    write(
      'nested/' + pkg + name,
      name === 'leaf.js' ? implementation.replace(guard, '') : text
    );
  }
  async function check(
    registry: Awaited<ReturnType<typeof open>>['registry'],
    count: number
  ) {
    const session = createTemplateAnalysisSession(registry);
    const results = await session.analyzeFiles([file, second]);
    assert.deepEqual(
      results.map((r) => r.issues.map((i) => i.code)),
      [[], Array<string>(count).fill(missing)]
    );
    assert.deepEqual(
      results.flatMap((r) => r.diagnostics),
      []
    );
  }

  const {registry} = await open();
  await check(registry, 1);
  // A redirect to the first installation is insufficient even when both
  // implementations have the same text.
  write('nested/' + pkg + 'leaf.js', implementation);
  await registry.update([]);
  await check(registry, 1);
  await check((await open()).registry, 1);

  write('nested/' + pkg + 'package.json', manifest.replace('1.0.0', '1.1.0'));
  write('nested/' + pkg + 'leaf.js', implementation.replace(guard, ''));
  const independent = await open();
  await check(independent.registry, 1);
  write('nested/' + pkg + 'leaf.js', implementation);
  await independent.registry.update([]);
  await check(independent.registry, 0);
  await check((await open()).registry, 0);
});

test('unrelated helpers and an empty statement do not replace the registered class', async (t) => {
  const {open, write} = fixture(t, 'lazy', use + element('mark()'));
  write(
    pkg + 'leaf.js',
    implementation.replace(
      'var Observe = class Observe',
      'function helper() {} class Observe'
    )
  );
  assert.deepEqual(await (await open()).run(), {issues: [], diagnostics: []});
});

async function observed<T>(check: () => Promise<T>) {
  const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
  const result = await withAnalyzerWork(work, check);
  const {checkedFiles, resolutionChecks, modeChecks} = work.counts;
  assert.equal(checkedFiles, 1);
  return {result, resolutions: resolutionChecks, modes: modeChecks};
}

for (const eagerness of ['eager', 'lazy'] as const) {
  test(
    eagerness + ' reuses proven element calls only with the same source inputs',
    async (t) => {
      const source =
        use +
        element('mark()') +
        element('flag ? watch() : nothing') +
        element('42') +
        "import * as otherMarks from 'marks/one';" +
        element('otherMarks.watch()') +
        markup('<input .checked=${mark()}>') +
        "\nimport './other.js';";
      const {open, write, file} = fixture(t, eagerness, source);
      const other = write('other.ts', 'export const version=1;');
      const {registry, run} = await open();
      if (eagerness === 'lazy')
        await (registry as LazyRegistrySession).collectScope([file]);
      const diagnostics = [[mismatch, '42']];
      const issues = [
        [missing, 'otherMarks.watch()'],
        [missing, 'checked'],
      ];
      const first = await observed(run);
      assert.deepEqual(first.result, {issues, diagnostics});
      assert.equal(first.modes, 2);
      assert.ok(first.resolutions);
      const prior = registry.current();
      const warm = await observed(run);
      assert.deepEqual(warm, {result: first.result, resolutions: 0, modes: 0});
      assert.equal(registry.current()?.snapshotId, prior?.snapshotId);
      if (eagerness === 'lazy')
        assert.ok(registry.current()!.generation > prior!.generation);
      assert.deepEqual(await run({rules: {[mismatch]: 'off'}}), {
        issues,
        diagnostics: [],
      });
      assert.deepEqual(await run(), first.result);

      await registry.update([
        {fileName: other, text: 'export const version=2;'},
      ]);
      const next = await observed(run);
      assert.notEqual(registry.current()?.snapshotId, prior?.snapshotId);
      assert.equal(next.modes, 2);
      assert.deepEqual(next.result, first.result);
      assert.deepEqual(await observed(run), warm);

      write(pkg + 'leaf.js', implementation.replace(guard, ''));
      await registry.update([]);
      const unverified = await observed(run);
      assert.equal(unverified.modes, 2);
      assert.deepEqual(unverified.result, await (await open()).run());
      assert.equal(unverified.result.issues.length, 4);
      assert.deepEqual(unverified.result.diagnostics, diagnostics);
      assert.equal((await observed(run)).modes, 2);
      write(pkg + 'leaf.js', implementation);
      await registry.update([]);
      assert.deepEqual(await run(), first.result);
      assert.deepEqual(await observed(run), warm);
    }
  );

  test(
    eagerness +
      ' keeps ordinary and uncertain alternatives on the original checker path',
    async (t) => {
      const invalid = 'flag ? mark() : 42';
      const uncertain = 'flag ? watch() : uncertain';
      const {open, file} = fixture(
        t,
        eagerness,
        use +
          "import {watch as extra} from 'marks/one';" +
          element('extra()') +
          element('watch()') +
          element(invalid) +
          element(uncertain)
      );
      const {run, registry} = await open();
      if (eagerness === 'lazy')
        await (registry as LazyRegistrySession).collectScope([file]);
      const first = await observed(run);
      assert.equal(first.modes, 3);
      for (let i = 0; i < 2; i++) {
        const attempt = await observed(run);
        assert.equal(attempt.modes, 2);
        assert.deepEqual(attempt.result, first.result);
        assert.deepEqual(attempt.result, {
          diagnostics: [[mismatch, invalid]],
          issues: [[missing, uncertain]],
        });
      }
    }
  );
}

for (const [mode, reason] of [
  ['eager', 'failure'],
  ['lazy', 'failure'],
  ['lazy', 'cancellation'],
  ['eager', 'cancellation'],
  ['lazy', 'supersession'],
] as const) {
  test(
    mode + ' late ' + reason + ' discards element proofs before publication',
    async (t) => {
      const {open, file} = fixture(t, mode, use + element('watch()'));
      const {registry, session, run} = await open();
      const ctrl = new AbortController();
      const fail = vi
        .spyOn(ContextualWrites.prototype, 'check')
        .mockImplementationOnce(async () => {
          if (reason === 'failure') throw new Error('late failure');
          if (reason === 'supersession') {
            const prior = registry.current()!;
            const changed = await (registry as LazyRegistrySession).enrich([]);
            assert.equal(changed.snapshotId, prior.snapshotId);
            assert.ok(changed.generation > prior.generation);
          } else {
            ctrl.abort(new Error('late cancellation'));
          }
          return new Set();
        });
      try {
        await assert.rejects(
          session.analyzeFile(file, {signal: ctrl.signal}),
          reason === 'supersession'
            ? /superseded/
            : new RegExp('late ' + reason)
        );
        assert.equal(fail.mock.calls.length, 1);
        assert.equal(session.current(), undefined);
      } finally {
        fail.mockRestore();
      }
      const prior = registry.current();
      const retry = await observed(run);
      assert.equal(retry.modes, 1);
      assert.deepEqual(retry.result, {issues: [], diagnostics: []});
      assert.equal(registry.current()?.snapshotId, prior?.snapshotId);
      assert.deepEqual(await observed(run), {
        result: retry.result,
        modes: 0,
        resolutions: 0,
      });
    }
  );
}

test('unrelated enrichment preserves proof while publishing the new generation', async (t) => {
  const {open} = fixture(
    t,
    'lazy',
    use +
      element('watch()') +
      `
    class Other extends HTMLElement { text = ''; }
    customElements.define('x-other', Other);`
  );
  const {registry, run} = await open();
  const first = await observed(run);
  const prior = registry.current();
  const other = prior?.byTagName('x-other');
  assert.ok(prior && other);
  assert.equal((await observed(run)).modes, 0);
  const next = await (registry as LazyRegistrySession).enrich([
    other.declarationEvidence.id,
  ]);
  assert.equal(next.snapshotId, prior.snapshotId);
  assert.ok(next.generation > prior.generation);
  const after = await observed(run);
  assert.equal(after.modes, 0);
  assert.deepEqual(after.result, first.result);
});

for (const phase of ['parsing', 'publication'] as const) {
  test(
    'a failed ' + phase + ' publishes no proof for a repeated file',
    async (t) => {
      const {open, root, file} = fixture(t, 'lazy', use + element('mark()'));
      const {registry, session} = await open();
      const controller = new AbortController();
      const parse = sourceParsers.get(registry);
      assert.ok(parse);
      const publish = vi.spyOn(CurrentResults.prototype, 'publish');
      if (phase === 'parsing') {
        sourceParsers.set(registry, async (path, text) => {
          if (path === join(root, pkg, 'leaf.js'))
            controller.abort(new Error('interrupted parsing'));
          return parse(path, text);
        });
      } else {
        publish.mockImplementationOnce(() => {
          throw new Error('interrupted publication');
        });
      }
      try {
        await assert.rejects(
          session.analyzeFiles([file, file], {signal: controller.signal}),
          new RegExp('interrupted ' + phase)
        );
        assert.equal(session.current(), undefined);
        assert.equal(publish.mock.calls.length, phase === 'parsing' ? 0 : 1);
      } finally {
        publish.mockRestore();
        sourceParsers.set(registry, parse);
      }
      const run = () => session.analyzeFiles([file, file]);
      const retry = await observed(run);
      assert.equal(retry.modes, 1);
      assert.equal(retry.resolutions, 2);
      assert.equal(retry.result.length, 2);
      assert.equal(retry.result[0], retry.result[1]);
      assert.deepEqual(retry.result[0].issues, []);
      assert.deepEqual(retry.result[0].diagnostics, []);
      const warm = await observed(run);
      assert.equal(warm.modes, 0);
      assert.equal(warm.resolutions, 0);
    }
  );
}
