import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../../packages/analyzer-core/dist/index.js';
import {ruleIds} from '../../packages/analyzer-core/dist/project-settings/index.js';
import {
  configure,
  extensionRoot,
  installExtensions,
  nativePreview,
  releaseDesktopRoot,
  repository,
  runSourceTests,
  testHost,
} from '../../packages/vscode-extension/test/helpers/native-preview.js';
import {
  readonlyExample,
  accessorExample,
  countProblem,
  accessorProblem,
} from '../scenarios/readonly-bindings.js';
import {createTemporaryProject} from '../project-builder.js';
import {files as factoryFiles, pkg} from '../scenarios/installed-factory.js';
import {
  coverage,
  expected,
  lines,
  location,
  profile,
  selection,
} from '../scenarios/rule-inventory.js';

async function verifyCore(workspace: string) {
  const sources = selection.map(({fileName}) => join(workspace, fileName));
  const registry = await createRegistrySession({
    mode: 'consumer',
    configFileName: join(workspace, 'tsconfig.json'),
  });

  try {
    const session = createTemplateAnalysisSession(registry, profile);
    const results = await session.analyzeFiles(sources);
    assert.deepEqual(
      results.map(({fileName}) => fileName),
      sources
    );

    // The dependency really is missing. Verifying an element outcome does
    // not remove the discovery issue or modify the consumer's project.
    assert.deepEqual(
      registry
        .current()
        ?.issues.map(({code, fileName, moduleSpecifier}) => [
          code,
          fileName,
          moduleSpecifier,
        ]),
      [
        [
          'unresolved-module',
          join(workspace, pkg, 'leaf.d.ts'),
          'lit-html/directive.js',
        ],
      ]
    );

    for (const [index, result] of results.entries()) {
      const fileName = sources[index];
      assert.deepEqual(
        result.diagnostics.map(
          ({fileName, range, source, message, severity}) => ({
            fileName,
            range,
            source,
            message,
            severity,
          })
        ),
        selection[index].diagnostics.map((item) => ({...item, fileName}))
      );

      assert.deepEqual(
        result.issues,
        selection[index].fileName === coverage.fileName
          ? [{...coverage, fileName}]
          : []
      );
    }
  } finally {
    await registry.dispose();
  }
}

function verifyCli(workspace: string) {
  const bin = join(repository, 'packages/analyzer-cli/dist/bin.js');
  function report(files: string[]) {
    const result = spawnSync(
      process.execPath,
      [bin, '--format', 'list', '--no-color', '--show-incomplete', ...files],
      {cwd: workspace, encoding: 'utf8', timeout: 30000}
    );
    assert.ifError(result.error);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stderr, '');
    return result.stdout.trimEnd().split(/\r?\n/);
  }
  const reactive = report(['readonly.ts', 'accessor.ts']);
  assert.deepEqual(reactive.slice(0, 2), [accessorProblem, countProblem]);
  assert.ok(reactive.includes('Incomplete coverage — 2 issues'));
  assert.ok(
    reactive.some((line) => line.endsWith('(binding-type-unavailable)'))
  );
  assert.ok(
    reactive.some((line) => line.endsWith('(attribute-conversion-unavailable)'))
  );
  assert.equal(reactive.at(-1), 'Checked 2 files. 2 errors.');
  const files = selection.map(({fileName}) => fileName);
  assert.deepEqual(report(files), [
    ...lines,
    '',
    'Incomplete coverage — 1 issue',
    '',
    `${location(coverage)}  issue  ${coverage.message}  (${coverage.code})`,
    '',
    'Checked 4 files. 22 errors. 9 warnings.',
  ]);
}

const {root, write} = createTemporaryProject();
try {
  assert.equal(ruleIds.length, 24);
  assert.deepEqual(
    [...new Set(expected.map(({source}) => source))].sort(),
    [...ruleIds].sort()
  );

  const workspace = join(root, 'project');
  write('project/package.json', '{"type":"module"}');
  write(
    'project/tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        experimentalDecorators: true,
        strict: true,
        plugins: [{name: 'ts7-lit-analyzer', ...profile}],
      },
      include: ['*.ts'],
    })
  );

  write(
    'project/registration.ts',
    [
      "import {html} from 'lit';",
      'export class Badge extends HTMLElement {}',
      'customElements.define("x-badge", Badge);',
      'declare global { interface HTMLElementTagNameMap { "x-badge": Badge } }',
      'html`<input .value=${42}>`;',
    ].join('\n')
  );

  write('project/readonly.ts', readonlyExample);
  write('project/accessor.ts', accessorExample);
  for (const file of selection) {
    write(join('project', file.fileName), file.text);
  }

  for (const [name, text] of Object.entries(factoryFiles)) {
    write(join('project', pkg, name), text);
  }

  await symlink(
    join(repository, 'tests/fixtures/reference/node_modules/lit'),
    join(workspace, 'node_modules/lit'),
    'dir'
  );

  await verifyCore(workspace);
  verifyCli(workspace);

  const native = await nativePreview();
  const flags = await installExtensions(root, native);
  await configure(
    join(root, 'profile'),
    join(repository, 'node_modules/typescript')
  );

  await runSourceTests({
    ...testHost(native.executable, [workspace, ...flags], false),
    extensionDevelopmentPath: extensionRoot,
    extensionTestsPath: join(import.meta.dirname, 'rule-inventory-driver.ts'),
    extensionTestsEnv: {INVENTORY_ROOT: workspace},
  });
} finally {
  await releaseDesktopRoot(root);
}
