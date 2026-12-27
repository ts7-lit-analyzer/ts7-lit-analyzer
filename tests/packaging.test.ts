import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {globSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'vitest';
import {inspectDistribution, packPackages} from '../scripts/release/pack.js';
import {digest, verifyFiles} from '../scripts/release/policy.js';
import {verifyProducts} from '../scripts/release/version.js';
import {buttonExample, installBundledMixin} from './helpers/bundled-mixin.js';
import {base, bundleBase, fixture} from './helpers/declaration-metadata.js';
import {createTestProject} from './project-builder.js';

test('reject unexpected files in a packed CLI', ({onTestFinished}) => {
  const {root, write} = createTestProject(onTestFinished);
  const archive = join(root, 'cli.tgz');
  const files = ['LICENSE', 'README.md', 'package.json', 'dist/index.d.ts'];
  for (const file of globSync('**/*.js', {cwd: 'packages/analyzer-cli/dist'})) {
    files.push('dist/' + file);
  }
  for (const file of files) {
    write('package/' + file, '');
  }
  function check(entries: string[]) {
    execFileSync(
      'tar',
      ['-czf', archive, ...entries.map((name) => 'package/' + name)],
      {cwd: root, env: {...process.env, COPYFILE_DISABLE: '1'}}
    );
    inspectDistribution(archive, 'analyzer-cli');
  }

  check(files);
  assert.throws(() =>
    check(files.filter((file) => file !== 'dist/index.d.ts'))
  );
  for (const extra of [
    'dist/bin.js.map',
    'dist/bin.d.ts',
    'dist/stale.js',
    'src/bin.ts',
  ]) {
    write('package/' + extra, '');
    assert.throws(() => check([...files, extra]));
  }
  write('package/dist/index.js', '//# sourceMappingURL=index.js.map\n');
  assert.throws(() => check(files), /Unexpected source map reference/);
});

test('packed artifacts install and run in a standalone fixture', async (t) => {
  // Prepare inputs here so the installed consumer uses plain Node resolution.
  async function mixinProject(contextType: 'string' | 'number') {
    const {root} = createTestProject(t.onTestFinished);
    const app = await fixture(root, {installed: true});
    const modules = join(root, 'node_modules');
    const kit = await installBundledMixin(
      modules,
      await bundleBase(join(modules, 'metadata-kit/dist/base.js'))
    );
    await writeFile(join(app, 'view.ts'), buttonExample);
    const signature = await readFile(kit.mixin, 'utf8');
    await writeFile(
      kit.mixin,
      signature.replace('context?:string', 'context?:' + contextType)
    );

    return app;
  }

  const project = createTestProject(t.onTestFinished);
  const registryApp = await fixture(project.root, {
    installed: true,
    peer: true,
    baseSource: base.replace(
      'export class Base extends LitElement',
      `export class Generic<T> extends LitElement { declare amount: T; }
      /**
       * @fires changed - Value changed.
       * @slot heading - Heading content.
       */
      export class Base extends Generic<number>`
    ),
  });

  const release = process.env.LIT_RELEASE_DIR;
  const archives = release
    ? join(release, 'npm')
    : createTestProject(t.onTestFinished).root;
  const version = verifyProducts();
  if (release) {
    verifyFiles(release, {
      schema: 1,
      channel: 'alpha',
      version,
      product: 'a'.repeat(40),
      preflight: '1.1',
      hashes: JSON.parse(await readFile(join(release, 'hashes.json'), 'utf8')),
      notes: digest(await readFile(join(release, 'notes.md'))),
      checksums: digest(await readFile(join(release, 'SHA256SUMS'))),
    });
  } else {
    packPackages(archives, version);
  }

  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./installed-consumer.ts', import.meta.url)),
      await mixinProject('string'),
      await mixinProject('number'),
      registryApp,
      archives,
    ],
    {cwd: process.cwd(), encoding: 'utf8', timeout: 240_000}
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
}, 240_000);
