import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'vitest';
import {buttonExample, installBundledMixin} from './helpers/bundled-mixin.js';
import {base, bundleBase, fixture} from './helpers/declaration-metadata.js';
import {createTestProject} from './project-builder.js';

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

  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./installed-consumer.ts', import.meta.url)),
      await mixinProject('string'),
      await mixinProject('number'),
      registryApp,
    ],
    {cwd: process.cwd(), encoding: 'utf8', timeout: 240_000}
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
}, 240_000);
