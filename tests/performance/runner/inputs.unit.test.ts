import {expect, test} from 'vitest';
import {createTestProject} from '../../project-builder.js';
import {discoveryAt, referenceContract, type Endpoint} from './inputs.js';

test('work instrumentation locates the discovery package of the measured endpoint', ({
  onTestFinished,
}) => {
  for (const name of ['cem-analyzer-ts7', 'cem-analyzer']) {
    const {root, write} = createTestProject(onTestFinished);
    const folder = 'packages/' + name;
    write(folder + '/package.json', '{}');
    expect(discoveryAt(root).folder).toBe(folder);
  }
});

const file = 'tests/scenarios/reference-apps.ts';
const hashes = [
  'a81dccbda3d4ad30e40f16ca5a243d891259ac5f5d589843c55e26269b4f19ee',
  '956a8c0da90c26def6c3d80b9c243d8da73d506090c13318394ffa83c7d12621',
  '258c3fda54b41b94db48af9c6a3572bf3400a8eb11c26eb817dd818a0b8a7db3',
  'fa9ad6b5a341aab6cab6bdffab29b2a47ec3e6a3f63eda54599bde14892fbc98',
];

function edited(
  sha256: string,
  kind: 'snapshot' | 'working' = 'working'
): Endpoint {
  return {kind, id: 'saved', revision: 'unchanged', edits: {[file]: sha256}};
}

test('each endpoint supplies its own reviewed assertions regardless of order or later edits', ({
  onTestFinished,
}) => {
  const {root, write} = createTestProject(onTestFinished);
  write('package.json', '{}');
  write(file, 'later edits');
  for (const [index, sha256] of hashes.entries()) {
    const versions = [edited(sha256, 'snapshot'), edited(hashes[3])];
    for (const endpoints of [versions, versions.toReversed()]) {
      const inputs = endpoints.map((source) => referenceContract(source, root));
      expect(inputs.map((item) => item.version)).toEqual(
        endpoints === versions ? [index + 1, 4] : [4, index + 1]
      );
      expect(inputs.map((item) => item.origin)).toEqual(
        endpoints.map((source) => source.kind)
      );
    }
  }

  for (const value of ['deleted', 'directory', 'link:other', 'f'.repeat(64)]) {
    expect(() => referenceContract(edited(value), root)).toThrow(
      'Unrecognized'
    );
  }
});

test('an explicit manifest version must be valid even when an earlier assertion is recognized', ({
  onTestFinished,
}) => {
  const {root, write} = createTestProject(onTestFinished);
  const source = edited(hashes[0]);
  expect(referenceContract(source, '.')).toEqual({
    version: 4,
    origin: 'manifest',
  });
  for (const testContracts of [
    null,
    {},
    {'cli-reference': 1},
    {'cli-reference': 2},
    {'cli-reference': 3},
    {'cli-reference': '1'},
    {'cli-reference': '4'},
    {'cli-reference': 5},
  ]) {
    write('package.json', JSON.stringify({testContracts}));
    expect(() => referenceContract(source, root)).toThrow(
      'Invalid cli-reference'
    );
  }
});
