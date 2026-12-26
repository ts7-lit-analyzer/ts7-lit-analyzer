import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join, sep} from 'node:path';
import type {ExtensionAPI, TypeScriptSDK} from 'typescript/vscode';
import * as vscode from 'vscode';
import {
  checkActiveFile,
  findings,
  until,
  verifySdk,
} from '../../packages/vscode-extension/e2e/providers.js';
import {
  execute,
  type TestHost,
} from '../../packages/vscode-extension/test/helpers/host-api.js';
import type {ManifestProject} from './manifest-states.js';
import {problemLine} from './problem-line.js';

export async function run() {
  assert.ok(process.env.MANIFEST_PROJECTS);
  const projects: ManifestProject[] = JSON.parse(process.env.MANIFEST_PROJECTS);
  assert.equal(vscode.version, '1.140.0');
  assert.deepEqual(
    vscode.workspace.workspaceFolders?.map((folder) => folder.uri.fsPath),
    projects.map((project) => project.app)
  );

  assert.equal(projects.length, 6);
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
    for (const project of projects) {
      await verify(host, project);
    }

    await verifySdk(events, 0);
  } finally {
    subscription.dispose();
  }
}

async function verify(host: TestHost, project: ManifestProject) {
  const {app, source, state, problems, issues} = project;
  const file = join(app, 'view.ts');
  const doc = await vscode.workspace.openTextDocument(file);
  const version = doc.version;
  await vscode.window.showTextDocument(doc);
  assert.equal(doc.fileName, file);
  assert.equal(doc.getText(), source);
  assert.equal(doc.isDirty, false);
  await until(state + ' initial Problems', () => findings(doc).length);
  const count = state === 'manifest-only' ? 1 : 2;
  const result = await checkActiveFile(doc, count, count);
  assert.equal(result.analysisIncomplete, true);
  assert.equal(result.discoveryIncomplete, false);
  await host.orchestration.idle();

  const coordinator = host.testing.coordinator();
  const key = coordinator.associations.get(doc.uri.toString(true));
  const runtime = key && coordinator.runtimes.get(key);
  assert.ok(runtime && !runtime.stale);
  const published = runtime.published.get(file);
  assert.ok(published);
  assert.equal(published.fileName, file);
  const position = (offset: number) => {
    const {line, character} = doc.positionAt(offset);
    return `${line + 1}:${character + 1}`;
  };

  const details = published.issues.map(({fileName, range, code, message}) => {
    assert.equal(fileName ?? published.fileName, file);
    assert.ok(range);
    return `view.ts:${position(range.start)}–${position(range.end)}  issue  ${message}  (${code})`;
  });

  assert.deepEqual(details.sort(), issues.sort(), state);
  const files = vscode.languages
    .getDiagnostics()
    .filter(
      ([uri, diagnostics]) =>
        uri.fsPath.startsWith(app + sep) &&
        diagnostics.some((item) => item.source === 'ts7-lit-analyzer')
    )
    .map(([uri]) => uri.fsPath);

  assert.deepEqual(files, [file], state);
  const actual = findings(doc).map((item) => {
    assert.ok(
      item.severity === vscode.DiagnosticSeverity.Error ||
        item.severity === vscode.DiagnosticSeverity.Warning
    );

    return problemLine(doc, item, '');
  });

  assert.deepEqual(actual.sort(), problems, state);
  await providers(doc, project);
  assert.equal(doc.version, version);
  assert.equal(doc.isDirty, false);
  assert.equal(doc.getText(), source);
}

async function providers(
  doc: vscode.TextDocument,
  {state, dependency, source}: ManifestProject
) {
  const offset = (needle: string) => {
    const start = source.indexOf(needle);
    assert.ok(start >= 0, needle);
    return start;
  };

  await checkCompletions(doc, state, offset);
  await checkBindings(doc, state, offset, join(dependency, 'dist/base.d.ts'));
}

async function checkCompletions(
  doc: vscode.TextDocument,
  state: ManifestProject['state'],
  offset: (needle: string) => number
) {
  const complete = async (
    start: number,
    kind: vscode.CompletionItemKind,
    replacement: string,
    controls?: string[]
  ) => {
    const list = await execute(
      'vscode.executeCompletionItemProvider',
      doc.uri,
      doc.positionAt(start)
    );

    const labels = [];
    for (const item of list.items) {
      const label =
        typeof item.label === 'string' ? item.label : item.label.label;
      const selected = controls
        ? controls.includes(label)
        : item.kind === kind || label === 'compact' || label === 'wide';
      if (selected) {
        assert.equal(item.kind, kind, label);
        assert.equal(item.insertText, label);
        assert.ok(item.range);
        const range =
          item.range instanceof vscode.Range
            ? item.range
            : item.range.replacing;

        assert.equal(doc.offsetAt(range.start), start, label);
        assert.equal(doc.getText(range), replacement, label);
        labels.push(label);
      }
    }

    return labels.sort();
  };

  const kinds = vscode.CompletionItemKind;
  const names = await complete(offset(' ></x-direct>') + 1, kinds.Field, '', [
    'appearance',
    'old-variant',
    'variant',
    'phantom',
  ]);

  const properties = await complete(
    offset('.phantom') + 1,
    kinds.Property,
    'phantom',
    ['variant', 'phantom']
  );

  const choices = await complete(
    offset('"compact"') + 1,
    kinds.EnumMember,
    'compact'
  );

  assert.deepEqual(names, ['appearance'], state);
  assert.deepEqual(properties, ['variant'], state);
  assert.deepEqual(
    choices,
    state === 'manifest-only' ? [] : ['compact', 'wide'],
    state
  );
}

async function checkBindings(
  doc: vscode.TextDocument,
  state: ManifestProject['state'],
  offset: (needle: string) => number,
  base: string
) {
  const declaration = (await readFile(base, 'utf8')).split(/\r?\n/);
  const field = "variant: 'compact' | 'wide';";
  const line = declaration.findIndex((text) => text.trim() === field);
  assert.ok(line >= 0);
  const column = declaration[line].indexOf(field);
  const target = new vscode.Range(line, column, line, column + field.length);
  const selection = new vscode.Range(
    line,
    column,
    line,
    column + 'variant'.length
  );

  for (const name of ['old-variant', 'phantom', 'appearance', 'variant']) {
    const start =
      name === 'variant' || name === 'phantom'
        ? offset('.' + name + '=') + 1
        : offset(name + '=');

    const position = doc.positionAt(start + 1);
    const hovers = await execute(
      'vscode.executeHoverProvider',
      doc.uri,
      position
    );

    const contents = hovers.flatMap((hover) =>
      hover.contents.map((item) =>
        typeof item === 'string' ? item : item.value
      )
    );

    const links = await execute(
      'vscode.executeDefinitionProvider',
      doc.uri,
      position
    );

    if (name === 'old-variant' || name === 'phantom') {
      assert.deepEqual(contents, [], state + ' ' + name);
      assert.deepEqual(links, [], state + ' ' + name);
    } else {
      const union = '"compact" | "wide"';
      assert.equal(contents.length, 1, JSON.stringify(contents));
      const [hover] = contents;
      if (state === 'absent' || state === 'malformed') {
        assert.ok(!hover.includes('Display mode'), state + ' ' + hover);
      }

      if (name === 'variant') {
        assert.ok(hover.includes('(property) .variant: ' + union), hover);
        if (
          state === 'complete' ||
          state === 'partial' ||
          state === 'manifest-only'
        ) {
          assert.ok(hover.includes('Display mode'), state + ' ' + hover);
        }
      } else if (state === 'manifest-only') {
        assert.ok(hover.includes('(attribute) appearance'), hover);
        assert.ok(!hover.includes('appearance:'), hover);
        assert.ok(hover.includes('Property .variant: ' + union), hover);
      } else {
        assert.ok(hover.includes('(attribute) appearance: ' + union), hover);
      }

      assert.ok(!hover.includes('never'), hover);
      assert.equal(links.length, 1, state);
      const [link] = links;
      assert.equal(link.targetUri.fsPath, base);
      assert.ok(
        link.originSelectionRange?.isEqual(
          new vscode.Range(
            doc.positionAt(start),
            doc.positionAt(start + name.length)
          )
        )
      );

      assert.ok(link.targetSelectionRange?.isEqual(selection), state);
      assert.ok(link.targetRange.isEqual(target), state);
    }
  }
}
