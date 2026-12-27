import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import * as vscode from 'vscode';
import {
  change,
  completionLabel,
  findings,
  open,
  replacementRange,
  until,
} from '../../packages/vscode-extension/e2e/providers.js';
import {problemLine} from './problem-line.js';
import {waitForWorkspaceWatcher} from './workspace-watcher.js';
import type {TestHost} from '../../packages/vscode-extension/test/helpers/host-api.js';
import type {ProjectRuntime} from '../../packages/vscode-extension/src/host/project-runtime.js';

const workspace = process.env.REFERENCE_WORKSPACE;
const apps = ['catalog', 'offers', 'playground'];

function fresh(app: string, file = 'src/main.ts') {
  assert.ok(workspace);
  assert.ok(process.env.REFERENCE_NODE);
  const cli = join(
    import.meta.dirname,
    '../../packages/analyzer-cli/dist/bin.js'
  );
  const result = spawnSync(
    process.env.REFERENCE_NODE,
    [cli, '--format', 'list', '--no-color', file],
    {cwd: join(workspace, 'apps', app), encoding: 'utf8'}
  );
  assert.ifError(result.error);
  assert.ok(result.status === 0 || result.status === 1, result.stderr);
  return result.stdout
    .split(/\r?\n/)
    .filter((line) => /  (error|warning)  /.test(line));
}

function freshCoverage(app: string, file: string, status = 1) {
  assert.ok(workspace);
  assert.ok(process.env.REFERENCE_NODE);
  const cli = join(
    import.meta.dirname,
    '../../packages/analyzer-cli/dist/bin.js'
  );
  const result = spawnSync(
    process.env.REFERENCE_NODE,
    [cli, '--format', 'list', '--no-color', '--fail-on-incomplete', file],
    {cwd: join(workspace, 'apps', app), encoding: 'utf8'}
  );
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr);
  return result.stdout
    .split(/\r?\n/)
    .filter((line) => line.includes('  issue  '));
}

async function verifyDirectiveCoverage(host: TestHost) {
  const logger = host.testing.logger;
  const verbose = logger.verbose;
  const issues = new Map<string, number>();
  logger.verbose = function (event, fields) {
    if (
      event === 'analysis.incomplete.details' &&
      Array.isArray(fields?.issues)
    ) {
      const matching = fields.issues.filter((issue) =>
        issue.file?.endsWith('/examples/directives.ts')
      );
      if (matching.length && typeof fields.code === 'string') {
        issues.set(fields.code, matching.length);
      }
    }
    return verbose.call(this, event, fields);
  };
  try {
    const doc = await open('apps/playground/examples/directives.ts');
    await until('directive coverage in Output', () => issues.size >= 2);
    await host.orchestration.idle();
    assert.deepEqual(findings(doc), []);
    assert.deepEqual(Object.fromEntries(issues), {
      'unsupported-lit-binding-value': 1,
      'binding-type-unavailable': 2,
    });
  } finally {
    logger.verbose = verbose;
  }
}

async function verifyNativeAttributes(host: TestHost) {
  const file = 'native-attributes.ts';
  const expected = fresh('playground/examples', file);
  assert.equal(expected.length, 1);
  const coverage: unknown[] = [];
  const logger = host.testing.logger;
  const verbose = logger.verbose;
  logger.verbose = function (event, fields) {
    if (
      event === 'analysis.incomplete.details' &&
      Array.isArray(fields?.issues)
    ) {
      for (const issue of fields.issues) {
        if (issue.file?.endsWith('/' + file)) {
          coverage.push({code: fields.code, range: issue.range});
        }
      }
    }

    return verbose.call(this, event, fields);
  };

  try {
    const doc = await open('apps/playground/examples/' + file);
    await until(
      'native attribute warning and coverage',
      () => findings(doc).length === 1 && coverage.length > 0
    );
    await host.orchestration.idle();
    assert.deepEqual(
      findings(doc).map((item) => problemLine(doc, item, '')),
      expected
    );
    const start = doc.getText().indexOf('datetim=');
    assert.deepEqual(coverage, [
      {
        code: 'unknown-template-member',
        range: {start, end: start + 'datetim'.length},
      },
    ]);

    for (const name of ['datetime', 'srcset']) {
      const position = doc.positionAt(doc.getText().indexOf(name + '=') + 2);
      const list = await vscode.commands.executeCommand<vscode.CompletionList>(
        'vscode.executeCompletionItemProvider',
        doc.uri,
        position
      );
      const matches = list.items.filter(
        (item) =>
          item.kind === vscode.CompletionItemKind.Field &&
          completionLabel(item) === name
      );
      assert.equal(matches.length, 1, name);
      assert.ok(matches[0].documentation);
      const range = replacementRange(matches[0]);
      assert.equal(doc.getText(range), name);

      const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
        'vscode.executeHoverProvider',
        doc.uri,
        position
      );
      const attributes = hovers.filter((hover) =>
        hover.contents.some(
          (content) =>
            typeof content !== 'string' &&
            content.value.includes(`(attribute) ${name}: string`)
        )
      );
      assert.equal(attributes.length, 1, name);
      assert.ok(attributes[0].range?.isEqual(range));
    }
  } finally {
    logger.verbose = verbose;
  }
}

async function verifyExamples(host: TestHost) {
  const project = 'playground/examples';
  let verifyDataPresence: (() => void) | undefined;
  for (const [file, count] of [
    ['bindings.ts', 5],
    ['cases.ts', 8],
    ['data-presence.ts', 4],
    ['listeners.ts', 1],
    ['tuple-properties.ts', 1],
    ['property-options.ts', 4],
  ] as const) {
    const expected = fresh(project, file).sort();
    assert.equal(expected.length, count, file);
    const doc = await open('apps/' + project + '/' + file);
    await until(
      'saved findings for ' + file,
      () => findings(doc).length === count
    );
    await host.orchestration.idle();
    const verifySavedFindings = () => {
      assert.deepEqual(
        findings(doc)
          .map((item) => problemLine(doc, item, ''))
          .sort(),
        expected,
        file
      );
    };

    verifySavedFindings();
    if (file === 'data-presence.ts') {
      verifyDataPresence = verifySavedFindings;
    }

    if (file === 'tuple-properties.ts') {
      const [problem] = findings(doc);
      assert.ok(problem);
      assert.equal(problem.code, 'no-incompatible-property-type');
      assert.equal(problem.severity, vscode.DiagnosticSeverity.Error);
      assert.equal(problem.range.start.line, 9);
      assert.equal(doc.getText(problem.range), 'Array');
    }

    if (file === 'listeners.ts') {
      await verifyListenerEdit(host, doc, expected);
    }

    if (file === 'bindings.ts') {
      const offset = doc.getText().indexOf('.quantity=');
      assert.ok(offset >= 0);
      const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
        'vscode.executeHoverProvider',
        doc.uri,
        doc.positionAt(offset + 2)
      );
      const descriptions = hovers.flatMap((hover) =>
        hover.contents.map((content) =>
          typeof content === 'string' ? content : content.value
        )
      );
      // #100 tracks the getter type currently shown for a write binding.
      assert.ok(
        descriptions.some((value) => value.includes('.quantity: number\n')),
        JSON.stringify(descriptions)
      );

      const aliasOffset = doc.getText().indexOf('amount=') + 1;
      const aliasPosition = doc.positionAt(aliasOffset);
      const aliasHovers = await vscode.commands.executeCommand<vscode.Hover[]>(
        'vscode.executeHoverProvider',
        doc.uri,
        aliasPosition
      );
      assert.ok(
        aliasHovers.some((hover) =>
          hover.contents.some(
            (content) =>
              typeof content !== 'string' &&
              content.value.includes('amount: number')
          )
        )
      );
      const links = await vscode.commands.executeCommand<
        vscode.DefinitionLink[]
      >('vscode.executeDefinitionProvider', doc.uri, aliasPosition);
      assert.ok(links[0]?.originSelectionRange);
      assert.equal(doc.getText(links[0].originSelectionRange), 'amount');
      const target = await vscode.workspace.openTextDocument(
        links[0].targetUri
      );
      assert.equal(target.getText(links[0].targetSelectionRange), 'quantity');

      await verifyIconEdits(host, doc, expected);
      await verifyListDefault(host, doc, expected);
    }
  }

  await verifyEventEvidence(host);
  assert.ok(verifyDataPresence);
  return verifyDataPresence;
}

async function verifyIconEdits(
  host: TestHost,
  doc: vscode.TextDocument,
  saved: string[]
) {
  const valid = "<my-header .leftIcons=${['back']}";
  const typo = valid.replace('back', 'typo');
  const icons = "('back' | 'search')[]";
  const narrow = "'search'[]";
  const report = () =>
    findings(doc)
      .map((item) => problemLine(doc, item, ''))
      .sort();

  for (const [before, after, target] of [
    [valid, typo, '("back" | "search")[]'],
    [typo, valid, undefined],
    [icons, narrow, '"search"[]'],
    [narrow, icons, undefined],
  ] as const) {
    const expected = target
      ? [
          ...saved,
          `bindings.ts:51:41–51:50  error  Type 'string[]' is not assignable to '${target}'.  (no-incompatible-type-binding)`,
        ].sort()
      : saved;
    await change(doc, before, after);
    await until(
      'current inline icon findings',
      () => findings(doc).length === expected.length
    );
    await host.orchestration.idle();
    assert.ok(doc.isDirty);
    assert.deepEqual(report(), expected);
    assert.ok(await doc.save());
    await host.orchestration.idle();
    assert.deepEqual(
      fresh('playground/examples', 'bindings.ts').sort(),
      expected
    );
    assert.deepEqual(report(), expected);
  }
}

async function verifyListDefault(
  host: TestHost,
  doc: vscode.TextDocument,
  saved: string[]
) {
  const numeric = [
    ...saved.filter((line) => !/^bindings\.ts:(38|40):/.test(line)),
    "bindings.ts:37:18–37:23  error  Type 'string[]' is not assignable to 'number[]'.  (no-incompatible-type-binding)",
    "bindings.ts:37:34–37:42  error  Type '() => string[]' is not assignable to '() => number[]'.  (no-incompatible-type-binding)",
    "bindings.ts:39:18–39:27  error  Type 'string[]' is not assignable to 'number[]'.  (no-incompatible-type-binding)",
  ].sort();

  const report = () =>
    findings(doc)
      .map((item) => problemLine(doc, item, ''))
      .sort();

  for (const [before, after, expected] of [
    ['string', 'number', numeric],
    ['number', 'string', saved],
  ] as const) {
    await change(
      doc,
      `ProductList<T = ${before}>`,
      `ProductList<T = ${after}>`
    );
    await until(`list default ${after}`, () =>
      report().some((line) => line.includes(`assignable to '() => ${after}[]'`))
    );
    await host.orchestration.idle();
    assert.ok(doc.isDirty);
    assert.deepEqual(report(), expected);

    assert.ok(await doc.save());
    await host.orchestration.idle();
    assert.deepEqual(
      fresh('playground/examples', 'bindings.ts').sort(),
      expected
    );
    assert.deepEqual(report(), expected);
  }
}

async function verifyEventEvidence(host: TestHost) {
  const logger = host.testing.logger;
  const verbose = logger.verbose;
  const coverage: number[] = [];
  logger.verbose = function (event, fields) {
    if (
      event === 'analysis.incomplete.details' &&
      fields?.code === 'binding-type-unavailable' &&
      Array.isArray(fields.issues)
    ) {
      const matching = fields.issues.filter((issue) =>
        issue.file?.endsWith('/event-evidence.ts')
      );
      if (matching.length) coverage.push(matching.length);
    }
    return verbose.call(this, event, fields);
  };

  let declaration: vscode.TextDocument | undefined;
  try {
    const project = 'playground/examples';
    const saved = fresh(project, 'event-evidence.ts').sort();
    const savedCoverage = freshCoverage(project, 'event-evidence.ts');
    assert.equal(saved.length, 1);
    assert.equal(savedCoverage.length, 1);
    assert.ok(savedCoverage[0]?.includes("Event name evidence for 'unknown'"));

    const consumer = await open('apps/playground/examples/event-evidence.ts');
    const report = () =>
      findings(consumer)
        .map((item) => problemLine(consumer, item, ''))
        .sort();
    const text = consumer.getText();
    const version = consumer.version;
    await until(
      'initial component event diagnostics and incomplete coverage',
      () => report().length === 1 && coverage.length > 0
    );
    await host.orchestration.idle();
    assert.deepEqual(report(), saved);
    assert.deepEqual(coverage, [1]);

    declaration = await open(
      'apps/playground/examples/event-components.ts',
      vscode.ViewColumn.Two
    );
    await host.orchestration.idle();
    await change(declaration, '@fires current', '@fires updated');
    await until('edited component event diagnostics', () => {
      const current = report();
      return (
        current.length === 2 &&
        current.some(
          (line) =>
            line.includes('current') && line.includes('no-unknown-event')
        )
      );
    });
    await host.orchestration.idle();
    assert.ok(declaration.isDirty);
    assert.equal(consumer.getText(), text);
    assert.equal(consumer.version, version);
    assert.deepEqual(fresh(project, 'event-evidence.ts'), saved);
    assert.deepEqual(coverage, [1]);

    assert.ok(await declaration.save());
    await host.orchestration.idle();
    const changed = fresh(project, 'event-evidence.ts').sort();
    assert.equal(changed.length, 2);
    assert.deepEqual(report(), changed);
    assert.deepEqual(
      freshCoverage(project, 'event-evidence.ts'),
      savedCoverage
    );
    assert.equal(consumer.getText(), text);
    assert.equal(consumer.version, version);

    await change(declaration, '@fires updated', '@fires current');
    await until('restored component event diagnostics', () => {
      return report().length === 1;
    });
    await host.orchestration.idle();
    assert.deepEqual(report(), saved);
    assert.deepEqual(coverage, [1]);
    assert.equal(consumer.getText(), text);
    assert.equal(consumer.version, version);

    assert.ok(await declaration.save());
    await host.orchestration.idle();
    assert.deepEqual(fresh(project, 'event-evidence.ts'), saved);
    assert.deepEqual(
      freshCoverage(project, 'event-evidence.ts'),
      savedCoverage
    );
    assert.deepEqual(report(), saved);
  } finally {
    logger.verbose = verbose;
    if (declaration?.getText().includes('@fires updated')) {
      await change(declaration, '@fires updated', '@fires current');
    }
    if (declaration?.isDirty) await declaration.save();
  }
}

async function verifyListenerEdit(
  host: TestHost,
  doc: vscode.TextDocument,
  saved: string[]
) {
  const report = () =>
    findings(doc)
      .map((item) => problemLine(doc, item, ''))
      .sort();

  await change(doc, 'handler: Function', 'handler: number');
  await until('numeric handler error', () => findings(doc).length === 2);
  await host.orchestration.idle();
  assert.ok(doc.isDirty);
  assert.deepEqual(
    report(),
    [
      ...saved,
      "listeners.ts:8:17–8:22  error  Event listener type 'number' is not callable and has no callable handleEvent.  (no-noncallable-event-binding)",
    ].sort()
  );

  await change(doc, 'handler: number', 'handler: Function');
  await until('repaired Function listener', () => findings(doc).length === 1);
  await host.orchestration.idle();
  assert.deepEqual(report(), saved);

  await change(doc, '@click=${listener}', '@input=${listener}');
  await host.orchestration.idle();
  const inputOffset = doc.getText().indexOf('@input') + 1;
  const inputHovers = await vscode.commands.executeCommand<vscode.Hover[]>(
    'vscode.executeHoverProvider',
    doc.uri,
    doc.positionAt(inputOffset)
  );
  const inputDescriptions = inputHovers.flatMap((hover) =>
    hover.contents.map((content) =>
      typeof content === 'string' ? content : content.value
    )
  );
  assert.ok(
    inputDescriptions.some((content) =>
      content.includes('(event) @input: InputEvent')
    ),
    JSON.stringify(inputDescriptions)
  );
  await change(doc, '@input=${listener}', '@click=${listener}');
  await host.orchestration.idle();
  assert.deepEqual(report(), saved);
}

async function verifyRenderingEdits(host: TestHost) {
  const project = 'playground/examples';
  const file = 'rendering.ts';
  const doc = await open('apps/' + project + '/' + file);
  const coordinator = host.testing.coordinator();
  const runtime = await until('saved rendering helpers', () => {
    const key = coordinator.associations.get(doc.uri.toString(true));
    const current = key ? coordinator.runtimes.get(key) : undefined;
    return current?.published.has(doc.fileName) ? current : undefined;
  });
  const issues = () => runtime.published.get(doc.fileName)?.issues;
  const original = doc.getText();
  const known = original.replace(
    'const view',
    'html`<input .value=${42}>`;\nconst view'
  );
  const call = "until(Promise.resolve(view), 'Loading')";
  const uncertain = "until(Promise.resolve(view as unknown), 'Loading')";
  const repeated = 'repeat([1], () => view as unknown)';
  const changed = [
    known.replace(call, uncertain),
    "import {repeat} from 'lit/directives/repeat.js';",
    'html`<div title=${cache(view)}>${' + repeated + '}</div>`;',
  ].join('\n');
  const gaps = [uncertain, repeated].map((expression) => {
    const start = changed.indexOf(expression);
    assert.ok(start >= 0);
    return {
      code: 'binding-type-unavailable',
      range: {start, end: start + expression.length},
    };
  });
  assert.deepEqual(issues(), []);
  assert.deepEqual(findings(doc), []);

  for (const text of [known, changed, known, original]) {
    const previous = runtime.acceptedRevision;
    await change(doc, doc.getText(), text);
    await until(
      'current rendering helper coverage',
      () =>
        runtime.acceptedRevision > previous &&
        !runtime.stale &&
        runtime.published.get(doc.fileName)?.sourceLength === text.length
    );
    await host.orchestration.idle();
    assert.deepEqual(
      issues()?.map(({code, range}) => ({code, range})),
      text === changed ? gaps : []
    );
    const problems = findings(doc).map((item) => problemLine(doc, item, ''));
    assert.equal(
      problems.length,
      text === original ? 0 : text === changed ? 2 : 1
    );
    if (text !== original) {
      assert.match(problems[0], /:7:14–7:19 .*no-incompatible-type-binding/);
    }
    if (text === changed) {
      assert.match(problems[1], /no-invalid-directive-binding/);
    }

    if (doc.isDirty) {
      assert.ok(await doc.save());
      await host.orchestration.idle();
    }

    assert.deepEqual(fresh(project, file), problems);
    if (text !== original) {
      assert.equal(
        freshCoverage(project, file).length,
        text === changed ? gaps.length : 0
      );
    }
  }
}

async function verifyConditionalEdit(
  host: TestHost,
  catalog: vscode.TextDocument,
  runtime: ProjectRuntime,
  saved: string[]
) {
  const currentIssues = () => runtime.published.get(catalog.fileName)?.issues;
  const inline =
    'when(selected, () => html`<p>Selected: ${selected?.name}</p>`)';
  const uncertain = inline.slice(0, -1) + ', () => undefined as unknown)';
  const start = catalog.getText().indexOf(inline);
  assert.ok(start >= 0);
  assert.deepEqual(currentIssues(), []);
  assert.deepEqual(freshCoverage('catalog', 'src/main.ts', 0), []);

  for (const [before, after] of [
    [inline, uncertain],
    [uncertain, inline],
  ]) {
    const previous = runtime.acceptedRevision;
    await change(catalog, before, after);
    await until(
      'current Catalog conditional coverage',
      () =>
        runtime.acceptedRevision > previous &&
        !runtime.stale &&
        runtime.published.get(catalog.fileName)?.sourceLength ===
          catalog.getText().length
    );
    await host.orchestration.idle();
    assert.deepEqual(
      findings(catalog).map((item) => problemLine(catalog, item)),
      saved
    );
    assert.deepEqual(
      currentIssues()?.map(({code, range}) => ({code, range})),
      after === uncertain
        ? [
            {
              code: 'binding-type-unavailable',
              range: {start, end: start + after.length},
            },
          ]
        : []
    );
    assert.equal(
      runtime.coverage?.analysis
        .get('binding-type-unavailable')
        ?.owners.has(catalog.fileName) ?? false,
      after === uncertain
    );
  }

  if (catalog.isDirty) {
    assert.ok(await catalog.save());
    await host.orchestration.idle();
  }

  assert.deepEqual(fresh('catalog'), saved);
  assert.deepEqual(currentIssues(), []);
}

export async function run() {
  assert.ok(workspace);
  const extension = vscode.extensions.getExtension<TestHost>(
    'ts7-lit-analyzer.ts7-lit-extension'
  );
  assert.ok(extension);
  const host = await extension.activate();
  await verifyDirectiveCoverage(host);
  await verifyNativeAttributes(host);
  await verifyRenderingEdits(host);
  const verifyDataPresence = await verifyExamples(host);
  const docs: vscode.TextDocument[] = [];
  for (const app of apps) docs.push(await open('apps/' + app + '/src/main.ts'));
  const report = () =>
    docs.map((doc) => findings(doc).map((item) => problemLine(doc, item)));
  await host.orchestration.idle();
  const initial = apps.map((app) => fresh(app));
  assert.deepEqual(
    initial.map((items) => items.length),
    [0, 0, 0]
  );
  const coordinator = host.testing.coordinator();
  await until('current saved shop analyses', () =>
    docs.every((doc) => {
      const key = coordinator.associations.get(doc.uri.toString(true));
      const runtime = key && coordinator.runtimes.get(key);
      return runtime && !runtime.stale && runtime.published.has(doc.fileName);
    })
  );
  await host.orchestration.idle();
  assert.deepEqual(report(), initial);
  const runtimes = docs.map((doc) => {
    const key = coordinator.associations.get(doc.uri.toString(true));
    assert.ok(key);
    const runtime = coordinator.runtimes.get(key);
    assert.ok(runtime);
    return runtime;
  });
  const watches = coordinator.server.watches;
  assert.ok(watches);
  assert.equal(new Set(runtimes).size, 3);

  await verifyConditionalEdit(host, docs[0], runtimes[0], initial[0]);
  assert.deepEqual(report(), initial);

  const file = join(workspace, 'packages/components/src/product-card.ts');
  await waitForWorkspaceWatcher(dirname(file));
  await host.orchestration.idle();
  const source = await readFile(file, 'utf8');
  const writeCard = async (text: string) => {
    await vscode.workspace.fs.writeFile(
      vscode.Uri.file(file),
      Buffer.from(text)
    );
    watches['send'](file, false, dirname(file));
    watches['send'](file, false);
  };
  // Establish the closed file before measuring the edit, as in the counter replay.
  // Some watchers report first observation as a workspace-wide creation.
  const consumers = runtimes.slice(0, 2);
  const baselines = consumers.map((runtime) => runtime.acceptedRevision);
  await writeCard(source + '\n');
  await until('established card observation', () =>
    consumers.every(
      (runtime, i) => runtime.acceptedRevision > baselines[i] && !runtime.stale
    )
  );
  await host.orchestration.idle();
  assert.deepEqual(report(), initial);
  verifyDataPresence();
  const control = runtimes[2];
  const revision = control.revision;
  const versions = docs.map((doc) => doc.version);
  const changed = source.replace('GenericCard<Product>', 'GenericCard<string>');
  assert.notEqual(changed, source);
  const checks: string[] = [];
  const logger = host.testing.logger;
  const debug = logger.debug;
  logger.debug = function (event, fields) {
    if (event === 'work.analysis' && Array.isArray(fields?.checked)) {
      checks.push(
        ...fields.checked.filter(
          (value): value is string => typeof value === 'string'
        )
      );
    }
    return debug.call(this, event, fields);
  };
  try {
    const previous = consumers.map((runtime) => runtime.acceptedRevision);
    await writeCard(changed);
    // Let both editor projects publish before the synchronous CLI processes
    // occupy the extension host's event loop.
    await until('both consumers accepted the card edit', () =>
      consumers.every(
        (runtime, i) => runtime.acceptedRevision > previous[i] && !runtime.stale
      )
    );
    await host.orchestration.idle();
    const expected = apps.map((app) => fresh(app));
    assert.deepEqual(
      expected.map((items) => items.length),
      [1, 1, 0]
    );
    assert.deepEqual(expected[2], initial[2]);
    await until(
      'saved shared card diagnostics',
      () => JSON.stringify(report()) === JSON.stringify(expected)
    );
    await host.orchestration.idle();
    verifyDataPresence();
    assert.deepEqual(
      docs.map((doc) => doc.version),
      versions
    );
    assert.equal(control.revision, revision);
    assert.ok(!checks.includes(docs[2].fileName));
    for (const doc of docs.slice(0, 2))
      assert.ok(checks.includes(doc.fileName));
    console.log(
      'Verified both shared card consumers against the CLI and unchanged Playground'
    );
  } catch (error) {
    console.log('Shop findings', JSON.stringify(report()), checks);
    console.log(
      'Shop host state',
      JSON.stringify(host.orchestration.snapshot())
    );
    throw error;
  } finally {
    logger.debug = debug;
  }
}
