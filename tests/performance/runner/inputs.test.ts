import {existsSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {createTestProject} from '../../project-builder.js';
import {
  capture,
  changedFiles,
  endpoint,
  materialize,
  restoreWorkload,
  workload,
} from './inputs.js';

test('a captured product is reusable until its contents are tampered with', ({
  onTestFinished,
}) => {
  const {root} = createTestProject(onTestFinished);
  const store = join(root, 'local captures');
  const label = capture(store);
  const saved = endpoint(label, store);
  expect(saved.kind).toBe('snapshot');
  const preexisting = 'packages/analyzer-core/src/previous.ts';
  const dirty = {...saved, edits: {[preexisting]: 'preserved'}};
  const added = 'packages/analyzer-cli/src/new.ts';
  expect(
    changedFiles(dirty, {...dirty, edits: {...dirty.edits, [added]: 'new'}})
  ).toEqual([added]);
  const copy = join(root, 'copy');
  materialize(saved, copy, store);
  const source = 'packages/analyzer-core/src/index.ts';
  const original = readFileSync(join(copy, source), 'utf8');
  writeFileSync(join(copy, source), 'changed copy');
  expect(readFileSync(join(store, saved.id, source), 'utf8')).toBe(original);
  writeFileSync(join(store, saved.id, source), 'damaged capture');
  expect(() => endpoint(label, store)).toThrow('modified');
  expect(() => endpoint('snapshot:../outside', store)).toThrow(
    'Invalid snapshot'
  );
});

test('one current workload feeds both builds despite later driver and reference edits', ({
  onTestFinished,
}) => {
  const {root, write} = createTestProject(onTestFinished);
  const driver = 'tests/performance/driver.ts';
  const example = 'tests/fixtures/reference/apps/catalog/new.ts';
  const drivers = [
    driver,
    'tests/project-builder.ts',
    'tests/scenarios/example.ts',
    'tests/helpers/setup.ts',
    'tests/editor/map-driver.ts',
    'tests/editor/editor-driver.ts',
    'packages/vscode-extension/test/helpers/driver.ts',
    'packages/vscode-extension/e2e/run.ts',
    'packages/vscode-extension/src/test/provider-races.ts',
  ];
  for (const name of [...drivers, example, 'pnpm-lock.yaml']) {
    write(name, 'before');
  }
  const link = join(root, 'tests/fixtures/reference/current');
  symlinkSync('apps/catalog', link, 'dir');
  const frozen = join(root, 'frozen');
  const before = workload(frozen, root);
  const policy = join(root, 'policy');
  const planned = join(root, 'planned');
  write('policy/' + driver, 'base driver');
  expect(() => workload(undefined, root, policy)).toThrow();
  for (const name of drivers) write('policy/' + name, 'base driver');
  write('policy/' + example, 'unprepared reference');
  const comparison = workload(planned, root, policy);
  expect(comparison.id).not.toBe(before.id);
  write('policy/' + driver, 'updated policy');
  write(driver, 'changed driver');
  write(
    'packages/vscode-extension/src/test/provider-races.ts',
    'changed race helper'
  );
  write(example, 'later edit');
  const extra = 'tests/fixtures/reference/apps/catalog/later.ts';
  write(extra, 'additional work');
  expect(workload(undefined, root).id).not.toBe(before.id);
  for (const side of ['base', 'head']) {
    const target = join(root, side);
    restoreWorkload(frozen, target);
    expect(readFileSync(join(target, driver), 'utf8')).toBe('before');
    expect(
      readFileSync(
        join(target, 'packages/vscode-extension/src/test/provider-races.ts'),
        'utf8'
      )
    ).toBe('before');
    expect(
      readFileSync(
        join(target, 'tests/fixtures/reference/current/new.ts'),
        'utf8'
      )
    ).toBe('before');
    expect(existsSync(join(target, extra))).toBe(false);
    writeFileSync(join(target, example), 'private edit');
    const measured = join(root, 'PR', side);
    restoreWorkload(planned, measured);
    for (const name of drivers) {
      expect(readFileSync(join(measured, name), 'utf8')).toBe('base driver');
    }
    expect(readFileSync(join(measured, example), 'utf8')).toBe('before');
  }
  expect(readFileSync(join(root, example), 'utf8')).toBe('later edit');
  symlinkSync('../outside', join(root, 'tests/fixtures/reference/external'));
  expect(() => workload(undefined, root)).toThrow('Unexpected link');
});
