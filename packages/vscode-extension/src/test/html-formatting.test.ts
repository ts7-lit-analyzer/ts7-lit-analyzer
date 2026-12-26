import assert from 'node:assert/strict';
import type {LspMiddlewareTransformer, TextEdit} from 'typescript/vscode';
import {test} from 'vitest';
import {Disposable, Uri, workspace} from 'vscode';
import type {EditorAnalysisCoordinator} from '../host/coordinator.js';
import {registerHtmlFormatting} from '../host/html-formatting.js';

test('unavailable formatting middleware leaves no registrations behind', () => {
  const owner = {formatting: () => undefined};
  assert.equal(registerHtmlFormatting({}, owner), undefined);
  let disposed = false;
  const registration = registerHtmlFormatting(
    {
      registerLspMiddleware(method) {
        if (method === 'textDocument/rangeFormatting') {
          throw new Error('Unsupported method');
        }

        return new Disposable(() => {
          disposed = true;
        });
      },
    },
    owner
  );
  assert.equal(registration, undefined);
  assert.equal(disposed, true);
});

test('both transformers preserve native responses on failure, expiry or disposal', async ({
  onTestFinished,
}) => {
  const uri = Uri.joinPath(workspace.workspaceFolders![0]!.uri, 'index.ts');
  const document = await workspace.openTextDocument(uri);
  const methods = new Map<string, unknown>();
  let current = true;
  let fail = false;
  let calls = 0;
  let gate: Promise<void> | undefined;
  const owner: Pick<EditorAnalysisCoordinator, 'formatting'> = {
    formatting(file, version) {
      assert.equal(file.toString(), document.uri.toString());
      assert.equal(version, document.version);
      return {
        current: () => current,
        async format() {
          calls++;
          if (fail) throw new Error('Formatting failed');
          await gate;
          return [{range: {start: 0, end: 0}, newText: '  '}];
        },
      };
    },
  };
  const registration = registerHtmlFormatting(
    {
      registerLspMiddleware(method, callback) {
        methods.set(method, callback);
        return new Disposable(() => methods.delete(method));
      },
    },
    owner
  );
  assert.ok(registration);
  onTestFinished(() => registration.dispose());
  const whole = methods.get(
    'textDocument/formatting'
  ) as LspMiddlewareTransformer<'textDocument/formatting'>;
  const selected = methods.get(
    'textDocument/rangeFormatting'
  ) as LspMiddlewareTransformer<'textDocument/rangeFormatting'>;
  const point = {line: 0, character: 2};
  const range = {start: {line: 0, character: 0}, end: point};
  const params = {
    textDocument: {uri: document.uri.toString()},
    options: {insertSpaces: true, tabSize: 2},
    range,
  };
  const original: TextEdit[] = [
    {range: {start: point, end: point}, newText: ' '},
  ];
  Object.freeze(original);
  const invalid = {line: 0, character: 10000};
  const bad = [{range: {start: point, end: invalid}, newText: ''}];
  assert.equal(
    await selected(original, {
      params: {...params, range: {start: point, end: invalid}},
    }),
    original
  );
  assert.equal(await whole(bad, {params}), bad);
  assert.equal(await whole(null, {params}), null);
  assert.equal(calls, 0);
  for (const transform of [whole, selected]) {
    fail = true;
    assert.equal(await transform(original, {params}), original);
    fail = false;
    current = false;
    assert.equal(await transform(original, {params}), original);
    current = true;
    const updated = await transform(original, {params});
    assert.equal(updated?.length, 2);
    assert.equal(updated?.[0], original[0]);
    assert.equal(original.length, 1);
  }

  const release = Promise.withResolvers<void>();
  gate = release.promise;
  const pending = whole(original, {params});
  registration.dispose();
  assert.equal(methods.size, 0);
  release.resolve();
  assert.equal(await pending, original);
  const completed = calls;
  assert.equal(await selected(original, {params}), original);
  assert.equal(calls, completed);
});
