import assert from 'node:assert/strict';
import {join} from 'node:path';
import type {ExtensionAPI, TypeScriptSDK} from 'typescript/vscode';
import * as vscode from 'vscode';
import {
  change,
  checkActiveFile,
  findings,
  open,
  until,
  verifySdk,
} from '../../packages/vscode-extension/e2e/providers.js';
import type {TestHost} from '../../packages/vscode-extension/test/helpers/host-api.js';
import {coverage, lines, selection} from '../scenarios/rule-inventory.js';
import {
  badWrite,
  accessorExample,
  accessorProblem,
  readonlyExample,
  countProblem,
} from '../scenarios/readonly-bindings.js';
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

    assert.equal(
      result.analysisIncomplete,
      fileName === coverage.fileName,
      'analysis for ' + fileName
    );
    // The program still contains an unresolved import in the factory's .d.ts.
    assert.equal(
      result.discoveryIncomplete,
      versions.has('element.ts'),
      'discovery for ' + fileName
    );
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
  await verifyReadonly(host);
}

async function verifyReadonly(host: TestHost) {
  const {logger} = host.testing;
  const original = logger.normal;
  const codes = new Set<string>();
  logger.normal = function (event, fields) {
    if (
      event === 'analysis.incomplete' &&
      typeof fields?.code === 'string' &&
      fields.count === 1
    )
      codes.add(fields.code);
    original.call(this, event, fields);
  };
  try {
    const doc = await open('readonly.ts');
    assert.equal(doc.getText(), readonlyExample);
    await until(
      'incompatible writable property',
      () => findings(doc).length === 1
    );
    assert.equal((await checkActiveFile(doc, 1)).analysisIncomplete, true);
    await host.orchestration.idle();
    assert.deepEqual(
      findings(doc).map((item) => problemLine(doc, item, '')),
      [countProblem]
    );
    assert.ok(codes.has('binding-type-unavailable'));
    assert.ok(codes.has('attribute-conversion-unavailable'));
    await change(doc, badWrite, '');
    assert.ok(await doc.save());
    assert.equal((await checkActiveFile(doc, 0)).analysisIncomplete, true);
    await host.orchestration.idle();
    assert.deepEqual(findings(doc), []);
    const runtime = Array.from(
      host.testing.coordinator().runtimes.values()
    ).find((item) => item.published.has(doc.fileName));
    const result = runtime?.published.get(doc.fileName);
    assert.deepEqual(
      result?.issues.map((issue) => issue.code),
      ['binding-type-unavailable', 'attribute-conversion-unavailable']
    );
    const accessor = await open('accessor.ts');
    assert.equal(accessor.getText(), accessorExample);
    await until(
      'invalid converted accessor alias',
      () => findings(accessor).length === 1
    );
    assert.equal(
      (await checkActiveFile(accessor, 1)).analysisIncomplete,
      false
    );
    await host.orchestration.idle();
    assert.deepEqual(
      findings(accessor).map((item) => problemLine(accessor, item, '')),
      [accessorProblem]
    );
  } finally {
    logger.normal = original;
  }
}
