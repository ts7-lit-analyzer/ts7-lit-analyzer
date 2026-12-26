import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {expect, test, vi} from 'vitest';
import {createTestProject} from '../project-builder.js';
import {checkReferenceApps} from './reference-apps.js';

const launch = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({spawnSync: launch}));

const card = 'packages/components/src/product-card.ts';
const clean = {status: 0, stdout: 'Checked 1 file. 0 errors.'};
const catalog = {status: 0, stdout: 'Checked 5 files. 0 errors.'};
const icons = `src/main.ts:18:28–18:37  error  Type 'string[]' is not assignable to '("back" | "menu")[]'.  (no-incompatible-type-binding)`;
const product = `src/main.ts:27:16–27:20  error  Type 'Product' is not assignable to 'string | undefined'.  (no-incompatible-type-binding)`;
const coverage = `Incomplete coverage — 1 issue\n\nsrc/main.ts:20:9–20:71  issue  Cannot establish child semantics for ''.  (binding-type-unavailable)\n\n`;
const one = 'Checked 5 files. 1 error.';
const two = 'Checked 5 files. 2 errors.';
const offers = {
  status: 1,
  stdout: `src/main.ts:17:10–17:14  error  Type 'Product' is not assignable to 'string | undefined'.  (no-incompatible-type-binding)\n\nChecked 1 file. 1 error.`,
};
const toggle = {
  status: 1,
  stdout: `src/main.ts:8:10–8:21  error  Boolean binding 'data-active' targets a non-boolean attribute.  (no-invalid-boolean-binding)\n\nChecked 1 file. 1 error.`,
};
const before = {status: 1, stdout: icons + '\n\n' + coverage + one};
const after = {
  status: 1,
  stdout: icons + '\n' + product + '\n\n' + coverage + two,
};
const covered = {status: 1, stdout: icons + '\n\n' + one};
const current = [
  catalog,
  clean,
  clean,
  {status: 1, stdout: product + '\n\n' + one},
  offers,
  clean,
];

test('all four reference contracts use the same commands and the same saved edit', async ({
  onTestFinished,
}) => {
  const {write, root} = createTestProject(onTestFinished);
  const original = readFileSync('tests/fixtures/reference/' + card, 'utf8');
  for (const [version, reports] of [
    [1, [before, clean, toggle, after, offers, toggle]],
    [2, [before, clean, clean, after, offers, clean]],
    [
      3,
      [
        covered,
        clean,
        clean,
        {status: 1, stdout: icons + '\n' + product + '\n\n' + two},
        offers,
        clean,
      ],
    ],
    [4, current],
    [undefined, current],
  ] as const) {
    const file = write(card, original);
    launch.mockReset();
    for (const [index, report] of reports.entries()) {
      launch.mockImplementationOnce(() => {
        expect(readFileSync(file, 'utf8')).toBe(
          index < 3
            ? original
            : original.replace('GenericCard<Product>', 'GenericCard<string>')
        );
        return {...report, stderr: ''};
      });
    }

    const samples = await checkReferenceApps(root, version);
    expect(Object.keys(samples)).toHaveLength(6);
    const apps = ['catalog', 'offers', 'playground'];
    expect(
      launch.mock.calls.map(([, args, options]) => {
        expect(args.slice(1)).toEqual([
          '--format',
          'list',
          '--no-color',
          'src',
        ]);
        return basename(options.cwd);
      })
    ).toEqual([...apps, ...apps]);
  }
});

test('a different valid contract, missing coverage, altered ranges, stderr or a wrong status fails on the first call', async () => {
  for (const [version, report] of [
    [1, catalog],
    [4, before],
    [1, covered],
    [1, {...before, stdout: before.stdout.replace('18:28', '18:29')}],
    [4, {...catalog, stderr: 'unexpected warning'}],
    [4, {...catalog, status: 1}],
  ] as const) {
    launch.mockReset().mockReturnValueOnce({stderr: '', ...report});
    await expect(checkReferenceApps('.', version)).rejects.toThrow();
    expect(launch).toHaveBeenCalledTimes(1);
  }
});
