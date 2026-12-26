import assert from 'node:assert/strict';
import {readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {API} from 'typescript/async';
import {encode} from '@jridgewell/sourcemap-codec';
import {test, vi, type TestContext} from 'vitest';
import {
  connectToServer,
  type NavigationHost,
  type NavigationInput,
} from '@ts7-lit-analyzer/analyzer-core/server';
import {createTestProject} from '../../../tests/project-builder.js';
import {base, fixture} from '../../../tests/helpers/declaration-metadata.js';

/** Each host sees the latest memory buffers. Only a fresh request can authorize a file. */
class Inputs {
  readonly cacheDomain = Symbol();
  readonly files = new Map<string, {stamp: string; text: string}>();
  readonly denied = new Set<string>();
  readonly reads: string[] = [];
  readonly requests: string[] = [];
  readonly comparisons: string[] = [];
  private version = 0;

  set(path: string, text: string) {
    this.files.set(path, {text, stamp: String(++this.version)});
  }

  host(): NavigationHost {
    const declarations = new Set<NavigationInput>();
    const allowed = new Set<NavigationInput>();
    const inspect = (path: string) => {
      this.requests.push(path);
      const file = this.files.get(path);
      if (!file || this.denied.has(path)) {
        throw new Error('Unavailable input');
      }

      return {path, file: path, stamp: file.stamp};
    };

    return {
      cacheDomain: this.cacheDomain,
      declaration: (path) => {
        const input = inspect(path);
        declarations.add(input);
        return input;
      },
      matches: (input, text) => {
        this.comparisons.push(input.path);
        return this.files.get(input.path)?.text === text;
      },
      input: (path, declaration) => {
        assert.ok(declarations.has(declaration));
        const input = inspect(path);
        allowed.add(input);
        return input;
      },
      read: async (input) => {
        assert.ok(allowed.has(input));
        this.reads.push(input.path);
        return this.files.get(input.path)!.text;
      },
      refreshBuffers() {},
      current: (input, declaration) =>
        (declaration
          ? declarations.has(declaration) && allowed.has(input)
          : declarations.has(input)) &&
        !this.denied.has(input.path) &&
        this.files.get(input.path)?.stamp === input.stamp,
    };
  }
}

async function server(
  t: TestContext,
  root: string,
  projects: string[],
  files: string[]
) {
  const api = new API<true>({cwd: root, runExternalCode: false});
  const snapshots = vi
    .spyOn(api, 'getCurrentLanguageServerSnapshot')
    .mockImplementation(() =>
      api.createSnapshot({
        openProjects: projects,
        openFiles: files,
        ensurePrograms: true,
      })
    );

  vi.spyOn(API, 'fromLSPConnection').mockResolvedValue(api);
  const connection = await connectToServer('test-pipe');
  t.onTestFinished(() => connection.dispose());

  async function open(file: string) {
    const association = await connection.defaultProject(file);
    assert.ok(association);
    return connection.openProject(association, [file]);
  }

  return {api, snapshots, connection, open};
}

test('the current project alone establishes an inherited alias and its UTF-16 destination', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const original = base
    .replace('  @property(', '  /*😀*/ @property(')
    .replaceAll('\n', '\r\n');
  const app = await fixture(root, {declarationMap: true, baseSource: original});
  const consumer = join(app, 'view.ts');
  const config = join(app, 'tsconfig.json');
  const text = await readFile(consumer, 'utf8');
  const other = write('other/view.ts', text);
  write('other/package.json', '{"type":"module"}');
  const second = write('other/tsconfig.json', await readFile(config, 'utf8'));
  const {api, open, snapshots, connection} = await server(
    t,
    root,
    [config, second],
    [consumer, other]
  );
  const project = await open(consumer);
  const inputs = new Inputs();
  const declaration = join(root, 'library/dist/base.d.ts');
  const map = declaration + '.map';
  const source = join(root, 'library/src/base.ts');

  for (const path of [declaration, map, source]) {
    inputs.set(path, await readFile(path, 'utf8'));
  }

  const signal = new AbortController().signal;
  const resolve = async (position: number, owner = project, file = consumer) =>
    (await owner.resolveDefinition(file, position, inputs.host(), signal))?.();
  const property = text.indexOf('.variant') + 1;
  const alias = text.indexOf('appearance');
  const parses = vi.spyOn(api, 'createSourceFile');
  const before = snapshots.mock.calls.length;
  const line = original.split('\r\n')[3]!;
  const point = (character: number) => ({line: 3, character});
  const identifier = line.indexOf('variant');

  for (const [offset, name] of [
    [property, 'variant'],
    [alias, 'appearance'],
  ] as const) {
    const result = await resolve(offset);
    assert.deepEqual(result, {
      originRange: {start: offset, end: offset + name.length},
      targets: [
        {
          fileName: source,
          range: {
            start: point(line.indexOf('@property')),
            end: point(line.length),
          },
          identifierRange: {
            start: point(identifier),
            end: point(identifier + 7),
          },
        },
      ],
    });
    assert.equal(
      (await project.templates.definition(consumer, offset))?.target.fileName,
      declaration
    );
  }

  assert.equal(snapshots.mock.calls.length, before);
  assert.equal(await project.sourceText(source), undefined);
  assert.deepEqual(inputs.reads, [map, source]);
  assert.equal(parses.mock.calls.filter(([file]) => file === source).length, 1);

  inputs.set(source, original.replace('appearance', 'other-name'));
  assert.equal((await resolve(alias))?.targets[0]?.fileName, source);
  inputs.set(
    source,
    original.replace('variant:', 'changed:') + '\nclass Decoy { variant = 1; }'
  );
  assert.equal((await resolve(property))?.targets[0]?.fileName, declaration);
  inputs.set(source, original);
  assert.equal((await resolve(alias))?.targets[0]?.fileName, source);

  await rm(join(root, 'library/dist/base.js'));
  const another = await open(other);
  assert.equal(
    await another.sourceText(declaration),
    inputs.files.get(declaration)!.text
  );
  const requests = inputs.requests.length;
  assert.equal(await resolve(alias, another, other), undefined);
  await connection.refreshProject(project, [consumer]);
  assert.equal(await resolve(alias), undefined);
  assert.equal(inputs.requests.length, requests);
  assert.equal((await resolve(property))?.targets[0]?.fileName, source);
});

async function documented(t: TestContext) {
  const {root, write} = createTestProject(t.onTestFinished);
  const config = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        plugins: [{name: 'ts7-lit-analyzer', htmlTemplateTags: ['html']}],
        types: [],
      },
      files: ['app.ts', 'card.d.ts'],
    })
  );
  const consumer = "import './card.js'; html`<x-card @done></x-card>`;";
  const app = write('app.ts', consumer);
  const block = '/**\n * @event done - First\n * @fires done - Second\n */';
  const emitted = [
    block,
    'export declare class Card extends HTMLElement {}',
    "declare global { interface HTMLElementTagNameMap {'x-card': Card} }",
    '//# sourceMappingURL=card.map',
  ].join('\n');
  const declaration = write('card.d.ts', emitted);
  const original = block + '\nexport class Card extends HTMLElement {}';
  const source = join(root, 'card.ts');
  const map = join(root, 'card.map');
  const inputs = new Inputs();
  const mapping = (mappings: string) =>
    JSON.stringify({
      version: 3,
      sources: ['card.ts'],
      mappings,
    });
  const valid = mapping(encode([[[0, 0, 0, 0]], [], [], [[3, 0, 3, 3]]]));
  inputs.set(declaration, emitted);
  inputs.set(map, valid);
  inputs.set(source, original);

  const {open, api} = await server(t, root, [config], [app]);
  const project = await open(app);
  const offset = consumer.indexOf('done');
  const prepare = (signal = new AbortController().signal) =>
    project.resolveDefinition(app, offset, inputs.host(), signal);
  const links = async () =>
    (await prepare())?.()?.targets.map(({fileName}) => fileName);
  return {
    project,
    open,
    inputs,
    api,
    prepare,
    links,
    app,
    offset,
    declaration,
    original,
    source,
    map,
    mapping,
    valid,
    emitted,
  };
}

test('detached and rebound navigation retain the original project, cache and lifetime', async (t) => {
  const {project, open, app, offset, inputs, source, map} = await documented(t);
  const other = await open(app);
  const signal = new AbortController().signal;
  const {resolveDefinition} = project;
  const first = await resolveDefinition(app, offset, inputs.host(), signal);
  assert.equal(first?.()?.targets[0]?.fileName, source);

  const rebound = await resolveDefinition.call(
    other,
    app,
    offset,
    inputs.host(),
    signal
  );
  assert.ok(rebound);
  assert.deepEqual(inputs.reads, [map, source]);

  const independent = await other.resolveDefinition(
    app,
    offset,
    inputs.host(),
    signal
  );
  assert.ok(independent);
  assert.deepEqual(inputs.reads, [map, source, map, source]);

  await project.dispose();
  assert.equal(rebound(), undefined);
  assert.equal(
    await resolveDefinition(app, offset, inputs.host(), signal),
    undefined
  );
  assert.equal(independent()?.targets[0]?.fileName, source);
});

test('direct and block JSDoc links resolve independently and share authorized input and syntax work', async (t) => {
  const {
    project,
    inputs,
    prepare,
    links,
    declaration,
    source,
    map,
    mapping,
    valid,
  } = await documented(t);
  const verify = vi.spyOn(project, 'verifyLocations');
  const first = (await prepare())?.();
  assert.deepEqual(
    first?.targets.map((target) => [
      target.fileName,
      target.identifierRange.start,
    ]),
    [
      [source, {line: 1, character: 10}],
      [source, {line: 2, character: 10}],
    ]
  );
  assert.equal(verify.mock.calls.length, 1);
  assert.equal(verify.mock.calls[0]![2].length, 2);
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(inputs.reads, [map, source]);
  assert.equal(verify.mock.calls.length, 1);

  inputs.set(
    map,
    mapping(encode([[[0, 0, 0, 0]], [[10, 0, 1, 10]], [[10]], [[3, 0, 3, 3]]]))
  );
  assert.deepEqual(await links(), [source, declaration]);
  inputs.set(map, mapping(encode([[], [[10, 0, 1, 10]]])));
  assert.deepEqual(await links(), [source, declaration]);
  inputs.set(map, valid);
  const denied = await prepare();
  inputs.denied.add(source);
  assert.deepEqual(
    denied?.()?.targets.map(({fileName}) => fileName),
    [declaration, declaration]
  );
  assert.deepEqual(await links(), [declaration, declaration]);
  inputs.denied.clear();
  assert.deepEqual(await links(), [source, source]);
  const warm = await prepare();
  inputs.set(source, 'moved');
  assert.deepEqual(
    warm?.()?.targets.map(({fileName}) => fileName),
    [declaration, declaration]
  );
});

test('equal stamps in independent hosts never confer declaration or map evidence', async (t) => {
  const {
    project,
    app,
    offset,
    inputs,
    declaration,
    emitted,
    source,
    map,
    valid,
    links,
  } = await documented(t);
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(inputs.reads, [map, source]);

  const signal = new AbortController().signal;
  const query = async (host: NavigationHost) =>
    (
      await project.resolveDefinition(app, offset, host, signal)
    )?.()?.targets.map(({fileName}) => fileName);
  const other = new Inputs();
  other.set(declaration, emitted);
  other.set(map, valid);
  other.set(source, 'class Other {}');
  assert.deepEqual(await query(other.host()), [declaration, declaration]);
  assert.deepEqual(other.reads, [map, source]);
  assert.deepEqual(inputs.comparisons, [declaration]);

  const changed = new Inputs();
  changed.set(declaration, 'changed');
  assert.equal(await query(changed.host()), undefined);
  assert.deepEqual(changed.requests, [declaration]);

  const {cacheDomain, ...uncached} = inputs.host();
  assert.equal(cacheDomain, inputs.cacheDomain);
  assert.deepEqual(await query(uncached), [source, source]);
  assert.deepEqual(await query(uncached), [source, source]);
  assert.equal(inputs.comparisons.length, 3);
  assert.equal(inputs.reads.length, 6);
});

test('a late delivery from another cache domain preserves the newer verified entries', async (t) => {
  const {
    project,
    app,
    offset,
    inputs,
    declaration,
    emitted,
    source,
    original,
    map,
    valid,
    links,
  } = await documented(t);
  const older = new Inputs();
  older.set(declaration, emitted);
  older.set(map, valid);
  older.set(source, original);
  const deliver = await project.resolveDefinition(
    app,
    offset,
    older.host(),
    new AbortController().signal
  );
  assert.ok(deliver);
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(
    deliver()?.targets.map(({fileName}) => fileName),
    [source, source]
  );
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(older.reads, [map, source]);
  assert.deepEqual(inputs.reads, [map, source]);
  assert.deepEqual(inputs.comparisons, [declaration]);
});

test('cancellation during the canonical comparison prevents supplemental reads and stamp reuse', async (t) => {
  const {project, app, offset, inputs, declaration, links, source} =
    await documented(t);
  const host = inputs.host();
  const compare = host.matches;
  const controller = new AbortController();
  host.matches = async (...args) => {
    const matches = await compare(...args);
    controller.abort();
    return matches;
  };

  await assert.rejects(
    project.resolveDefinition(app, offset, host, controller.signal),
    {name: 'AbortError'}
  );
  assert.deepEqual(inputs.requests, [declaration]);
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(inputs.comparisons, [declaration, declaration]);
});

test('a replaced map can finish before the old verification and retain warm reuse', async (t) => {
  const {project, inputs, prepare, links, declaration, source, map, valid} =
    await documented(t);
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const verify = project.verifyLocations.bind(project);
  const checks = vi
    .spyOn(project, 'verifyLocations')
    .mockImplementationOnce(async (...args) => {
      const result = await verify(...args);
      entered.resolve();
      await gate.promise;
      return result;
    });

  const previous = prepare();
  await entered.promise;
  inputs.set(map, valid + '\n');
  try {
    assert.deepEqual(await links(), [source, source]);
  } finally {
    gate.resolve();
  }

  assert.deepEqual(
    (await previous)?.()?.targets.map(({fileName}) => fileName),
    [declaration, declaration]
  );
  assert.deepEqual(await links(), [source, source]);
  assert.deepEqual(inputs.reads, [map, source, map, source]);
  assert.equal(checks.mock.calls.length, 2);
});

test('lost views or cancellation reject the whole result and still release the syntax lease', async (t) => {
  const {api, project, prepare, links, source} = await documented(t);
  const controller = new AbortController();
  const create = api.createSourceFile.bind(api);
  let releases = 0;
  vi.spyOn(api, 'createSourceFile').mockImplementationOnce(
    async (file, text) => {
      const lease = await create(file, text);
      const dispose = lease.dispose.bind(lease);
      lease.dispose = async () => {
        releases++;
        await dispose();
      };
      controller.abort();
      return lease;
    }
  );

  await assert.rejects(prepare(controller.signal), {name: 'AbortError'});
  assert.equal(releases, 1);
  const finish = await prepare();
  const current = vi.spyOn(project, 'current').mockReturnValue(undefined);
  assert.equal(finish?.(), undefined);
  current.mockRestore();
  assert.deepEqual(await links(), [source, source]);
});

test('all canonical files, including unmapped and over-budget targets, gate the entire cache commit', async (t) => {
  const {
    project,
    inputs,
    prepare,
    links,
    app,
    offset,
    declaration,
    emitted,
    source,
    map,
  } = await documented(t);
  const definition = await project.templates.definition(app, offset);
  assert.ok(definition);
  const last = declaration + '.last.d.ts';
  const direct = declaration + '.ts';
  const unmapped = declaration + '.plain.d.ts';
  const plain = emitted.split('//#')[0]!;
  inputs.set(last, emitted);
  inputs.set(direct, plain);
  inputs.set(unmapped, plain);
  const target = definition.target;
  const additionalTargets = [
    {...target, fileName: unmapped},
    {...target, fileName: direct},
    ...Array.from({length: 61}, () => target),
    {...target, fileName: last},
  ];
  vi.spyOn(project.templates, 'definition').mockResolvedValue({
    ...definition,
    additionalTargets,
  });
  vi.spyOn(project, 'sourceText').mockImplementation(
    async (file) => inputs.files.get(file)?.text
  );
  const verify = vi.spyOn(project, 'verifyLocations');
  for (const file of [unmapped, direct, last]) {
    const finish = await prepare();
    const text = inputs.files.get(file)!.text;
    inputs.set(file, text);
    assert.equal(finish?.(), undefined);
  }

  assert.deepEqual(await links(), [source, unmapped, direct, last]);
  assert.equal(verify.mock.calls.length, 4);
  assert.equal(verify.mock.calls[0]![2].length, 62);
  assert.deepEqual(
    inputs.reads,
    Array.from({length: 4}, () => [map, source]).flat()
  );
  assert.deepEqual(await links(), [source, unmapped, direct, last]);
  assert.equal(verify.mock.calls.length, 4);
});

test('an ambiguous point query cannot replay a binding on another generation or snapshot', async (t) => {
  const {project, inputs, app, offset, prepare} = await documented(t);
  const old = await project.templates.definition(app, offset);
  assert.ok(old);
  const view = project.current()!;
  const current = vi.spyOn(project, 'current').mockReturnValue(view);
  const query = vi
    .spyOn(project.templates, 'definition')
    .mockImplementationOnce(async () => {
      current.mockReturnValue({...view, generation: view.generation + 1});
      return old;
    })
    .mockResolvedValueOnce(undefined);
  assert.equal(await prepare(), undefined);
  assert.equal(query.mock.calls.length, 2);

  query.mockImplementationOnce(async () => {
    current.mockReturnValue({...view, snapshotId: 'replacement'});
    return old;
  });
  assert.equal(await prepare(), undefined);
  assert.equal(query.mock.calls.length, 3);
  assert.deepEqual(inputs.requests, []);
});

test('two targets cannot reuse a read with a different stamp for the same physical file', async (t) => {
  const {project, inputs, app, offset, source, declaration} =
    await documented(t);
  const host = inputs.host();
  const read = host.read;
  host.read = async (input, map) => {
    const text = await read(input, map);
    if (input.path === source) {
      inputs.set(source, 'changed');
    }

    return text;
  };

  const finish = await project.resolveDefinition(
    app,
    offset,
    host,
    new AbortController().signal
  );
  assert.deepEqual(
    finish?.()?.targets.map(({fileName}) => fileName),
    [declaration, declaration]
  );
});

test('stylesheet targets keep their direct ranges without requesting a map', async (t) => {
  const {project, inputs, declaration, links, app, offset} =
    await documented(t);
  const definition = await project.templates.definition(app, offset);
  assert.ok(definition?.target.identifierRange);
  const {range, identifierRange} = definition.target;
  vi.spyOn(project.templates, 'definition').mockResolvedValue({
    originRange: definition.originRange,
    target: {kind: 'stylesheet', fileName: declaration, range, identifierRange},
  });

  assert.deepEqual(await links(), [declaration]);
  assert.deepEqual(inputs.requests, [declaration]);
  assert.deepEqual(inputs.reads, []);
});
