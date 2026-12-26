import assert from 'node:assert/strict';
import {chmodSync, readFileSync, writeFileSync} from 'node:fs';
import {basename, dirname} from 'node:path';
import {waitForWorkspaceWatcher} from '../../../tests/editor/workspace-watcher.js';
import * as vscode from 'vscode';
import type {ExtensionAPI, TypeScriptSDK} from 'typescript/vscode';
import {execute, type TestHost} from '../test/helpers/host-api.js';
import {change, findings, open, until, verifySdk} from './providers.js';

const prepare = 'vscode.prepareRename';
const rename = 'vscode.executeDocumentRenameProvider';

function point(doc: vscode.TextDocument, line: number, part: string) {
  const column = doc.lineAt(line).text.indexOf(part);
  assert.ok(column >= 0, part);
  return new vscode.Position(line, column + 2);
}

function edits(doc: vscode.TextDocument, p: vscode.Position, name = 'x-panel') {
  return execute<vscode.WorkspaceEdit>(rename, doc.uri, p, name);
}

function participants(edit: vscode.WorkspaceEdit) {
  return edit
    .entries()
    .map(([uri, changes]) => [basename(uri.fsPath), changes.length])
    .sort();
}

const expected = [
  ['main.ts', 4],
  ['map.d.ts', 1],
  ['more.jsx', 2],
  ['second.ts', 2],
];

async function entries(host: TestHost, doc: vscode.TextDocument) {
  const published = findings(doc);
  const documents = vscode.workspace.textDocuments.map((doc) =>
    doc.uri.toString()
  );
  const cases = [
    ['x-card', 5],
    ['/x-card', 5],
    ['x-card', 2],
    ['x-card', 3],
    ['x-box', 8],
  ] as const;
  for (const [part, line] of cases) {
    const p = point(doc, line, part);
    const origin = await execute<{placeholder: string; range: vscode.Range}>(
      prepare,
      doc.uri,
      p
    );
    const tag = part.replace('/', '');
    assert.equal(origin.placeholder, tag);
    assert.equal(doc.getText(origin.range), tag);
    const result = await edits(doc, p);
    assert.deepEqual(
      participants(result),
      line === 8 ? [['main.ts', 3]] : expected,
      part
    );
    for (const [uri, changes] of result.entries()) {
      const source = readFileSync(uri.fsPath, 'utf8')
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/);
      for (const {
        range: {start, end},
        newText,
      } of changes) {
        assert.equal(start.line, end.line);
        assert.equal(
          source[start.line].slice(start.character, end.character),
          tag
        );
        assert.equal(newText, 'x-panel');
      }
    }
  }

  assert.equal(
    (await edits(doc, point(doc, 3, 'x-card'), 'font-face')).size,
    0
  );
  assert.deepEqual(findings(doc), published);
  assert.deepEqual(
    vscode.workspace.textDocuments.map((doc) => doc.uri.toString()),
    documents
  );
  const symbol = point(doc, 6, 'other');
  const native = await edits(doc, symbol, 'renamed');
  assert.deepEqual(
    native.get(doc.uri).map((entry) => doc.getText(entry.range)),
    ['other', 'other']
  );
  const local = point(doc, 10, 'x-card');
  assert.equal((await edits(doc, local)).get(doc.uri).length, 1);
  const cancellation = new vscode.CancellationTokenSource();
  try {
    for (const position of [
      symbol,
      local,
      point(doc, 4, 'x-card'),
      point(doc, 5, 'price'),
    ]) {
      assert.equal(
        await host.testing.renames.prepareRename(
          doc,
          position,
          cancellation.token
        ),
        undefined
      );
    }
    const declaration = await open('src/map.d.ts');
    const key = point(declaration, 0, 'x-card');
    assert.equal(
      await host.testing.renames.prepareRename(
        declaration,
        key,
        cancellation.token
      ),
      undefined
    );
    assert.equal(
      (await edits(declaration, key)).get(declaration.uri).length,
      1
    );
    await execute('workbench.action.closeActiveEditor');
  } finally {
    cancellation.dispose();
  }
}

async function readiness(host: TestHost, doc: vscode.TextDocument) {
  const marker = point(doc, 5, 'x-card');
  await until('live Lit rename', async () => {
    try {
      return (await edits(doc, marker)).size === expected.length;
    } catch {
      return false;
    }
  });
  await host.orchestration.idle();
}

async function rejection(host: TestHost, doc: vscode.TextDocument) {
  await readiness(host, doc);
  const provider = host.testing.renames;
  const position = point(doc, 3, 'x-card');
  const directory = vscode.Uri.joinPath(doc.uri, '..');
  const second = vscode.Uri.joinPath(directory, 'second.ts').fsPath;
  const before = readFileSync(second, 'utf8');
  const added = vscode.Uri.joinPath(directory, 'dormant', 'new-file.ts');
  await waitForWorkspaceWatcher(dirname(added.fsPath));
  const reject = async () => {
    const result = await edits(doc, position);
    assert.equal(result.size, 0);
  };
  chmodSync(second, 0o444);
  try {
    await reject();
  } finally {
    chmodSync(second, 0o644);
  }

  await readiness(host, doc);
  const background = await vscode.workspace.openTextDocument(
    vscode.Uri.joinPath(directory, 'empty.ts')
  );
  assert.ok(
    !host.orchestration
      .snapshot()
      .documents.some((input) => input.uri === background.uri.toString(true))
  );
  assert.deepEqual(participants(await edits(doc, position)), expected);
  const runtime = [...host.testing.coordinator().runtimes.values()].find(
    (rt) => !!rt.serverProject
  );
  const project = runtime?.serverProject;
  assert.ok(project);
  const scope = project.templates.current();
  const verify = project.verifyProjectInputs;
  const token = new vscode.CancellationTokenSource();

  try {
    let calls = 0;
    project.verifyProjectInputs = async (...args) => {
      calls++;
      const result = await verify(...args);
      token.cancel();
      return result;
    };
    assert.ok(await provider.prepareRename(doc, position, token.token));
    assert.equal(
      (await provider.provideRenameEdits(doc, position, 'x-next', token.token))
        ?.size,
      0
    );
    assert.equal(calls, 1);
    assert.equal(project.templates.current(), scope);
    assert.ok(
      !host.orchestration
        .snapshot()
        .documents.some((input) => input.uri === background.uri.toString(true))
    );

    project.verifyProjectInputs = async (...args) => {
      const result = await verify(...args);
      writeFileSync(second, before + '\nexport const changed=true;');
      return result;
    };
    await reject();
    writeFileSync(second, before);
    project.verifyProjectInputs = verify;
    await readiness(host, doc);

    project.verifyProjectInputs = async (...args) => {
      const current = await verify(...args);
      assert.ok(current);
      writeFileSync(added.fsPath, before);
      return current;
    };
    await reject();
  } finally {
    token.dispose();
    project.verifyProjectInputs = verify;
  }

  assert.equal(readFileSync(added.fsPath, 'utf8'), before);
  await until('new consumer in the reconciled project', async () => {
    try {
      return (await edits(doc, position)).get(added)?.length === 2;
    } catch {
      return false;
    }
  });
  await vscode.workspace.fs.delete(added);
  await readiness(host, doc);
}

async function deferred(host: TestHost, doc: vscode.TextDocument) {
  const changeTrigger = (mode?: 'onSave') =>
    vscode.workspace
      .getConfiguration('ts7LitAnalyzer')
      .update('analysis.trigger', mode, vscode.ConfigurationTarget.Workspace);
  const position = point(doc, 5, 'x-card');
  const second = await open('src/second.ts');
  const cancellation = new vscode.CancellationTokenSource();
  const provider = host.testing.renames;
  try {
    await changeTrigger('onSave');
    await readiness(host, doc);
    assert.ok(await provider.prepareRename(doc, position, cancellation.token));
    await change(second, 'html`', '// pending\nhtml`');
    await until('deferred contributing edit', () =>
      [...host.testing.coordinator().runtimes.values()].some(
        (runtime) => runtime.deferred
      )
    );
    assert.equal(
      (
        await provider.provideRenameEdits(
          doc,
          position,
          'x-next',
          cancellation.token
        )
      )?.size,
      0
    );
    assert.equal(
      await provider.prepareRename(doc, position, cancellation.token),
      undefined
    );
    assert.equal(second.isDirty, true);
    assert.ok(
      [...host.testing.coordinator().runtimes.values()].some(
        (runtime) => runtime.deferred
      )
    );
  } finally {
    cancellation.dispose();
    await execute('workbench.action.revertAndCloseActiveEditor');
    await changeTrigger();
  }

  await readiness(host, doc);
}

async function restart(
  host: TestHost,
  doc: vscode.TextDocument,
  events: TypeScriptSDK[]
) {
  const position = point(doc, 3, 'x-card');
  const cancellation = new vscode.CancellationTokenSource();
  const provider = host.testing.renames;
  try {
    assert.ok(await provider.prepareRename(doc, position, cancellation.token));
    const owner = host.testing.connection();
    const starts = events.length;
    await execute('typescript.native-preview.restart');
    await verifySdk(events, starts);
    await until(
      'a replacement connection',
      () => host.testing.connection() && host.testing.connection() !== owner
    );
    assert.equal(
      (
        await provider.provideRenameEdits(
          doc,
          position,
          'x-next',
          cancellation.token
        )
      )?.size,
      0
    );
    await readiness(host, doc);
    assert.deepEqual(participants(await edits(doc, position)), expected);
  } finally {
    cancellation.dispose();
  }
}

async function apply(host: TestHost, doc: vscode.TextDocument) {
  const second = await open('src/second.ts');
  await change(second, 'html`', '// unsaved\nhtml`');
  await readiness(host, doc);
  const preview = await edits(doc, point(doc, 5, 'x-card'));
  assert.deepEqual(participants(preview), expected);
  const sources = preview.entries().map(([uri]) => {
    const current = () =>
      vscode.workspace.textDocuments
        .find((file) => file.uri.fsPath === uri.fsPath)
        ?.getText() ?? readFileSync(uri.fsPath, 'utf8').replace(/^\uFEFF/, '');
    return {current, original: current()};
  });

  assert.ok(await vscode.workspace.applyEdit(preview));
  assert.ok(sources.every(({current}) => current().includes('x-panel')));
  assert.ok(second.getText().includes('// unsaved\nhtml`<x-panel></x-panel>'));
  assert.ok(
    doc.getText().includes("customElements.define(/* tag */ 'x-panel'")
  );
  assert.ok(doc.getText().includes("document.createElement('x-card')"));
  const definition = async (tag: string) => {
    const links = await execute(
      'vscode.executeDefinitionProvider',
      doc.uri,
      point(doc, 5, tag)
    );
    return links.some((link) => link.targetUri.fsPath === doc.fileName);
  };
  await until('current renamed definition', () => definition('x-panel'));
  assert.deepEqual(findings(doc), []);
  if (process.env.LIT_TEST_SHOW_WINDOW === '1') {
    assert.ok(vscode.window.state.focused, 'Keep the test window focused');
    await execute('undo');
    await until('one undo restores every edit', () =>
      sources.every(({current, original}) => current() === original)
    );
    await until('current restored definition', () => definition('x-card'));
    await readiness(host, doc);
  }
}

export async function run() {
  const native = await vscode.extensions
    .getExtension<ExtensionAPI>('TypeScriptTeam.native-preview')!
    .activate();
  const events: TypeScriptSDK[] = [];
  const subscription = native.onLanguageServerInitialized((sdk) =>
    events.push(sdk)
  );
  try {
    const host = await vscode.extensions
      .getExtension<TestHost>('ts7-lit-analyzer.ts7-lit-extension')!
      .activate();
    const doc = await open('src/main.ts');
    const cold = await edits(doc, point(doc, 5, 'x-card'));
    assert.deepEqual(participants(cold), expected);
    await verifySdk(events, 0);
    await entries(host, doc);
    await rejection(host, doc);
    await deferred(host, doc);
    await restart(host, doc, events);
    await apply(host, doc);
  } finally {
    subscription.dispose();
    for (const doc of vscode.workspace.textDocuments) {
      if (
        doc.isDirty &&
        doc.uri.scheme === 'file' &&
        vscode.workspace.getWorkspaceFolder(doc.uri)
      ) {
        await vscode.window.showTextDocument(doc);
        await execute('workbench.action.revertAndCloseActiveEditor');
      }
    }
    await execute('workbench.action.closeAllEditors');
  }
}
