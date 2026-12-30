import assert from 'node:assert/strict';
import {join, resolve} from 'node:path';
import {driverImports, isolated, launch} from '../hosts.js';
import {
  arms,
  operations,
  verifyPhase,
  type Arm,
  type Phase,
  type WorkEvidence,
} from '../resident-fixture.js';
import {scales} from '../reporting/growth.js';
import {summarize, type Sample} from '../statistics.js';
import type {Observations, Scenario} from '../types.js';
import {controls} from './controls.js';

const sizes = [500, 2500];
const phases = Object.keys(operations) as Phase[];
const label = (count: number, arm: Arm) => count + '-' + arm;

export function residentControl(count: number, arm: Arm) {
  function run(mode: 'time' | 'work') {
    return isolated((dir) => {
      const args = [
        ...driverImports(),
        join(import.meta.dirname, '../resident.ts'),
        dir,
        String(count),
        arm,
        mode,
      ];
      const {result} = launch(
        args,
        resolve(import.meta.dirname, '../../..'),
        process.env
      );
      return result.stdout;
    });
  }
  return {
    label: label(count, arm),
    sample: () => JSON.parse(run('time')) as Sample,
    observe: () => JSON.parse(run('work')) as WorkEvidence,
  };
}

function verifyWork(row: WorkEvidence, count: number, arm: Arm) {
  assert.equal(row.count, count);
  assert.equal(row.arm, arm);
  assert.equal(row.freshStates, 4);
  assert.match(row.filesystem, /^-?\d+$/);
  assert.match(row.versions.node, /^v\d+\./);
  assert.match(row.versions.typescript, /^\d+\./);
  assert.deepEqual(Object.keys(row.phases).sort(), phases.toSorted());
  for (const name of phases) {
    verifyPhase(name, row.phases[name], arm, operations[name]);
  }

  const {cold} = row.phases;
  assert.ok(
    cold.indexFiles >= count &&
      cold.sourceFilesFetched >= count &&
      cold.requestCount > 0
  );
}

export function verifyResident(
  samples: Sample[],
  observations: Observations,
  counts: readonly number[] = sizes,
  variants: readonly Arm[] = arms
) {
  const wanted: Record<string, number> = {};
  const names: string[] = [];
  for (const count of counts) {
    for (const arm of variants) {
      const id = label(count, arm);
      names.push(id);
      verifyWork(observations[id] as WorkEvidence, count, arm);
      for (const phase of phases) {
        wanted[id + '.' + phase] = operations[phase];
      }
    }
  }
  assert.deepEqual(Object.keys(observations).sort(), names.sort());
  for (const sample of samples) {
    assert.deepEqual(Object.keys(sample).sort(), Object.keys(wanted).sort());
    for (const [key, n] of Object.entries(wanted)) {
      assert.equal(sample[key].length, n, key);
    }
  }
  return summarize(samples);
}

export const resident: Scenario = {
  name: 'resident',
  product: 'core',
  workload:
    'One open dashboard and a dependency in configured projects with 500 and 2,500 components, with and without contextual array writes',
  ...controls(
    sizes.flatMap((count) => arms.map((arm) => residentControl(count, arm)))
  ),
  sizes: arms.flatMap((arm) =>
    scales(label(500, arm), label(2500, arm), 5, phases)
  ),
  verify: verifyResident,
};
