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
import {createTemporaryProject} from '../project-builder.js';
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

    assert.deepEqual(registry.current()?.issues, []);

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
  const files = selection.map(({fileName}) => fileName);
  const cli = spawnSync(
    process.execPath,
    [bin, '--format', 'list', '--no-color', '--show-incomplete', ...files],
    {cwd: workspace, encoding: 'utf8', timeout: 30000}
  );

  assert.ifError(cli.error);
  assert.equal(cli.status, 1, cli.stderr);
  assert.equal(cli.stderr, '');
  assert.deepEqual(cli.stdout.trimEnd().split(/\r?\n/), [
    ...lines,
    '',
    'Incomplete coverage — 1 issue',
    '',
    `${location(coverage)}  issue  ${coverage.message}  (${coverage.code})`,
    '',
    'Checked 3 files. 21 errors. 9 warnings.',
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

  for (const file of selection) {
    write(join('project', file.fileName), file.text);
  }

  await symlink(
    join(repository, 'tests/fixtures/reference/node_modules'),
    join(workspace, 'node_modules'),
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
