import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';

const repository = resolve(import.meta.dirname, '../..');
const cli = join(repository, 'packages/analyzer-cli/dist/bin.js');
const cardPath = 'packages/components/src/product-card.ts';

function analyze(workspace: string, app: string) {
  const start = performance.now();
  const result = spawnSync(
    process.execPath,
    [cli, '--format', 'list', '--no-color', 'src'],
    {
      cwd: join(workspace, 'apps', app),
      encoding: 'utf8',
      timeout: 30000,
    }
  );
  const elapsed = performance.now() - start;
  assert.ifError(result.error);
  assert.equal(result.stderr, '');
  return {
    elapsed,
    report: {status: result.status, output: result.stdout.trimEnd()},
  };
}

export type ReferenceVersion = 1 | 2 | 3 | 4;

const catalogFinding = `src/main.ts:18:28–18:37  error  Type 'string[]' is not assignable to '("back" | "menu")[]'.  (no-incompatible-type-binding)`;
const coverage = `Incomplete coverage — 1 issue\n\nsrc/main.ts:20:9–20:71  issue  Cannot establish child semantics for ''.  (binding-type-unavailable)`;
const playgroundFinding = `src/main.ts:8:10–8:21  error  Boolean binding 'data-active' targets a non-boolean attribute.  (no-invalid-boolean-binding)`;
const cardFinding = `  error  Type 'Product' is not assignable to 'string | undefined'.  (no-incompatible-type-binding)`;

function expected(version: ReferenceVersion, edited: boolean) {
  const clean = {status: 0, output: 'Checked 1 file. 0 errors.'};
  const catalog = [];
  if (version < 4) {
    catalog.push(catalogFinding);
  }

  if (edited) {
    catalog.push('src/main.ts:27:16–27:20' + cardFinding);
  }

  const errors = catalog.length === 1 ? '1 error' : catalog.length + ' errors';
  return {
    catalog: {
      status: catalog.length ? 1 : 0,
      output: [
        catalog.join('\n'),
        version <= 2 ? coverage : '',
        `Checked 5 files. ${errors}.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
    offers: edited
      ? {
          status: 1,
          output: `src/main.ts:17:10–17:14${cardFinding}\n\nChecked 1 file. 1 error.`,
        }
      : clean,
    playground:
      version === 1
        ? {
            status: 1,
            output: `${playgroundFinding}\n\nChecked 1 file. 1 error.`,
          }
        : clean,
  };
}

export async function checkReferenceApps(
  root: string,
  version: ReferenceVersion = 4
) {
  const samples: Record<string, number[]> = {};
  function check(state: 'before' | 'after') {
    const reports = expected(version, state === 'after');
    for (const [app, expectedReport] of Object.entries(reports)) {
      const {elapsed, report} = analyze(root, app);
      samples[app + '.' + state] = [elapsed];
      assert.deepEqual(report, expectedReport);
    }
  }

  check('before');
  const card = join(root, cardPath);
  const original = await readFile(card, 'utf8');
  assert.equal(original.split('GenericCard<Product>').length, 2);
  await writeFile(
    card,
    original.replace('GenericCard<Product>', 'GenericCard<string>')
  );
  check('after');
  assert.equal(
    await readFile(
      join(repository, 'tests/fixtures/reference', cardPath),
      'utf8'
    ),
    original
  );

  return samples;
}
