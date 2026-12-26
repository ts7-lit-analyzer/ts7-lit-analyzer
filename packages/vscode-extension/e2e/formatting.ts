import assert from 'node:assert/strict';
import type {ExtensionAPI, TextEdit, TypeScriptSDK} from 'typescript/vscode';
import * as vscode from 'vscode';
import {execute, type TestHost} from '../test/helpers/host-api.js';
import {change, open, until, verifySdk} from './providers.js';

const methods = [
  'textDocument/formatting',
  'textDocument/rangeFormatting',
] as const;
type Method = (typeof methods)[number];
type Action = 'fresh' | 'repeat' | 'edit' | 'cursor' | 'reopen' | 'restart';

interface Response {
  method: Method;
  release: PromiseWithResolvers<void>;
  native?: TextEdit[] | null;
  final?: TextEdit[] | null;
}

function indent(text: string, selection: boolean) {
  const levels = selection
    ? [0, 0, 0, 0, 2, 3, 2]
    : [0, 0, 0, 1, 2, 3, 2, 1, 0, 0, 0, 2, 3, 3, 3, 0, 2, 1];
  return text
    .split('\r\n')
    .map(
      (line, index) =>
        (selection ? '\t' : '  ').repeat(levels[index] ?? 0) + line
    )
    .join('\r\n');
}

function formatCommand(method: Method) {
  return method === methods[1]
    ? 'editor.action.formatSelection'
    : 'editor.action.formatDocument';
}

/** In a hidden workbench cursor commands and provider queries can work
 * before the editor routes formatting actions. Probe an already clean file
 * only until each actual action first reaches the native middleware. */
async function waitForCommands(api: ExtensionAPI) {
  const clean = await open('shared.ts');
  const editor = vscode.window.activeTextEditor!;
  const version = clean.version;
  for (const method of methods) {
    let response: {uri: string; edits: TextEdit[] | null} | undefined;
    const observer = api.registerLspMiddleware(method, (edits, {params}) => {
      response = {uri: params.textDocument.uri, edits};
      return edits;
    });

    try {
      editor.selection = new vscode.Selection(
        0,
        0,
        0,
        method === methods[1] ? clean.lineAt(0).text.length : 0
      );
      const observed = await until(
        'native command routing for ' + method,
        async () => {
          assert.equal(vscode.window.activeTextEditor?.document, clean);
          if (!response) {
            await execute(formatCommand(method));
          }

          assert.equal(clean.version, version);
          assert.equal(clean.isDirty, false);
          return response;
        }
      );
      assert.equal(
        vscode.Uri.parse(observed.uri).toString(true),
        clean.uri.toString(true)
      );
      assert.deepEqual(observed.edits, []);
    } finally {
      observer.dispose();
    }
  }
}

export async function run() {
  assert.equal(vscode.version, '1.140.0');
  // Keep an editor group alive when the fixture closes in the hidden host.
  await open('shared.ts');
  const native = vscode.extensions.getExtension<ExtensionAPI>(
    'TypeScriptTeam.native-preview'
  );
  assert.ok(native);
  assert.equal(native.packageJSON.version, '1.0.2');
  const api = await native.activate();
  const events: TypeScriptSDK[] = [];
  let active: Response | undefined;
  const subscriptions = [
    api.onLanguageServerInitialized((sdk) => events.push(sdk)),
    ...methods.map((method) =>
      api.registerLspMiddleware(method, async (result) => {
        const response = active;
        if (response?.method === method && response.native === undefined) {
          response.native = result?.slice() ?? null;
          await response.release.promise;
        }

        return result;
      })
    ),
  ];

  try {
    const extension = vscode.extensions.getExtension<TestHost>(
      'ts7-lit-analyzer.ts7-lit-extension'
    );
    assert.ok(extension);
    const host = await extension.activate();
    await verifySdk(events, 0);
    await open('response.ts');
    await waitForCommands(api);
    let doc = await open('response.ts');
    const original = doc.getText();
    const cleanScript = original
      .replace('return html', '  return html')
      .replace('${ 1 + 1 }', '${1 + 1}')
      .replace('${\r\n1 + 1\r\n}', '${1 + 1\r\n    }');
    const ready = async () => {
      await until('accepted formatting input', () =>
        host.testing.coordinator()?.featureGuard(doc.uri, 'passive')()
      );
      await host.orchestration.idle();
    };
    const reset = async () => {
      if (doc.getText() !== cleanScript) {
        await change(doc, doc.getText(), cleanScript);
      }

      if (doc.isDirty) {
        assert.ok(await doc.save());
      }

      await ready();
    };

    async function check(method: Method, action: Action) {
      await ready();
      const selection = method === methods[1];
      const editor = vscode.window.activeTextEditor!;
      assert.equal(editor.document, doc);
      editor.options = {insertSpaces: !selection, tabSize: 2};
      await until(
        'requested indentation settings',
        () =>
          editor.options.insertSpaces === !selection &&
          editor.options.tabSize === 2
      );
      const selected = new vscode.Selection(4, 0, selection ? 7 : 4, 0);
      await vscode.window.showTextDocument(doc, {
        preview: false,
        preserveFocus: false,
      });
      editor.selection = selected;
      await until('requested selection', () =>
        editor.selection.isEqual(selected)
      );

      const before = doc.getText();
      const version = doc.version;
      const lifetime = host.testing
        .coordinator()
        .tracker.get(doc.uri)!.lifetime;
      const response: Response = {
        method,
        release: Promise.withResolvers<void>(),
      };
      const observer = api.registerLspMiddleware(method, (result) => {
        response.final = result;
        return result;
      });
      active = response;
      const request = Promise.resolve(execute(formatCommand(method)));
      try {
        try {
          await Promise.race([
            until(
              'native response for ' + method + ' ' + action,
              () => response.native !== undefined
            ),
            request.then(() =>
              assert.fail(
                'Editor command finished without a native response for ' +
                  method +
                  ' ' +
                  action
              )
            ),
          ]);
          assert.ok(response.native);
          if (before === original) {
            assert.deepEqual(
              response.native
                .map(({range}) => range.start.line)
                .sort((a, b) => a - b),
              [10, 13, 13, 14, 16]
            );
          } else {
            assert.deepEqual(response.native, []);
          }

          if (action === 'edit') {
            await change(doc, 'Test', 'Next');
            await ready();
          } else if (action === 'cursor') {
            await execute('cursorDown');
            await until(
              'moved selection',
              () => !editor.selection.isEqual(selected)
            );
          } else if (action === 'reopen') {
            await execute('workbench.action.closeActiveEditor');
            await until(
              'retired tracked lifetime',
              () => !host.testing.coordinator().tracker.get(doc.uri)
            );
            doc = await open('response.ts');
            await ready();
            assert.notEqual(
              host.testing.coordinator().tracker.get(doc.uri)!.lifetime,
              lifetime
            );
            assert.equal(doc.version, version);
          } else if (action === 'restart') {
            const count = events.length;
            await execute('typescript.native-preview.restart');
            await verifySdk(events, count);
            await ready();
          }
        } finally {
          response.release.resolve();
        }

        await request;
        if (action === 'fresh') {
          assert.ok(
            response.final &&
              response.native &&
              response.final.length > response.native.length
          );
          assert.deepEqual(
            response.final.slice(0, response.native.length),
            response.native
          );
          const expected = indent(
            before === original ? cleanScript : before,
            selection
          );
          assert.equal(doc.getText(), expected);
        } else {
          assert.equal(
            doc.getText(),
            action === 'edit' ? before.replace('Test', 'Next') : before
          );
          if (action === 'restart' || action === 'repeat') {
            assert.deepEqual(response.final, response.native);
          } else {
            assert.equal(response.final, undefined);
          }
        }
      } finally {
        observer.dispose();
        active = undefined;
      }
    }

    await ready();
    const edits = await execute<vscode.TextEdit[]>(
      'vscode.executeFormatDocumentProvider',
      doc.uri,
      {insertSpaces: true, tabSize: 2}
    );
    assert.ok(edits?.length);
    await check(methods[0], 'fresh');
    await check(methods[0], 'repeat');
    await reset();
    for (const method of methods) {
      for (const action of ['cursor', 'edit', 'reopen', 'restart'] as const) {
        await check(method, action);
        await check(method, 'fresh');
        await check(method, 'repeat');
        await reset();
      }
    }

    console.log(
      'Verified both HTML formatting commands, native edits, cancellation and restart recovery'
    );
  } finally {
    for (const subscription of subscriptions) subscription.dispose();
  }
}
