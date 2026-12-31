import {expect, test} from 'vitest';
import {verifyResult} from '../ci/assessment.js';
import {navigationWork, verifyVisits} from './declaration-maps.js';
import {execute} from './runner/execute.js';
import type {Scenario} from './types.js';

function snapshot(reads: number) {
  return Object.freeze({
    canonicalReads: reads,
    canonicalBytes: reads * 400,
    maps: 2,
    sources: 2,
    bytes: 900,
  });
}

test('navigation keeps each canonical checkpoint and replays its signed work changes', async () => {
  const revision = (first: number, warm: number): Scenario => ({
    name: 'editor-navigation',
    product: 'editor',
    workload: 'navigation',
    sample: () => ({firstF12: [1]}),
    observe: () => ({
      mapped: navigationWork({
        cold: snapshot(0),
        first: snapshot(first),
        warm: snapshot(warm),
      }),
    }),
  });

  const head = revision(1, 4);
  const result = await execute(head, revision(2, 2));
  expect(verifyResult(head, result)).toBe('stable');
  const work = result.attempts[0].workDeltas!;
  expect(work).toMatchObject({
    'mapped.cold.canonical.reads': {base: 0, head: 0, delta: 0},
    'mapped.first.canonical.bytes': {base: 800, head: 400, delta: -400},
    'mapped.warm.canonical.reads': {base: 2, head: 4, delta: 2},
    'mapped.warm.canonical.bytes': {base: 800, head: 1600, delta: 800},
    'mapped.warm.bytes': {base: 900, head: 900, delta: 0},
    'mapped.warm.maps': {base: 2, head: 2, delta: 0},
    'mapped.warm.sources': {base: 2, head: 2, delta: 0},
  });
  expect(work).not.toHaveProperty(['mapped.warm.canonicalReads']);
  work['mapped.warm.canonical.bytes'].delta = 0;
  expect(() => verifyResult(head, result)).toThrow('Invalid work differences');
});

test('a missing canonical observation cannot become a zero', () => {
  expect(() =>
    navigationWork({
      cold: snapshot(0),
      first: snapshot(1),
      warm: {canonicalReads: 1},
    })
  ).toThrow('Invalid canonical bytes');
});

test('navigation requires each cold and repeat return, completion and host delay in each profile', () => {
  const sample: Record<string, number[]> = {};
  for (const path of ['mapped', 'declaration']) {
    for (const phase of ['firstVisit', 'repeatVisit']) {
      for (const [name, value] of Object.entries({
        openDefinition: 10,
        back: 5,
        backToTags: 25,
        hostDelay: 8,
        untilIdle: 50,
      })) {
        sample[[path, phase, name].join('.')] = [value];
      }
    }
  }
  verifyVisits([sample]);
  for (const key of Object.keys(sample)) {
    for (const values of [[], [1, 2], [-1], [NaN]]) {
      expect(() =>
        verifyVisits([sample, {...sample, [key]: values}])
      ).toThrow();
    }
  }
  expect(() =>
    verifyVisits([{...sample, 'mapped.firstVisit.back': [26]}])
  ).toThrow();
  expect(() =>
    verifyVisits([{...sample, 'declaration.repeatVisit.untilIdle': [31]}])
  ).toThrow();
});
