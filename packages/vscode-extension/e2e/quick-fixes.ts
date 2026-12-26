import assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type {TestHost} from '../test/helpers/host-api.js';
import {change, findings, open, until} from './providers.js';

const execute = vscode.commands.executeCommand;
const quickFix = vscode.CodeActionKind.QuickFix;
const apply = '_ts7LitAnalyzer.applyMarkupQuickFix';

async function run(command: vscode.Command) {
  return execute(command.command, ...(command.arguments ?? []));
}

async function restore(document: vscode.TextDocument, before: string) {
  assert.equal(vscode.window.activeTextEditor?.document, document);
  if (process.env.LIT_TEST_SHOW_WINDOW === '1') {
    assert.ok(vscode.window.state.focused, 'Keep the test window focused');
    await execute('undo');
  } else {
    // Undo needs keyboard focus. The hidden host can reload the clean fixture.
    await execute('workbench.action.files.revert');
  }
  await until('restored Quick Fix source', () => document.getText() === before);
}

async function filtering(
  host: TestHost,
  document: vscode.TextDocument,
  item: vscode.Diagnostic
) {
  const token = new vscode.CancellationTokenSource();
  const provider = host.testing.actions;
  const coordinator = host.testing.coordinator();
  const original = coordinator.feature.bind(coordinator);
  let queries = 0;
  coordinator.feature = function (...args) {
    queries++;
    return original(...args);
  };

  const request = (diagnostics: vscode.Diagnostic[], only = quickFix) =>
    provider.provideCodeActions(
      document,
      item.range,
      {
        triggerKind: vscode.CodeActionTriggerKind.Invoke,
        diagnostics,
        only,
      },
      token.token
    );
  const gate = Promise.withResolvers<void>();
  const held = coordinator.scheduler.serialize(() => gate.promise);
  try {
    assert.equal(await request([]), undefined);
    assert.equal(
      await request([item], vscode.CodeActionKind.SourceFixAll),
      undefined
    );
    for (const override of [
      {source: 'other'},
      {code: 'wrong-rule'},
      {range: item.range.with({end: item.range.end.translate(0, 1)})},
    ]) {
      const other = Object.assign(
        new vscode.Diagnostic(item.range, item.message, item.severity),
        item,
        override
      );
      assert.equal(await request([other]), undefined);
    }

    assert.equal(queries, 0);
    const pending = request([item]);
    assert.equal(queries, 1);
    token.cancel();
    assert.equal(await pending, undefined);
  } finally {
    gate.resolve();
    await held;
    coordinator.feature = original;
    token.dispose();
  }
}

async function race(
  host: TestHost,
  document: vscode.TextDocument,
  action: vscode.Command,
  failure: 'reject' | 'intervening edit'
) {
  const provider = host.testing.actions;
  const applyEdit = provider['apply'].bind(provider);
  const release = Promise.withResolvers<void>();
  let transactions = 0;
  provider['apply'] = async (editor, issued) => {
    transactions++;
    await release.promise;
    return failure === 'reject' ? false : applyEdit(editor, issued);
  };

  const before = document.getText();
  try {
    const first = run(action);
    await until('first Quick Fix invocation', () => transactions > 0);
    const second = run(action);
    if (failure === 'intervening edit') {
      await change(document, '🐣', 'intervening edit');
    }

    release.resolve();
    await Promise.all([first, second]);
    assert.equal(transactions, 1);
    assert.equal(
      document.getText(),
      failure === 'reject' ? before : before.replace('🐣', 'intervening edit')
    );
    await run(action);
    assert.equal(transactions, 1);

    if (failure === 'intervening edit') {
      await restore(document, before);
    }

    assert.equal(document.getText(), before);
  } finally {
    release.resolve();
    provider['apply'] = applyEdit;
  }
}

export async function verifyQuickFixes(host: TestHost) {
  const component = await open('fixes/card.ts');
  let document = await open('fixes/view.ts');
  const before = document.getText();
  const problem = (name: string) =>
    findings(document).find((item) => document.getText(item.range) === name);
  const trigger = (mode: 'onSave' | undefined) =>
    vscode.workspace
      .getConfiguration('ts7LitAnalyzer')
      .update('analysis.trigger', mode, vscode.ConfigurationTarget.Workspace);
  const other = vscode.languages.createDiagnosticCollection();
  async function action(name: string, expected: string) {
    return until('Quick Fix for ' + name, async () => {
      const diagnostic = problem(name);
      if (!diagnostic) {
        return;
      }

      const cancellation = new vscode.CancellationTokenSource();
      const actions = await Promise.resolve(
        host.testing.actions.provideCodeActions(
          document,
          diagnostic.range,
          {
            triggerKind: vscode.CodeActionTriggerKind.Invoke,
            diagnostics: [diagnostic],
            only: quickFix,
          },
          cancellation.token
        )
      ).finally(() => cancellation.dispose());
      const item = actions?.find(
        (candidate) =>
          candidate.title.includes(expected) &&
          candidate.kind?.value === quickFix.value
      );
      if (!item) {
        return;
      }

      assert.ok(item.command && !item.edit);
      assert.equal(item.diagnostics?.length, 1);
      assert.equal(item.diagnostics[0].code, diagnostic.code);
      assert.ok(item.diagnostics[0].range.isEqual(diagnostic.range));
      assert.equal(item.command.command, apply);
      assert.equal(item.command.arguments?.length, 1);
      assert.equal(typeof item.command.arguments[0], 'string');
      return item.command;
    });
  }

  try {
    const diagnostic = await until('paired tag finding', () =>
      problem('x-crad')
    );
    await host.orchestration.idle();
    await filtering(host, document, diagnostic);
    const external = new vscode.Diagnostic(diagnostic.range, 'Foreign');
    external.source = 'other';
    other.set(document.uri, [external]);
    const tag = await action('x-crad', 'x-card');
    const registered = await execute<vscode.CodeAction[]>(
      'vscode.executeCodeActionProvider',
      document.uri,
      diagnostic.range,
      quickFix.value
    );
    assert.ok(registered.some((item) => item.title === tag.title));
    const original = await action('itemCout', 'itemCount');
    await execute(apply, 'not-issued');
    await execute(apply, {uri: document.uri, newText: 'injected'});
    await execute(apply, ...tag.arguments!, {newText: 'injected'});
    assert.equal(document.getText(), before);
    const changes: vscode.TextDocumentChangeEvent[] = [];
    const listener = vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document === document && event.contentChanges.length) {
        changes.push(event);
      }
    });
    try {
      await run(tag);
    } finally {
      listener.dispose();
    }
    assert.equal(changes.length, 1);
    assert.deepEqual(
      changes[0].contentChanges.map((edit) => edit.text),
      ['x-card', 'x-card']
    );
    assert.equal(document.getText(), before.replaceAll('x-crad', 'x-card'));
    await until(
      'other findings remain',
      () => !problem('x-crad') && problem('value')
    );
    assert.equal(other.get(document.uri)?.[0].message, external.message);
    await restore(document, before);
    await until('restored diagnostic', () => problem('x-crad'));
    await run(tag);
    await run(original);
    assert.equal(document.getText(), before);

    for (const [name, replacement] of [
      ['disabled', '?disabled'],
      ['title', 'class'],
    ]) {
      await run(await action(name, replacement));
      assert.equal(
        document.getText(),
        before.replace(' ' + name + '=', ' ' + replacement + '=')
      );
      await until(
        'corrected binding',
        () => !problem(name) && problem('value')
      );
      await restore(document, before);
    }

    await race(host, document, await action('x-crad', 'x-card'), 'reject');
    await race(
      host,
      document,
      await action('x-crad', 'x-card'),
      'intervening edit'
    );
    const stale = await action('itemCout', 'itemCount');
    const version = document.version;
    await change(component, 'itemCount', 'itemCoat');
    const fresh = await action('itemCout', 'itemCoat');
    assert.equal(version, document.version);
    await run(stale);
    assert.equal(document.getText(), before);
    await run(fresh);
    assert.equal(document.getText(), before.replace('itemCout', 'itemCoat'));
    await restore(document, before);
    await change(component, 'itemCoat', 'itemCount');
    assert.ok(await component.save());
    const closed = await action('itemCout', 'itemCount');
    await execute('workbench.action.closeActiveEditor');
    await until('closed Quick Fix source', () => !findings(document).length);
    document = await open('fixes/view.ts');
    const reconnected = await action('x-crad', 'x-card');
    await run(closed);
    assert.equal(document.getText(), before);
    const connection = host.testing.connection();
    await execute('typescript.native-preview.restart');
    await until(
      'Quick Fix replacement connection',
      () =>
        host.testing.connection() && host.testing.connection() !== connection
    );
    await action('x-crad', 'x-card');
    await run(reconnected);
    assert.equal(document.getText(), before);

    await trigger('onSave');
    await until(
      'save trigger',
      () => host.testing.coordinator().settings.trigger === 'onSave'
    );
    const deferred = await action('x-crad', 'x-card');
    await change(component, 'itemCount', 'itemCoat');
    await until(
      'deferred findings withdrawn',
      () => !findings(document).length
    );
    await run(deferred);
    const actions = await execute<vscode.CodeAction[]>(
      'vscode.executeCodeActionProvider',
      document.uri,
      diagnostic.range,
      quickFix.value
    );
    assert.ok(!actions.some((item) => item.title === tag.title));
    assert.equal(document.getText(), before);
  } finally {
    other.dispose();
    await trigger(undefined);
    await until(
      'restored trigger',
      () => host.testing.coordinator().settings.trigger === 'onType'
    );
    await vscode.window.showTextDocument(component);
    await execute('workbench.action.revertAndCloseActiveEditor');
    await execute('workbench.action.closeAllEditors');
    await host.orchestration.idle();
  }
}
