import assert from 'node:assert/strict';
import type {ExtensionAPI, TypeScriptSDK} from 'typescript/vscode';
import * as vscode from 'vscode';
import {execute, type TestHost} from '../test/helpers/host-api.js';
import {change, open, until, verifySdk} from './providers.js';

function lines(ranges: readonly vscode.FoldingRange[] | undefined) {
  return ranges?.map(({start, end}) => [start, end]);
}

async function combined(doc: vscode.TextDocument) {
  return lines(
    await execute<vscode.FoldingRange[]>(
      'vscode.executeFoldingRangeProvider',
      doc.uri
    )
  );
}

async function verifyFolding(host: TestHost, ordinary: vscode.TextDocument) {
  const coordinator = host.testing.coordinator();
  const {folding} = coordinator.host.output;
  const [runtime] = coordinator.runtimes.values();
  assert.ok(runtime?.serverProject);
  const {templates} = runtime.serverProject;
  const analyze = templates.analyzeFiles;
  const gate = Promise.withResolvers<void>();
  const token = new vscode.CancellationTokenSource();
  const read = (doc: vscode.TextDocument) =>
    lines(folding.provideFoldingRanges(doc, {}, token.token));
  const notifications: boolean[] = [];
  let document: vscode.TextDocument | undefined;
  const events = folding.onDidChangeFoldingRanges(() => {
    if (document) {
      notifications.push(!!read(document));
    }
  });

  let batches = 0;
  templates.analyzeFiles = async function (...args) {
    batches++;
    await gate.promise;
    return analyze.apply(this, args);
  };

  try {
    assert.equal(read(ordinary), undefined);
    assert.deepEqual(await combined(ordinary), [[0, 1]]);
    const config = await vscode.workspace.openTextDocument(
      vscode.Uri.joinPath(ordinary.uri, '..', 'tsconfig.json')
    );
    assert.equal(read(config), undefined);

    const doc = await open('response.ts');
    document = doc;
    await until('first batch with markup', () => batches);
    assert.equal(read(doc), undefined);
    assert.equal(notifications.length, 0);

    gate.resolve();
    await until('first folding notification', () =>
      notifications.includes(true)
    );

    const expected = [
      [3, 13],
      [5, 12],
      [6, 11],
      [8, 9],
      [17, 23],
      [18, 20],
    ];
    assert.deepEqual(read(doc), expected);
    const native = await combined(doc);
    assert.ok(native);
    const shared = native.filter(([line]) => line === 17);
    assert.equal(shared.length, 1);
    assert.ok([23, 24].includes(shared[0]![1]!));
    for (const [start, end] of [[1, 15], [2, 14], ...expected]) {
      if (start !== 17) {
        assert.ok(
          native.some(([a, b]) => a === start && b === end),
          JSON.stringify(native)
        );
      }
    }

    notifications.length = 0;
    await change(doc, 'nested', 'one');
    await change(doc, 'one', 'one\ntwo');
    await until(
      'updated folding notification',
      () => notifications.at(-1) && read(doc)?.[3]?.[1] === 10
    );
    assert.equal(notifications[0], false);
    assert.deepEqual(read(doc)?.[0], [3, 14]);
    assert.ok(
      (await combined(doc))?.some(([start, end]) => start === 8 && end === 10)
    );

    // Exceed the core feature cache without promoting an older tab.
    const siblings: vscode.TextDocument[] = [];
    for (let index = 0; index < 16; index++) {
      siblings.push(await open('sibling-' + index + '.ts'));
    }

    await until(
      'all markup consumers accepted',
      () => runtime.published.size === 18 && read(doc)
    );

    await host.orchestration.idle();
    const accepted = runtime.acceptedRun;
    const before = batches;
    const beforeEvents = notifications.length;
    for (const sibling of siblings) {
      assert.deepEqual(read(sibling), [[2, 3]]);
      assert.deepEqual(read(doc)?.[3], [8, 10]);
    }

    await host.orchestration.idle();
    assert.equal(runtime.acceptedRun, accepted);
    assert.equal(batches, before);
    assert.equal(notifications.length, beforeEvents);

    const last = siblings.at(-1)!;
    assert.equal(vscode.window.activeTextEditor?.document, last);
    await execute('workbench.action.closeActiveEditor');
    await until(
      'closed tab withdrawn',
      () => !runtime.openFiles.has(last.uri.toString(true))
    );
    assert.equal(read(last), undefined);
    await until('remaining tabs refreshed', () => read(doc));
    token.cancel();
    assert.equal(read(doc), undefined);
  } finally {
    events.dispose();
    token.dispose();
    gate.resolve();
    templates.analyzeFiles = analyze;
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
  try {
    const extension = vscode.extensions.getExtension<TestHost>(
      'ts7-lit-analyzer.ts7-lit-extension'
    );
    assert.ok(extension);
    const host = await extension.activate();
    const ordinary = await open('shared.ts');
    await verifySdk(events, 0);
    await until('first accepted file', () =>
      host.orchestration.snapshot().runtimes.some((runtime) => !runtime.stale)
    );
    await verifyFolding(host, ordinary);
    console.log(
      'Verified native and Lit folding, notifications and passive requests across 18 consumers'
    );
  } finally {
    subscription.dispose();
  }
}
