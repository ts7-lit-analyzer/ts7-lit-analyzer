import assert from 'node:assert/strict';
import {expect, test} from 'vitest';
import {execute} from '../performance/runner/execute.js';
import {exitCode, type Report} from '../performance/reporting/report.js';
import {summarize} from '../performance/statistics.js';
import type {Scenario} from '../performance/types.js';
import {pairs, verifyReport, verifyResult} from './assessment.js';

function control(ms: number, noisy = false): Scenario {
  return {
    name: 'timing',
    product: 'editor',
    workload: 'Fixture',
    sample: (index) => ({open: [ms], warm: [noisy && index % 2 ? 40 : 10]}),
    observe: () => ({reads: 1}),
    verify(samples, work) {
      assert.ok(
        typeof work.reads === 'number' && work.reads >= 0,
        'Invalid reads'
      );
      return summarize(samples);
    },
  };
}

test.each([
  [100, 'stable'],
  [60, 'improved'],
  [140, 'regression'],
] as const)(
  'assessment replays %s ms with the shared policy',
  async (ms, expected) => {
    const scenario = control(ms);
    const result = await execute(scenario, control(100));
    expect(result.attempts).toHaveLength(expected === 'stable' ? 1 : 2);
    expect(
      exitCode({
        schemaVersion: 1,
        command: [],
        selection: [],
        results: {timing: result},
      })
    ).toBe(0);
    expect(verifyResult(scenario, JSON.parse(JSON.stringify(result)))).toBe(
      expected
    );
  }
);

test('a regression in one operation cannot waive uncertainty in another', async () => {
  const scenario = control(140, true);
  const result = await execute(scenario, control(100));
  expect(result.status).toBe('regression');
  expect(verifyResult(scenario, result)).toBe('inconclusive');
});

test('a local single series cannot satisfy reporting confirmation', async () => {
  const driver = control(150);
  const once = await execute(driver, control(100), pairs, undefined, true);
  expect(once.attempts).toHaveLength(1);
  expect(once.attempts[0].head.samples).toHaveLength(pairs);
  expect(once.attempts[0].metrics?.open.status).toBe('regression');
  expect(verifyResult(driver, once, true)).toBe('inconclusive');
  expect(() => verifyResult(driver, once)).toThrow('confirmation count');
  const confirmed = await execute(driver, control(100));
  expect(confirmed.attempts.map((round) => round.head.samples.length)).toEqual([
    6, 6,
  ]);
  expect(verifyResult(driver, confirmed)).toBe('regression');
  expect(() => verifyResult(driver, confirmed, true)).toThrow(
    'confirmation count'
  );
  once.attempts[0].workDeltas!.reads.delta = 5;
  expect(() => verifyResult(driver, once, true)).toThrow(
    'Invalid work differences'
  );
});

test('assessment rejects changed verdicts, unconfirmed regressions and missing evidence', async () => {
  const scenario = control(140);
  const result = await execute(scenario, control(100));
  expect(() => verifyResult(scenario, {...result, status: 'stable'})).toThrow(
    'Invalid reported decision'
  );
  expect(() =>
    verifyResult(scenario, {...result, attempts: result.attempts.slice(0, 1)})
  ).toThrow('confirmation count');
  expect(() => verifyResult(scenario, {...result, attempts: []})).toThrow(
    'attempt count'
  );
  result.attempts[0].head.samples.pop();
  expect(() => verifyResult(scenario, result)).toThrow();
});

test.each(['head', 'base'] as const)(
  'invalid %s work blocks an otherwise faster result',
  async (side) => {
    const scenario = control(60);
    const result = await execute(scenario, control(100));
    result.attempts[0][side]!.observations.reads = -1;
    expect(() => verifyResult(scenario, result)).toThrow('Invalid reads');
  }
);

test('a memory observation cannot be interpreted as stable timing', async () => {
  const memory: Scenario = {
    name: 'memory',
    product: 'core',
    workload: 'RSS',
    observe: () => ({rss: 200}),
  };
  expect(verifyResult(memory, await execute(memory, memory))).toBe(
    'inconclusive'
  );
});

test('assessment binds the two commit identities and the exact scenario set', async () => {
  const head = 'a'.repeat(40);
  const base = 'b'.repeat(40);
  const commit = (id: string) => ({id, kind: 'commit', revision: id});
  const driver: Scenario = {
    name: 'cli-reference',
    product: 'cli',
    workload: 'fixture',
    sample: () => ({run: [30]}),
  };
  const selection = [
    {
      name: driver.name,
      product: driver.product,
      workload: driver.workload,
      selected: true,
      reason: 'required',
    },
  ];
  const report: Report = {
    schemaVersion: 3,
    command: [],
    selection,
    environment: {
      revision: head,
      dirty: false,
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      typescript: '7.1.1-rc',
      cpu: 'fixture',
      repeats: 20,
      largeEditRepeats: 4,
    },
    inputs: {
      base: commit(base),
      head: commit(head),
      pairs,
      workload: {id: 'c'.repeat(64)},
    },
    results: {[driver.name]: await execute(driver, driver, pairs)},
  };
  expect(verifyReport(report, selection, base, head).get(driver.name)).toBe(
    'stable'
  );
  expect(() =>
    verifyReport({...report, schemaVersion: 1}, selection, base, head)
  ).toThrow('current benchmark');
  expect(() =>
    verifyReport({...report, schemaVersion: 2}, selection, base, head)
  ).toThrow('current benchmark');
  expect(() => verifyReport(report, selection, head, base)).toThrow();
  expect(() =>
    verifyReport({...report, results: {}}, selection, base, head)
  ).toThrow();
  expect(() =>
    verifyReport(
      {...report, selection: selection.concat(selection)},
      selection,
      base,
      head
    )
  ).toThrow();
});

test.each([7, 19, 20, 40])(
  'a p95-only signal at %i repeats cannot trigger confirmation',
  async (repeats) => {
    const driver = (tail: number): Scenario => ({
      ...control(10),
      sample: () => ({
        warm: Array.from({length: repeats}, (_, i) =>
          i < repeats / 5 ? tail : 10
        ),
      }),
    });
    const head = driver(40);
    const result = await execute(head, driver(20));
    expect(result.attempts).toHaveLength(1);
    expect(verifyResult(head, result)).toBe('stable');
    const metric = result.attempts[0].metrics!.warm;
    expect(metric.tailPercent).toBe(100);
    metric.tailPercent = 0;
    expect(() => verifyResult(head, result)).toThrow(
      'Invalid metric classifications'
    );
  }
);

test('a keypress burst neither overrides nor masks a median decision', async () => {
  const driver = (burst: boolean, slow = false): Scenario => ({
    ...control(slow ? 140 : 100),
    sample: (i) => ({
      open: [slow ? 140 : 100],
      keypress:
        burst && i === 2 ? [2, 2, 2, 2, 10, 12, 14] : Array<number>(7).fill(2),
    }),
  });
  const result = await execute(driver(true), driver(false));
  expect(result.attempts).toHaveLength(1);
  expect(result.attempts[0].metrics?.keypress?.tailPercent).toBe(400);
  expect(result.status).toBe('stable');
  expect(() =>
    verifyResult(driver(true), {...result, status: 'regression'})
  ).toThrow('Invalid reported decision');

  const mixed = await execute(driver(true, true), driver(false));
  expect(mixed.status).toBe('regression');
  expect(verifyResult(driver(true, true), mixed)).toBe('regression');
});

test('an opposite p95 movement cannot veto a sustained median change', async () => {
  const change = (ms: number, tail: number): Scenario => ({
    ...control(ms),
    sample: () => ({warm: [...Array<number>(18).fill(ms), tail, tail]}),
  });
  const head = change(20, 25);
  const result = await execute(head, change(10, 100));
  expect(result.attempts).toHaveLength(2);
  expect(result.attempts[0].metrics?.warm.tailPercent).toBe(-75);
  expect(verifyResult(head, result)).toBe('regression');
});

test('confirmation requires compatible session sizes before pooling', async () => {
  const driver = (ms: number): Scenario => {
    let calls = 0;
    return {
      ...control(ms),
      sample: () => ({
        warm: Array<number>(++calls <= pairs ? 10 : 20).fill(ms),
      }),
    };
  };
  const head = driver(30);
  const result = await execute(head, driver(10));
  expect(() => verifyResult(head, result)).toThrow('Different sample sizes');
});
