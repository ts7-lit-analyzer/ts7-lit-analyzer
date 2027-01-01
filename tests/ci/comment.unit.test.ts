import {expect, test} from 'vitest';
import {execute} from '../performance/runner/execute.js';
import type {Scenario} from '../performance/types.js';
import {pairs, verifyResult} from './assessment.js';
import {renderComment} from './comment.js';
import type {Comparison} from './performance.js';

const source = {
  repository: 'example/repo',
  pr: '7',
  base: 'a'.repeat(40),
  head: 'b'.repeat(40),
  run: '9',
  attempt: '2',
};
const driver = (slow = 0, fast = 0.01, votes = 6): Scenario => ({
  name: 'typing',
  product: 'editor',
  workload: 'test',
  sample: (index) => ({
    unchanged: [10],
    first: [10 + slow],
    micro: [index < votes ? fast : 0.01],
    tail: [10, 10, 10 + slow],
  }),
});
async function compare(
  head: Scenario,
  base = driver(),
  single = false
): Promise<Comparison> {
  const result = await execute(head, base, pairs, undefined, single);
  verifyResult(head, result, single);
  return {
    scenario: head,
    attempts: result.attempts,
  };
}

test('the legend explains all columns and counts operations even without deviations', async () => {
  const text = renderComment(source, [await compare(driver())]);
  expect(text).toContain('| VS Code | 4 | — | — | — |');
  expect(text).not.toContain('Confirmed regressions');
  expect(text).not.toContain('Single series');
  expect(text).toContain('<summary>Legend</summary>');
  for (const name of [
    'Category',
    'Stable',
    'Improved',
    'Regressed',
    'Inconclusive',
  ])
    expect(text).toContain('**' + name + '**');
  expect(text).toContain('counts each timing operation');
  expect(text).not.toContain('| Operation |');
  expect(text).toContain('runs/9/attempts/2');
  expect(text).toContain('runs/9#artifacts');
});

test('one collapsed section shows only deviations, pooled tails and fast operations', async () => {
  const item = await compare(driver(5, 0.015, 5));
  const text = renderComment(source, [item]);
  const visible = text.split('<details>')[0];
  expect(visible).toContain('Confirmed regressions (1)');
  expect(visible).not.toContain('Unconfirmed increases');
  expect(visible).toContain('| typing | `first` | 10 → 15 ms | **+50.0%** |');
  expect(visible).not.toContain('`tail`');
  expect(visible).not.toContain('micro');
  expect(text.match(/<details>/g)).toHaveLength(1);
  const tables = text.split('\n\n').filter((block) => block.startsWith('|'));
  expect(tables).toHaveLength(3);
  for (const table of tables) {
    const [header, ...rows] = table
      .split('\n')
      .map((row) => row.slice(1, -1).split('|'));

    for (const row of rows) {
      expect(row).toHaveLength(header.length);
    }
  }

  expect(text).toContain('| VS Code | 3 | — | 1 | — |');
  expect(text).toContain(
    '| `tail` | 10 → 10 ms | 0.0% | 10 → 15 ms | **+50.0%** | 3/session (short) |'
  );
  expect(text).toContain('| `first` | 10 → 15 ms | **+50.0%** | — | — |');
  expect(text).toContain('+5 µs, 10/12 slower');
  expect(text).not.toContain('unchanged');
  const metrics = item.attempts[0].metrics!;
  metrics['x|@someone'] = metrics.first;
  expect(() => renderComment(source, [item])).toThrow();
});

test('a large pooled p95 stays visible when too few pairs agree', async () => {
  const scenario = (votes: number): Scenario => ({
    ...driver(),
    sample: (i) => {
      const tail = i < votes ? 40 : 20;
      return {warm: [...Array<number>(18).fill(10), tail, tail]};
    },
  });
  const text = renderComment(source, [await compare(scenario(4), scenario(0))]);
  expect(text).toContain('| VS Code | 1 | — | — | — |');
  expect(text).toContain('20 → 40 ms | **+100.0%** | 4/6 |');
  expect(text).toContain('p95 is diagnostic only');
  expect(text).not.toContain('Confirmed regressions');
  const supported = renderComment(source, [
    await compare(scenario(6), scenario(0)),
  ]);
  expect(supported).toContain('20 → 40 ms | **+100.0%** | 6/6 | p95 only');
});

test('the paired percentage is independent of the two session medians', async () => {
  const varying = (samples: number[]): Scenario => ({
    ...driver(),
    sample: (i) => ({warm: [samples[i]]}),
  });
  const item = await compare(
    varying([20, 20, 20, 20, 50, 50]),
    varying([10, 10, 10, 30, 30, 30])
  );
  const text = renderComment(source, [item]);
  expect(text).toContain('20 → 20 ms | **+83.3%**');
});

test.each([
  [0.0131, 5, true],
  [0.0129, 6, false],
  [0.014, 4, false],
  [0.005, 6, false],
] as const)(
  'fast median %s with %s candidate sessions keeps its stable verdict',
  async (value, votes, flag) => {
    const text = renderComment(source, [
      await compare(driver(0, value, votes)),
    ]);
    expect(text.includes('Below time filter')).toBe(flag);
    expect(text).toContain('| VS Code | 4 | — | — | — |');
  }
);
test('confirmed memory and timing results count once across both series', async () => {
  const memory = (bytes: number): Scenario => ({
    product: 'core',
    name: 'memory',
    workload: 'test',
    resources: {
      collect: () => ({bytes}),
      metrics: (data) => ({rss: Number(data.bytes)}),
    },
  });
  const text = renderComment(source, [
    await compare(memory(140e6), memory(100e6), false),
    await compare(driver(-6), driver(), false),
  ]);
  expect(text).toContain('| Memory | — | — | 1 | — |');
  expect(text).toContain('| VS Code | 3 | 1 | — | — |');
  expect(text).toContain(
    '| memory | `rss` | 95.37 → 133.5 MiB | **+40.0%** | — | — |'
  );
  expect(text.match(/`rss`/g)).toHaveLength(1);
});

test('a single signal or conflicting series cannot claim a confirmed slowdown', async () => {
  const once = await compare(driver(5), driver(), true);
  expect(renderComment(source, [once])).not.toContain('Confirmed regressions');
  let calls = 0;
  const mixed = await compare(
    {
      ...driver(),
      sample: () => ({first: [++calls <= pairs ? 15 : 5]}),
    },
    {...driver(), sample: () => ({first: [10]})}
  );
  expect(mixed.attempts).toHaveLength(2);
  expect(renderComment(source, [mixed])).toContain('Opposite directions');
  expect(renderComment(source, [mixed])).not.toContain('Confirmed regressions');
});

test('two series retain separate decisions but pool raw observations only once', async () => {
  let calls = 0;
  const item = await compare(
    {
      ...driver(),
      sample: () => {
        const first = ++calls <= pairs;
        return {
          trigger: [first ? 15 : 35],
          other: first
            ? [...Array<number>(18).fill(10), 40, 40]
            : Array<number>(20).fill(10),
        };
      },
    },
    {
      ...driver(),
      sample: () => ({trigger: [10], other: Array<number>(20).fill(10)}),
    }
  );
  const body = renderComment(source, [item]);
  expect(body).toContain('| VS Code | 1 | — | 1 | — |');
  expect(body).toContain('10 → 25 ms | **+150.0%**');
  expect(body).toContain(
    '10 → 10 ms | 0.0% | 10 → 10 ms | 0.0% | — | p95 differs by series'
  );
  expect(body.match(/`other`/g)).toHaveLength(1);
});

test('one scenario can contain noise, a repeated slowdown and an improvement', async () => {
  const sample = (slow: boolean): Scenario => ({
    ...driver(),
    sample: (i) => ({
      noisy: [slow && i % 2 ? 40 : 10],
      improvement: [slow ? 5 : 10],
      zero: [0],
    }),
  });
  const item = await compare(sample(true), sample(false));
  const text = renderComment(source, [item]);
  const visible = text.split('<details>')[0];
  expect(visible).toContain('Inconclusive · repeated slowdowns (1)');
  expect(visible).toContain('High dispersion');
  expect(visible).toContain('Confirmed improvements (1)');
  expect(text).toContain('| VS Code | — | 1 | — | 2 |');
  expect(text).toContain('zero baseline');
});

test('a bounded comment keeps exact counts for identical operation names across scenarios', async () => {
  const item = await compare(driver(5));
  const items = Array.from({length: 600}, (_, i) => ({
    ...item,
    scenario: {...item.scenario, name: 'operation-' + i},
  }));
  const body = renderComment(source, items);
  expect(Buffer.byteLength(body)).toBeLessThan(50000);
  expect(body).toContain('rows omitted');
  expect(body).toContain('| **All operations** | 1800 | — | 600 | — |');
  expect(body).toContain('runs/9#artifacts');
});

test.each([true, false])(
  'a change in just one of two series has a precise reason (first %s)',
  async (first) => {
    let calls = 0;
    const base = {...driver(), sample: () => ({trigger: [10], warm: [10]})};
    const item = await compare(
      {
        ...driver(),
        sample: () => ({
          trigger: [20],
          warm: [++calls <= pairs === first ? 20 : 10],
        }),
      },
      base
    );
    const text = renderComment(source, [item]);
    expect(text).toContain('Only one series crossed both filters');
    expect(text).toContain('| VS Code | — | — | 1 | 1 |');
  }
);
