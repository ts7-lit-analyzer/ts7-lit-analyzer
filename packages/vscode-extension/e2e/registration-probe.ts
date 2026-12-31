import {readFile, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import * as vscode from 'vscode';
import type {TestHost} from '../test/helpers/host-api.js';
import {findings, open, until} from './providers.js';

const execute = vscode.commands.executeCommand;

export async function run() {
  const doc = await open('markup.ts');
  await until('markup analysis', () => findings(doc).length);
  const host = await vscode.extensions
    .getExtension<TestHost>('ts7-lit-analyzer.ts7-lit-extension')!
    .activate();
  const owner = host.testing?.coordinator();
  if (process.env.LIT_REGISTRATION_VSIX) assert.equal(owner, undefined);
  else assert.ok(owner);
  const editor = vscode.window.activeTextEditor;
  assert.ok(editor && editor.document === doc);
  const original = doc.getText();
  const complete = owner?.completion;
  const ui = join(dirname(doc.fileName), 'installed/ui');
  const manifest = join(ui, 'package.json');
  const metadata = await readFile(manifest, 'utf8');
  const redirected = metadata.replace(
    '"default":"./button.js"',
    '"default":"./alias.js"'
  );
  assert.notEqual(redirected, metadata);
  await writeFile(join(ui, 'alias.js'), "export {Button} from './button.js';");
  const reset = async (value: string) => {
    await execute('hideSuggestWidget');
    assert.ok(
      await editor.edit((b) =>
        b.replace(
          new vscode.Range(
            doc.positionAt(0),
            doc.positionAt(doc.getText().length)
          ),
          value
        )
      )
    );
    await host.orchestration.idle();
  };
  try {
    const diagnostic = await until('missing registration', () =>
      findings(doc).find(
        (d) =>
          d.code === 'no-missing-import' && doc.getText(d.range) === 'ui-button'
      )
    );
    const requestFix = async () => {
      return until('registration Quick Fix', async () => {
        const actions = await execute<vscode.CodeAction[]>(
          'vscode.executeCodeActionProvider',
          doc.uri,
          diagnostic.range,
          vscode.CodeActionKind.QuickFix.value
        );
        return actions.find((a) => a.title.includes('@example/ui/button.js'))
          ?.command;
      });
    };
    const expired = await requestFix();
    await execute(expired.command, {specifier: 'untrusted'});
    assert.equal(doc.getText(), original);
    await reset(original + '\n');
    await execute(expired.command, ...(expired.arguments ?? []));
    assert.equal(doc.getText(), original + '\n');
    await reset(original);
    const stale = await requestFix();
    await writeFile(manifest, redirected);
    await execute(stale.command, ...(stale.arguments ?? []));
    assert.equal(doc.getText(), original);
    await writeFile(manifest, metadata);
    await delay(500);
    await host.orchestration.idle();
    const command = await requestFix();
    await execute(command.command, ...(command.arguments ?? []));
    const fixed = original.replace(
      "import '@example/ui/icon.js';",
      "import '@example/ui/icon.js';\nimport '@example/ui/button.js';"
    );
    await until('Quick Fix registration', () => doc.getText() === fixed);
    const missingButton = () =>
      findings(doc).some(
        (d) =>
          d.code === 'no-missing-import' && doc.getText(d.range) === 'ui-button'
      );
    await host.orchestration.idle();
    assert.ok(!missingButton());
    assert.ok(await doc.save());
    assert.equal(await readFile(doc.fileName, 'utf8'), '\uFEFF' + fixed);
    await until('focused test window', () => vscode.window.state.focused);
    await execute('undo');
    await until('undo Quick Fix', () => doc.getText() === original);
    await until('restored diagnostic', missingButton);
    await execute(command.command, ...(command.arguments ?? []));
    assert.equal(doc.getText(), original);
    console.log('Verified registration Quick Fix and replay');
    // Request zero resolved items and exercise the original command with
    // the same document change that native acceptance would produce.
    const prefixText = "import {html} from 'lit';\nhtml`<ui-bu`;";
    await reset(prefixText);
    const at = doc.positionAt(prefixText.length - 2);
    const list = await execute<vscode.CompletionList>(
      'vscode.executeCompletionItemProvider',
      doc.uri,
      at,
      undefined,
      0
    );
    const unresolved = list.items.find((i) => i.insertText === 'ui-button');
    assert.ok(unresolved?.command);
    assert.ok(!unresolved.detail?.includes('button.js'));
    const apply = unresolved.command;
    assert.ok(await editor.edit((b) => b.insert(at, 'tton')));
    await execute(apply.command, ...(apply.arguments ?? []));
    const acceptedText = prefixText.replace('ui-bu', 'ui-button');
    await until(
      'unrequested import',
      () =>
        doc.getText() ===
        acceptedText.replace('html`', "import '@example/ui/button.js';\nhtml`")
    );
    await execute('undo');
    await until(
      'undo unrequested import',
      () => doc.getText() === acceptedText
    );
    await execute(apply.command, ...(apply.arguments ?? []));
    assert.equal(doc.getText(), acceptedText);
    console.log('Verified unrequested details and single use');
    for (const mode of [
      'close',
      'pending',
      'ready',
      'first',
      'dynamic',
      'typing',
      'undo',
      'dismiss',
      'redirect',
      'manual',
      'rename',
      'delete',
      'focus',
      'shift',
      'retype',
      'local',
      'deferred',
      'restart',
    ] as const) {
      if (!owner && mode !== 'ready' && mode !== 'local') continue;
      const local = mode === 'local';
      const tag = local ? 'x-card' : 'ui-button';
      const specifier = local ? './card.js' : '@example/ui/button.js';
      const prefix = tag.slice(0, -2);
      const header = mode === 'first' ? '' : "import {html} from 'lit';\n";
      const loader =
        mode === 'dynamic'
          ? "const moduleName = '@example/ui/button.js'; void import(moduleName);\n"
          : '';
      const template =
        mode === 'first' ? 'export const view = renderHtml' : 'html';
      const before = header + loader + template + '`<' + prefix + '`;';
      await reset(before);
      const cursor = doc.positionAt(before.length - 2);
      editor.selection = new vscode.Selection(cursor, cursor);
      await until('focused test window', () => vscode.window.state.focused);
      const gate = Promise.withResolvers<void>();
      let started = false;
      let resolved = false;
      let blockedAfterAcceptance = false;

      const version = doc.version;
      if (owner && complete)
        owner.completion = async function (...args) {
          const selected = args[5] === tag;
          if (selected) {
            started = true;
            await gate.promise;
          }
          const result = await complete.apply(this, args);
          if (selected) {
            resolved = true;
            if (mode === 'dynamic' && args[1] > version) {
              blockedAfterAcceptance =
                result?.items.find((item) => item.label === tag)?.dependency
                  ?.reason === 'incomplete';
            }
          }
          return result;
        };
      try {
        await delay(200);
        await execute('editor.action.triggerSuggest');
        if (owner) await until('resolve ' + mode, () => started);
        if (mode === 'ready' || mode === 'dynamic') {
          gate.resolve();
          if (owner) await until('details', () => resolved);
        }
        await delay(220);
        assert.equal(doc.getText(), before);
        if (mode === 'dismiss') {
          await execute('hideSuggestWidget');
          gate.resolve();
          await delay(450);
          assert.equal(doc.getText(), before);
          continue;
        }
        await execute('acceptSelectedSuggestion');
        await until(
          'inserted ' + tag,
          () => doc.version !== version && doc.getText().includes('<' + tag)
        );
        if (mode === 'typing') await execute('type', {text: ' title'});
        if (mode === 'undo' || mode === 'retype') {
          await execute('undo');
          await until('undo acceptance', () => doc.getText() === before);
        }
        if (mode === 'redirect') await writeFile(manifest, redirected);
        if (mode === 'retype')
          await execute('type', {text: tag.slice(prefix.length)});
        if (mode === 'manual' || mode === 'shift') {
          assert.ok(
            await editor.edit((builder) =>
              builder.insert(
                doc.positionAt(0),
                mode === 'manual'
                  ? "import '@example/ui/button.js';\n"
                  : '// shift\n'
              )
            )
          );
        }
        if (mode === 'deferred') {
          await vscode.workspace
            .getConfiguration('ts7LitAnalyzer')
            .update(
              'analysis.trigger',
              'onSave',
              vscode.ConfigurationTarget.Workspace
            );
          await until(
            'deferred settings',
            () => host.testing.coordinator().settings.trigger === 'onSave'
          );
          await execute('type', {text: ' title'});
        }
        if (mode === 'restart') {
          const prior = host.testing.connection();
          await execute('typescript.native-preview.restart');
          await until(
            'new server',
            () =>
              host.testing.connection() && host.testing.connection() !== prior
          );
        }
        if (mode === 'focus') {
          const other = await vscode.workspace.openTextDocument(
            vscode.Uri.file(join(dirname(doc.fileName), 'card.ts'))
          );
          await vscode.window.showTextDocument(other, vscode.ViewColumn.Beside);
          await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
        }
        if (mode === 'delete') await execute('deleteLeft');
        if (mode === 'rename') await execute('type', {text: '-other'});
        const intervening = doc.getText();
        gate.resolve();
        const accepted = before.replace(
          prefix,
          tag + (mode === 'typing' ? ' title' : '')
        );
        if (mode === 'dynamic') {
          await until('dynamic route declined', () => blockedAfterAcceptance);
          await host.orchestration.idle();
          assert.equal(doc.getText(), accepted);
        } else if (
          [
            'restart',
            'deferred',
            'focus',
            'delete',
            'redirect',
            'undo',
            'retype',
            'manual',
            'rename',
            'shift',
          ].includes(mode)
        ) {
          await delay(600);
          assert.equal(doc.getText(), intervening);
        } else {
          const expected = accepted.replace(
            header,
            header + "import '" + specifier + "';\n"
          );
          await until('import ' + mode, () => doc.getText() === expected);
          if (mode === 'close') {
            // No idle barrier between import insertion and the next keystroke.
            await execute('type', {text: '>'});
            const closed = expected.replace(
              '<' + tag,
              '<' + tag + '></' + tag + '>'
            );
            await until(
              'pair after registration import',
              () => doc.getText() === closed
            );
            // The reported selection can lag behind the snippet tab stop.
            await execute('type', {text: 'a'});
            assert.equal(doc.getText(), closed.replace('></', '>a</'));
          } else {
            await execute('undo');
            await until('undo only import', () => doc.getText() === accepted);
          }
        }
        console.log('Verified registration command', mode);
      } finally {
        if (mode === 'deferred') {
          await vscode.workspace
            .getConfiguration('ts7LitAnalyzer')
            .update(
              'analysis.trigger',
              undefined,
              vscode.ConfigurationTarget.Workspace
            );
          await until(
            'restored settings',
            () => host.testing.coordinator().settings.trigger === 'onType'
          );
        }
        if (mode === 'redirect') await writeFile(manifest, metadata);
        gate.resolve();
        if (owner && complete) owner.completion = complete;
      }
    }
  } finally {
    await writeFile(manifest, metadata);
    await reset(original);
  }
}
