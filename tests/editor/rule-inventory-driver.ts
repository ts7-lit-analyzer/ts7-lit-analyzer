import assert from 'node:assert/strict';
import {join} from 'node:path';
import type {ExtensionAPI, TypeScriptSDK} from 'typescript/vscode';
import * as vscode from 'vscode';
import {
  checkActiveFile,
  findings,
  open,
  until,
  verifySdk,
} from '../../packages/vscode-extension/e2e/providers.js';
import type {TestHost} from '../../packages/vscode-extension/test/helpers/host-api.js';
import {coverage, lines, selection} from '../scenarios/rule-inventory.js';
import {problemLine} from './problem-line.js';

export async function run() {
  assert.equal(vscode.version, '1.140.0');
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
    await verifySelection(events);
    await verifySdk(events, 0);
  } finally {
    subscription.dispose();
  }
}

async function verifySelection(events: TypeScriptSDK[]) {
  const workspace = process.env.INVENTORY_ROOT;
  assert.ok(workspace);
  const extension = vscode.extensions.getExtension<TestHost>(
    'ts7-lit-analyzer.ts7-lit-extension'
  );

  assert.ok(extension);
  const host = await extension.activate();
  const documents = new Map<string, vscode.TextDocument>();
  const versions = new Map<string, number>();

  for (const {fileName, diagnostics} of selection) {
    const doc = await open(fileName);
    if (documents.size === 0) {
      await verifySdk(events, 0);
    }

    assert.equal(doc.fileName, join(workspace, fileName));
    documents.set(doc.uri.toString(), doc);
    versions.set(fileName, doc.version);

    await until(
      'initial Lit Problems for ' + fileName,
      () => findings(doc).length > 0
    );

    const errors = diagnostics.filter((d) => d.severity === 'error').length;
    const result = await checkActiveFile(
      doc,
      errors,
      diagnostics.length - errors
    );

    assert.equal(result.analysisIncomplete, fileName === coverage.fileName);
    assert.equal(result.discoveryIncomplete, false);
  }

  await host.orchestration.idle();
  const {documents: tracked, runtimes} = host.orchestration.snapshot();
  const coordinator = host.testing.coordinator();

  for (const {fileName, text} of selection) {
    const doc = documents.get(
      vscode.Uri.file(join(workspace, fileName)).toString()
    );

    assert.ok(doc && !doc.isClosed && !doc.isDirty);
    assert.equal(doc.getText(), text);
    assert.equal(doc.version, versions.get(fileName));

    const current = tracked.find(({uri}) => uri === doc.uri.toString(true));
    assert.equal(current?.version, doc.version);
    const runtime = runtimes.find(({key}) => key === current?.projectKey);
    assert.ok(runtime && !runtime.stale && runtime.kind === 'configured');
    assert.equal(runtime.acceptedRevision, runtime.revision);

    const published = coordinator.runtimes.get(runtime.key)?.published;
    assert.deepEqual(
      published?.get(doc.fileName)?.issues,
      fileName === coverage.fileName
        ? [{...coverage, fileName: doc.fileName}]
        : []
    );
  }

  const problems: string[] = [];
  for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
    for (const diagnostic of diagnostics) {
      if (diagnostic.source === 'ts7-lit-analyzer') {
        const document = documents.get(uri.toString());
        assert.ok(document, 'Unexpected Lit Problem in ' + uri.toString());
        assert.ok(
          diagnostic.severity === vscode.DiagnosticSeverity.Error ||
            diagnostic.severity === vscode.DiagnosticSeverity.Warning
        );

        problems.push(problemLine(document, diagnostic, ''));
      }
    }
  }

  assert.deepEqual(problems.sort(), lines.toSorted());
}
