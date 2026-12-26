import {beforeEach, suite, test, vi} from 'vitest';
import assert from 'node:assert/strict';
import {mkdtemp, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {encode, type SourceMapSegment} from '@jridgewell/sourcemap-codec';
import {
  connectToServer,
  type ServerConnection,
} from '@ts7-lit-analyzer/analyzer-core/server';
import {API} from 'typescript/async';
import {Position, Range, Uri, type TextDocument} from 'vscode';
import {definitionLinks} from '../host/declaration-navigation.js';
import {NavigationFiles} from '../host/navigation-files.js';
import {view} from './server-project.js';

suite('Navigation delivery', () => {
  const markup = 'html`<x-a @reset></x-a>`;';
  const name = 'reset';
  const comment = '@fires reset - description';
  const original =
    '/** ' + comment + ' */\r\nexport class A extends HTMLElement {}';
  const declaration = [
    original,
    "declare global { interface HTMLElementTagNameMap { 'x-a': A } }",
    '//# sourceMappingURL=a.map',
  ].join('\n');

  const selection = original.indexOf(name);
  const mapping = JSON.stringify({
    version: 3,
    sources: ['a.ts'],
    mappings: encode([[[selection, 0, 0, selection]], [[0]]]),
  });

  let dir: string;
  let consumer: string;
  let connection: ServerConnection;

  beforeEach(async ({onTestFinished}) => {
    dir = await realpath(
      await mkdtemp(join(tmpdir(), 'declaration-navigation-'))
    );

    onTestFinished(() => rm(dir, {recursive: true, force: true}));
    await writeFile(join(dir, 'package.json'), '{}');
    consumer = join(dir, 'consumer.ts');
    const config = join(dir, 'tsconfig.json');
    await writeFile(consumer, markup);
    await writeFile(
      config,
      JSON.stringify({
        compilerOptions: {
          plugins: [{name: 'ts7-lit-analyzer', htmlTemplateTags: ['html']}],
          types: [],
        },
        files: ['consumer.ts', 'a.d.ts'],
      })
    );

    // Substitute the pipe while retaining the real project and its navigation cache.
    const api = new API<true>({cwd: dir, runExternalCode: false});
    vi.spyOn(api, 'getCurrentLanguageServerSnapshot').mockImplementation(() =>
      api.createSnapshot({
        openProjects: [config],
        openFiles: [consumer],
        ensurePrograms: true,
      })
    );

    const pipe = vi.spyOn(API, 'fromLSPConnection').mockResolvedValueOnce(api);
    connection = await connectToServer('test-pipe');
    pipe.mockRestore();
    onTestFinished(() => connection.dispose());
  });

  async function openProject() {
    const file = join(dir, 'a.d.ts');
    const source = join(dir, 'a.ts');
    const map = join(dir, 'a.map');
    await writeFile(source, original);
    await writeFile(map, mapping);
    await writeFile(file, declaration);

    const association = await connection.defaultProject(consumer);
    assert.ok(association);
    const project = await connection.openProject(association, [consumer]);
    return {project, file, source, map};
  }

  test('the adapter delivers a verified event from the current template project', async () => {
    const {project, source, file, map} = await openProject();
    const offset = markup.indexOf(name);
    const document = {
      fileName: consumer,
      positionAt: (at: number) => new Position(0, at),
    };

    const signal = new AbortController().signal;
    const request = async () =>
      (await definitionLinks(project, document, offset, signal))?.();

    const links = await request();
    assert.equal(links?.length, 1);
    const [link] = links;
    assert.ok(link);
    assert.equal(link.targetUri.fsPath, source);
    assert.deepEqual(
      link.originSelectionRange,
      new Range(0, offset, 0, offset + name.length)
    );

    assert.deepEqual(link.targetSelectionRange, new Range(0, 11, 0, 16));
    await rm(map);
    assert.equal((await request())?.[0]?.targetUri.fsPath, file);
  });

  async function fixture() {
    const {project, file, source, map} = await openProject();
    const texts = new Map([[file, declaration]]);
    project.sourceText = async (path) => texts.get(path);
    const range = {start: 4, end: 4 + comment.length};
    const identifierRange = {start: selection, end: selection + name.length};
    const target = {
      kind: 'jsdoc' as const,
      tagName: 'fires',
      name,
      commentRange: {start: 0, end: original.indexOf('*/') + 2},
      fileName: file,
      range,
      identifierRange,
    };
    const origin = new Range(7, 3, 7, 8);
    const documents: TextDocument[] = [];
    const controller = new AbortController();
    let verified = 0;
    project.verifyLocations = async (_file, text, locations) => {
      verified++;
      return locations.map(({originalOffset}) =>
        text.startsWith(name, originalOffset)
          ? {range, identifierRange}
          : undefined
      );
    };

    const document = {
      fileName: consumer,
      positionAt: (offset: number) => new Position(7, offset),
    };

    const prepare = (
      additionalTargets: (typeof target)[] = [],
      files = new NavigationFiles(() => documents)
    ) => {
      project.templates.definition = async () => ({
        target,
        originRange: {start: 3, end: 8},
        additionalTargets,
      });

      return definitionLinks(project, document, 4, controller.signal, files);
    };

    const destination = async () =>
      (await prepare())?.()?.[0]?.targetUri.fsPath;
    return {
      project,
      file,
      source,
      map,
      document,
      documents,
      controller,
      texts,
      mapping,
      declaration,
      original,
      target,
      origin,
      prepare,
      destination,
      verified: () => verified,
    };
  }

  test('only an absent name segment can use both exact comment boundaries', async () => {
    const f = await fixture();
    const start = f.target.identifierRange.start;
    const end = f.original.indexOf('*/') + 2;
    const opening: SourceMapSegment = [0, 0, 0, 0];
    const closing: SourceMapSegment = [end, 0, 0, end];
    const seen: number[] = [];
    f.project.verifyLocations = async (_file, _text, locations) =>
      locations.map(({originalOffset, documentation}) => {
        seen.push(originalOffset);
        if (!documentation) return;
        assert.deepEqual(documentation, {
          generated: {start: 0, end},
          originalEnd: end,
        });
        return f.target;
      });

    async function check(segments: SourceMapSegment[], valid = false) {
      await writeFile(
        f.map,
        JSON.stringify({
          version: 3,
          sources: ['a.ts', 'other.ts'],
          names: ['wrong'],
          mappings: encode([segments]),
        })
      );
      assert.equal(await f.destination(), valid ? f.source : f.file);
    }

    await check([opening, closing], true);
    await check([opening]);
    await check([closing]);
    await check([opening, [end]]);
    await check([opening, [end, 0, 0, end + 1]]);
    await check([opening, [end, 1, 0, end]]);
    await check([opening, [start], closing]);
    await check([opening, [start, 0, 0, start, 0], closing]);
    await check([opening, [start, 0, 0, end], closing]);
    await check([opening, [start, 0, 0, start + 1], closing]);
    assert.deepEqual(seen, [0, start + 1]);
  });

  test('preserves ordered partial links, deduplicates final selections and shares syntax work', async () => {
    const f = await fixture();
    const direct = join(dir, 'dispatch.ts');
    const other = join(dir, 'b.d.ts');
    const duplicate = join(dir, 'c.d.ts');
    f.texts.set(direct, f.original);
    f.texts.set(other, f.declaration.replace('a.map', 'absent.map'));
    f.texts.set(duplicate, f.declaration);
    for (const file of [other, duplicate, direct]) {
      await writeFile(file, f.texts.get(file)!);
    }

    const files = new NavigationFiles();
    let reads = 0;
    const read = files.read.bind(files);
    files.read = (input, map) => {
      reads++;
      return read(input, map);
    };
    const finish = await f.prepare(
      [other, duplicate, direct].map((fileName) => ({...f.target, fileName})),
      files
    );
    const links = finish?.();
    assert.deepEqual(
      links?.map((link) => link.targetUri.fsPath),
      [f.source, other, direct]
    );
    assert.equal(f.verified(), 1);
    assert.equal(reads, 2);
    for (const link of links!) {
      assert.deepEqual(link.originSelectionRange, f.origin);
      assert.deepEqual(
        link.targetRange,
        new Range(0, 4, 0, f.target.range.end)
      );
      assert.deepEqual(link.targetSelectionRange, new Range(0, 11, 0, 16));
    }
  });

  test('warm links validate current files and recover from misses and redirected symlinks', async () => {
    const f = await fixture();
    assert.equal(await f.destination(), f.source);
    assert.equal(await f.destination(), f.source);
    assert.equal(f.verified(), 1);
    await rm(f.map);
    assert.equal(await f.destination(), f.file);
    await writeFile(f.map, 'broken');
    assert.equal(await f.destination(), f.file);
    await writeFile(f.map, f.mapping);
    assert.equal(await f.destination(), f.source);
    await rm(f.source);
    assert.equal(await f.destination(), f.file);
    await writeFile(f.source, '\n' + f.original);
    assert.equal(await f.destination(), f.file);
    await writeFile(f.source, f.original);
    assert.equal(await f.destination(), f.source);
    const redirected = join(dir, 'other.ts');
    await writeFile(redirected, f.original);
    await writeFile(f.map, f.mapping.replace('a.ts', 'other.ts'));
    assert.equal(await f.destination(), redirected);
    await rm(redirected);
    await symlink(f.source, redirected);
    assert.equal(await f.destination(), f.source);
    await rm(redirected);
    await writeFile(redirected, '\n' + f.original);
    assert.equal(await f.destination(), f.file);
  });

  test('a removed package root revokes pending and warm links until restored', async () => {
    const f = await fixture();
    assert.equal(await f.destination(), f.source);
    const finish = await f.prepare();
    const manifest = join(dir, 'package.json');
    await rm(manifest);
    assert.equal(finish?.()?.[0]?.targetUri.fsPath, f.file);
    assert.equal(await f.destination(), f.file);
    await writeFile(manifest, '{}');
    assert.equal(await f.destination(), f.source);
  });

  test('prefers live text even after close and reopen at the same version, excluding history', async () => {
    const f = await fixture();
    function buffer(text: string, scheme = 'file', file = f.source) {
      return {
        uri: Uri.file(file).with({scheme}),
        version: 1,
        lineCount: 1,
        lineAt: () => ({range: new Range(0, 0, 0, text.length)}),
        offsetAt: () => text.length,
        getText: () => text,
      } as unknown as TextDocument;
    }
    const pending = await f.prepare();
    f.documents.push(buffer('changed'));
    assert.equal(pending?.()?.[0]?.targetUri.fsPath, f.file);
    f.documents.pop();
    f.documents.push(buffer('moved', 'git'));
    assert.equal(await f.destination(), f.source);
    f.documents.push(buffer('\n' + f.original));
    assert.equal(await f.destination(), f.file);
    f.documents[1] = buffer(f.original);
    assert.equal(await f.destination(), f.source);
    f.documents[1] = buffer('\n' + f.original);
    assert.equal(await f.destination(), f.file);
    f.documents[1] = buffer('{}', 'file', f.map);
    assert.equal(await f.destination(), f.file);
    f.documents.pop();
    assert.equal(await f.destination(), f.source);

    await writeFile(f.file, 'outdated');
    f.documents.push(buffer(f.declaration, 'file', f.file));
    assert.equal(await f.destination(), f.source);
    f.documents[1] = buffer('changed', 'file', f.file);
    assert.equal(await f.destination(), undefined);
  });

  test('large closed declarations allow a UTF-8 BOM and reuse only a verified stamp', async () => {
    const f = await fixture();
    const large = f.original + '\n//' + 'x'.repeat(3 * 1024 * 1024);
    f.texts.set(f.file, large);
    await writeFile(f.file, '\uFEFF' + large);
    const compare = vi.spyOn(NavigationFiles.prototype, 'matches');
    assert.equal(await f.destination(), f.file);
    assert.equal(await f.destination(), f.file);
    assert.equal(compare.mock.calls.length, 1);
    await writeFile(f.file, large);
    assert.equal(await f.destination(), f.file);
    assert.equal(compare.mock.calls.length, 2);
    await writeFile(f.file, large.slice(0, -1) + 'y');
    assert.equal(await f.destination(), undefined);
    assert.equal(compare.mock.calls.length, 3);
  });

  for (const mapped of [false, true]) {
    test(`a closed declaration changes during the point query (mapped: ${mapped})`, async () => {
      const f = await fixture();
      const text = mapped ? f.declaration : f.original;
      f.texts.set(f.file, text);
      await writeFile(f.file, text);
      const initial = f.project.current();
      const files = new NavigationFiles();
      const supplemental = vi.spyOn(files, 'read');
      f.project.templates.definition = async () => {
        await writeFile(f.file, text.replace('reset', 'other'));
        return {target: f.target, originRange: {start: 3, end: 8}};
      };

      const finish = await definitionLinks(
        f.project,
        f.document,
        4,
        f.controller.signal,
        files
      );

      assert.equal(f.project.current(), initial);
      assert.equal(finish?.(), undefined);
      assert.equal(supplemental.mock.calls.length, 0);
      assert.equal(f.verified(), 0);
      assert.equal(await f.destination(), undefined);
      await writeFile(f.file, text);
      assert.equal(await f.destination(), mapped ? f.source : f.file);
      assert.equal(f.verified(), Number(mapped));
      await writeFile(f.file, 'changed');
      assert.equal(await f.destination(), undefined);
    });
  }

  test('a declaration without a map changes while another target is being verified', async () => {
    const f = await fixture();
    const other = join(dir, 'b.d.ts');
    f.texts.set(f.file, f.original);
    f.texts.set(other, f.declaration);
    await writeFile(f.file, f.original);
    await writeFile(other, f.declaration);
    const additional = [{...f.target, fileName: other}];
    const verify = f.project.verifyLocations;
    f.project.verifyLocations = async (...args) => {
      await writeFile(f.file, 'changed');
      return verify(...args);
    };

    const finish = await f.prepare(additional);
    assert.equal(f.verified(), 1);
    assert.equal(finish?.(), undefined);

    f.project.verifyLocations = verify;
    await writeFile(f.file, f.original);
    const fresh = await f.prepare(additional);
    assert.deepEqual(
      fresh?.()?.map((link) => link.targetUri.fsPath),
      [f.file, f.source]
    );
    assert.equal(f.verified(), 2);
  });

  test('late source and map replacements retain only current evidence', async () => {
    const f = await fixture();
    const finish = await f.prepare();
    await writeFile(f.source, '\n' + f.original);
    assert.equal(finish?.()?.[0]?.targetUri.fsPath, f.file);
    await writeFile(f.source, f.original);
    const second = await f.prepare();
    await rm(f.map);
    assert.equal(second?.()?.[0]?.targetUri.fsPath, f.file);
    await writeFile(f.map, f.mapping);
    const third = await f.prepare();
    await writeFile(f.file, 'changed');
    assert.equal(third?.(), undefined);
  });

  test('cancellation while reading and replacement while verifying cannot publish stale links', async () => {
    const f = await fixture();
    const files = new NavigationFiles();
    const read = files.read.bind(files);
    files.read = async (input, map) => {
      const result = await read(input, map);
      f.controller.abort();
      return result;
    };
    await assert.rejects(f.prepare([], files), {name: 'AbortError'});
    assert.equal(f.verified(), 0);
    const fresh = await fixture();
    const original = fresh.project.verifyLocations;
    const replacement = view(2);
    fresh.project.verifyLocations = async (...args) => {
      const spans = await original(...args);
      fresh.project.current = () => replacement;
      return spans;
    };
    assert.equal(await fresh.destination(), undefined);
    fresh.project.verifyLocations = original;
    assert.equal(await fresh.destination(), fresh.source);
    assert.equal(fresh.verified(), 2);
    const late = await fresh.prepare();
    fresh.project.current = () => undefined;
    assert.equal(late?.(), undefined);
    assert.equal(await (await fixture()).destination(), f.source);
  });
});
