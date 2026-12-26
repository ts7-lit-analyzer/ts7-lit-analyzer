import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import type {
  ExtensionAPI,
  TypeScriptSDK,
  VSOnAutoInsertResponseItem,
} from 'typescript/vscode';
import * as vscode from 'vscode';
import {registerTagClosing} from '../src/host/tag-closing.js';
import {execute, type TestHost} from '../test/helpers/host-api.js';
import {
  findings,
  open,
  replacementRange,
  until,
  verifySdk,
} from './providers.js';

const method = 'textDocument/_vs_onAutoInsert';
const visible = process.env.LIT_TEST_SHOW_WINDOW === '1';

async function type(editor: vscode.TextEditor, text: string) {
  assert.equal(vscode.window.activeTextEditor, editor);
  if (visible) {
    await until('focused test window', () => vscode.window.state.focused);
    assert.ok(vscode.window.state.focused);
    await execute('type', {text});
  } else {
    const position = editor.selection.active;
    assert.ok(await editor.edit((edit) => edit.insert(position, text)));
  }
}

function after(document: vscode.TextDocument, marker: string) {
  const offset = document.getText().indexOf(marker);
  assert.ok(offset >= 0, marker);
  return document.positionAt(offset + marker.length);
}

function caret(editor: vscode.TextEditor, marker: string) {
  const position = after(editor.document, marker);
  editor.selection = new vscode.Selection(position, position);
  return position.translate(0, 1);
}

async function inside(editor: vscode.TextEditor, point: vscode.Position) {
  // The host can report the end of the snippet until the next keystroke,
  // including in JSX. Type without moving the caret to test its real position.
  if (visible) {
    const before = editor.document.getText();
    const offset = editor.document.offsetAt(point);
    await type(editor, 'a');
    assert.equal(
      editor.document.getText(),
      before.slice(0, offset) + 'a' + before.slice(offset)
    );
    await until(
      'caret after the character inside the tag',
      () =>
        editor.selection.isEmpty &&
        editor.selection.active.isEqual(point.translate(0, 1))
    );
  }
}

async function explicitClose(doc: vscode.TextDocument) {
  const position = after(doc, '<x-Explicit></');
  for (const trigger of [undefined, '/']) {
    const {items} = await execute(
      'vscode.executeCompletionItemProvider',
      doc.uri,
      position,
      trigger
    );
    const matches = items.filter((item) => item.label === 'x-Explicit');
    assert.equal(matches.length, 1);
    const item = matches[0]!;
    assert.equal(item.insertText, 'x-Explicit');
    assert.ok(
      replacementRange(item).isEqual(new vscode.Range(position, position))
    );
  }
}

function optionalMiddleware(host: TestHost) {
  const owner = host.testing.coordinator();
  assert.equal(registerTagClosing({}, owner), undefined);
  assert.equal(
    registerTagClosing(
      {
        registerLspMiddleware() {
          throw new TypeError('Unsupported auto insert');
        },
      },
      owner
    ),
    undefined
  );

  let disposed = 0;
  const subscription = registerTagClosing(
    {
      registerLspMiddleware(method) {
        assert.equal(method, 'textDocument/_vs_onAutoInsert');
        return {
          dispose() {
            disposed++;
          },
        };
      },
    },
    owner
  );
  assert.ok(subscription);
  subscription.dispose();
  assert.equal(disposed, 1);
}

async function declined(host: TestHost, editor: vscode.TextEditor) {
  const doc = editor.document;
  const before = doc.getText();
  const owner = host.testing.coordinator();
  const key = owner.associations.get(doc.uri.toString(true));
  assert.ok(key);
  const runtime = owner.runtimes.get(key);
  assert.ok(runtime?.serverProject);
  const {templates} = runtime.serverProject;
  const original = templates.closingTag;
  let queries = 0;
  templates.closingTag = function (...args) {
    queries++;
    return original.apply(this, args);
  };

  try {
    for (const marker of [
      '<x-expression .data=${value + 1 ',
      '<x-style .data=${value}',
      '<x-unrelated .data=${value}',
    ]) {
      await host.orchestration.idle();
      const start = doc.offsetAt(after(doc, marker));
      caret(editor, marker);
      await type(editor, '>');
      assert.equal(owner.markupEditGuard(doc, start), undefined, marker);
    }

    for (const marker of [
      '<x-css',
      '<x-other',
      '<x-string',
      'comparison = 2 ',
    ]) {
      caret(editor, marker);
      await type(editor, '>');
    }
    caret(editor, '<x-paste');
    await type(editor, ' >');
    const end = caret(editor, '<x-replace');
    assert.ok(
      await editor.edit((edit) =>
        edit.replace(new vscode.Range(end.translate(0, -1), end), '>')
      )
    );
    const positions = ['<x-multi', '<x-second'].map((marker) =>
      after(doc, marker)
    );
    editor.selections = positions.map(
      (point) => new vscode.Selection(point, point)
    );
    assert.ok(
      await editor.edit((edit) => {
        for (const point of positions) {
          edit.insert(point, '>');
        }
      })
    );
    await host.orchestration.idle();
    assert.equal(queries, 0);
    for (const tag of [
      'css',
      'other',
      'string',
      'paste',
      'replace',
      'multi',
      'second',
    ]) {
      assert.ok(
        doc.getText().includes('<x-' + tag + (tag === 'paste' ? ' >' : '>'))
      );
      assert.ok(!doc.getText().includes('</x-' + tag + '>'));
    }

    assert.equal(doc.getText().length, before.length + 11);
  } finally {
    templates.closingTag = original;
  }
}

async function preferences(host: TestHost, editor: vscode.TextEditor) {
  const doc = editor.document;
  const settings = vscode.workspace.getConfiguration(undefined, doc);
  const target = vscode.ConfigurationTarget.WorkspaceFolder;
  const preference = 'js/ts.autoClosingTags.enabled';
  try {
    await settings.update(preference, false, target);
    await until(
      'tag closing disabled',
      () =>
        vscode.workspace.getConfiguration(undefined, doc).get(preference) ===
        false
    );
    caret(editor, '<x-disabled');
    await type(editor, '>');
    await host.orchestration.idle();
    assert.ok(doc.getText().includes('<x-disabled>`'));
    await explicitClose(doc);
  } finally {
    await settings.update(preference, undefined, target);
  }

  const analysis = 'ts7LitAnalyzer.analysis.trigger';
  try {
    await settings.update(
      analysis,
      'onSave',
      vscode.ConfigurationTarget.Workspace
    );
    await until(
      'onSave',
      () => host.testing.coordinator().settings.trigger === 'onSave'
    );
    await host.orchestration.idle();
    caret(editor, '<x-deferred');
    await type(editor, '>');
    await delay(250);
    assert.ok(doc.getText().includes('<x-deferred>`'));
  } finally {
    await settings.update(
      analysis,
      undefined,
      vscode.ConfigurationTarget.Workspace
    );
    await until(
      'onType',
      () => host.testing.coordinator().settings.trigger === 'onType'
    );
    await host.orchestration.idle();
  }
}

export async function run() {
  const native = vscode.extensions.getExtension<ExtensionAPI>(
    'TypeScriptTeam.native-preview'
  );
  assert.ok(native);
  assert.equal(native.packageJSON.version, '1.0.2');
  const api = await native.activate();
  const events: TypeScriptSDK[] = [];
  const subscription = api.onLanguageServerInitialized((sdk) =>
    events.push(sdk)
  );
  const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const received: (VSOnAutoInsertResponseItem | null)[] = [];
  const passed: (VSOnAutoInsertResponseItem | null)[] = [];
  let managed = false;
  const gate = api.registerLspMiddleware(method, async (result, {params}) => {
    const index = received.push(result) - 1;
    const hold = gates[index];
    if (hold) {
      await hold.promise;
    }
    if (index !== 0 && !managed) {
      return result;
    }

    const point = params._vs_position;
    return {
      _vs_textEditFormat: 2,
      _vs_textEdit: {
        newText: index === 0 ? '$0</stale>' : '$0</managed>',
        range: {start: point, end: point},
      },
    };
  });

  let observer: vscode.Disposable | undefined;
  try {
    const extension = vscode.extensions.getExtension<TestHost>(
      'ts7-lit-analyzer.ts7-lit-extension'
    );
    assert.ok(extension);
    const host = await extension.activate();
    const app = await open('app.ts');
    await verifySdk(events, 0);
    await until('initial diagnostic', () => findings(app).length > 0);
    optionalMiddleware(host);
    observer = api.registerLspMiddleware(method, (result) => {
      passed.push(result);
      return result;
    });

    const doc = await open('response.ts');
    let editor = await vscode.window.showTextDocument(doc);
    await host.orchestration.idle();
    const before = doc.getText();
    const point = caret(editor, '<x-probe');
    await type(editor, '>');
    await until('first middleware request', () => received.length === 1);
    assert.ok(editor.selection.active.isEqual(point));
    const version = doc.version;
    if (visible) {
      assert.ok(vscode.window.state.focused);
      await execute('deleteLeft');
    } else {
      assert.ok(
        await editor.edit((edit) =>
          edit.delete(new vscode.Range(point.translate(0, -1), point))
        )
      );
    }

    assert.equal(doc.getText(), before);
    await type(editor, '>');
    await until('second middleware request', () => received.length === 2);
    assert.ok(doc.version > version);
    assert.ok(editor.selection.active.isEqual(point));
    assert.deepEqual(received.slice(), [null, null]);
    const currentVersion = doc.version;
    gates[0]!.resolve();
    await delay(120);
    assert.equal(passed.length, 0);
    assert.equal(doc.version, currentVersion);
    gates[1]!.resolve();
    await until('one native insertion', () => doc.version > currentVersion);
    const position = {line: point.line, character: point.character};
    assert.deepEqual(passed.slice(), [
      {
        _vs_textEditFormat: 2,
        _vs_textEdit: {
          newText: '$0</x-probe>',
          range: {start: position, end: position},
        },
      },
    ]);
    assert.equal(
      doc.getText(),
      before.replace('<x-probe', '<x-probe></x-probe>')
    );
    await inside(editor, point);

    const jsx = await open('jsx.tsx');
    const jsxEditor = await vscode.window.showTextDocument(jsx);
    await host.orchestration.idle();
    const section = caret(jsxEditor, '<section');
    await type(jsxEditor, '>');
    await until('JSX insertion', () =>
      jsx.getText().endsWith('<section></section>')
    );
    assert.ok(received[2]?._vs_textEdit.newText.includes('</section>'));
    assert.deepEqual(passed[1], received[2]);
    await inside(jsxEditor, section);

    editor = await vscode.window.showTextDocument(doc);
    async function checkTag(name: string, attributes = '') {
      await host.orchestration.idle();
      const before = doc.getText();
      const start = '<' + name + attributes;
      const expected = caret(editor, start);
      const text = before.replace(start, () => start + '></' + name + '>');
      await type(editor, '>');
      await until('Lit insertion for ' + name, () => doc.getText() === text);
      await inside(editor, expected);
    }

    await checkTag('x-card');
    await checkTag('x-$');
    await checkTag('x-bound', ' .data=${value}');
    await host.orchestration.idle();
    const spaced = '<x-spaced .data=${value}';
    const insideSpaced = caret(editor, spaced).translate(0, 1);
    await type(editor, ' ');
    await type(editor, '>');
    await until('close after a fast space at the empty tail', () =>
      doc.getText().includes(spaced + ' ></x-spaced>')
    );
    await inside(editor, insideSpaced);
    await explicitClose(doc);

    managed = true;
    caret(editor, '<x-managed');
    await type(editor, '>');
    await until('earlier middleware result', () =>
      doc.getText().includes('<x-managed></managed>')
    );
    managed = false;

    const paired = doc.getText().replace('<x-existing', '<x-existing>');
    caret(editor, '<x-existing');
    await type(editor, '>');
    await host.orchestration.idle();
    assert.equal(doc.getText(), paired);

    for (const reason of ['moved', 'edited', 'change', 'switched', 'restart']) {
      await host.orchestration.idle();
      const hold = Promise.withResolvers<void>();
      const index = received.length;
      gates[index] = hold;
      const marker = '<x-' + reason;
      const at = caret(editor, marker);
      await type(editor, '>');
      await until(reason + ' entered', () => received.length === index + 1);
      const old = host.testing.connection();
      if (reason === 'moved') {
        const left = at.translate(0, -1);
        editor.selection = new vscode.Selection(left, left);
        await delay(60);
        editor.selection = new vscode.Selection(at, at);
      } else if (reason === 'edited') {
        await type(editor, 'b');
      } else if (reason === 'change') {
        const edit = new vscode.WorkspaceEdit();
        edit.insert(app.uri, app.positionAt(0), '// related revision\n');
        assert.ok(await vscode.workspace.applyEdit(edit));
      } else if (reason === 'switched') {
        await vscode.window.showTextDocument(app);
        editor = await vscode.window.showTextDocument(doc);
      } else {
        await execute('typescript.native-preview.restart');
        await until(
          'reconnected',
          () =>
            host.testing.connection() &&
            host.testing.connection() !== old &&
            findings(app).length > 0
        );
      }

      hold.resolve();
      await host.orchestration.idle();
      await delay(160);
      assert.ok(!doc.getText().includes('</x-' + reason + '>'), reason);
    }

    await checkTag('x-after');
    await host.orchestration.idle();
    await declined(host, editor);
    await preferences(host, editor);
    console.log(
      'Verified native cancellation, JSX, Lit, settings and restart',
      {visible}
    );
  } finally {
    for (const entry of gates) {
      entry?.resolve();
    }

    gate.dispose();
    observer?.dispose();
    subscription.dispose();
  }
}
