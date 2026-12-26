import assert from 'node:assert/strict';
import {mkdirSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'vitest';
import {createTestProject} from '../../../../tests/project-builder.js';
import {RenameObservation} from '../../src/host/rename-observation.js';

function observe(
  root: string,
  sources: string[] = [],
  lookupDirectories: string[] = []
) {
  return new RenameObservation(
    {
      configFileName: join(root, 'tsconfig.json'),
      sources,
      lookupDirectories,
      extendedConfigs: [],
      references: [],
      roots: sources,
    },
    root,
    () => true
  );
}

test('the local input and observation budgets include the configuration and its directory', (t) => {
  const {root} = createTestProject(t.onTestFinished);
  const names = Array.from({length: 2048}, (_, index) =>
    join(root, String(index))
  );
  assert.equal(observe(root, names.slice(0, 1023)).files.size, 1024);
  assert.throws(
    () => observe(root, names.slice(0, 1024)),
    /Too many local rename inputs/
  );
  assert.ok(observe(root, [], names.slice(0, 2047)).current());
  assert.throws(() => observe(root, [], names), /Too many rename lookup paths/);
});

test('wildcard directory enumeration is bounded, including non-source entries', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const signal = new AbortController().signal;
  for (let index = 0; index < 8192; index++) {
    write(String(index), '');
  }

  assert.equal(await observe(root).observeDirectories(signal), true);
  write('another', '');
  assert.equal(await observe(root).observeDirectories(signal), false);
});

test('watch only directory versions and refuse linked or cancelled traversal', async (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const target = createTestProject(t.onTestFinished);
  const signal = new AbortController().signal;
  const dir = join(root, 'src/dormant');
  mkdirSync(dir, {recursive: true});
  symlinkSync(target.root, join(root, 'node_modules'), 'dir');
  symlinkSync(target.root, join(root, '.git'), 'dir');
  const current = observe(root);
  assert.ok(await current.observeDirectories(signal));
  assert.equal(current.files.size, 1);
  assert.ok(current.current());
  write('src/dormant/app.ts', '');
  assert.equal(current.current(), false);
  symlinkSync(target.root, join(dir, 'redirect'), 'dir');
  assert.equal(await observe(root).observeDirectories(signal), false);
  await assert.rejects(observe(root).observeDirectories(AbortSignal.abort()), {
    name: 'AbortError',
  });
});
