import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  inputs,
  startupCases,
  verifyStartupInputs,
  verifyStartupOutput,
} from './startup-fixture.js';
import {execute} from './runner/execute.js';
import {startup, startupControl, verifyStartup} from './scenarios/startup.js';
import {render, type Report} from './reporting/report.js';
import {readReport} from './reporting/replay.js';

test('startup checks the whole case and verifies independent stage, input and resource evidence', () => {
  const trial = startupCases[0];
  const control = startupControl(trial);
  const key = trial.label + '.elapsed';
  const samples = [{[key]: control.sample().elapsed}];
  const row = control.observe();
  const original = {[trial.label]: row};
  const verify = (r = row) =>
    verifyStartup(samples, {[trial.label]: r}, [trial]);
  const head = {samples, observations: original, summary: verify()};
  const report: Report = {
    schemaVersion: 2,
    command: ['pnpm', 'test:perf', 'cli-startup'],
    selection: [],
    results: {
      'cli-startup': {
        status: 'measured',
        reason: 'complete',
        attempts: [{head}],
      },
    },
  };
  const replay = readReport(render(report, 'json'));
  const markdown = render(replay, 'markdown');
  assert.match(markdown, /Full scans/);
  assert.ok(
    markdown.includes(
      '| ' +
        trial.label +
        ' | head | ' +
        row.versions.node +
        ' | ' +
        row.versions.cli +
        ' | ' +
        row.versions.typescript +
        ' |'
    )
  );
  replay.results['cli-startup'].attempts[0].base = head;
  const terminal = render(replay, 'terminal').replace(/\s+/g, ' ');
  for (const side of ['base', 'head'])
    assert.ok(terminal.includes(trial.label + ' ' + side + ' '));
  for (const mutate of [
    (item: typeof row) => {
      delete item.phases.selection;
    },
    (item: typeof row) => {
      item.phases.enrichment.ms = -1;
    },
    (item: typeof row) => {
      item.memory.remainingChildren = 1;
    },
    (item: typeof row) => {
      item.client.sourceFilesFetched = 0;
    },
    (item: typeof row) => {
      item.work.checkedFiles = 0;
    },
    (item: typeof row) => {
      item.client.bytesReceived = Infinity;
    },
    (item: typeof row) => {
      item.client.nodesMaterialized = -1;
    },
    (item: typeof row) => {
      item.client.roundTripMs = Infinity;
    },
    (item: typeof row) => {
      item.client.serverTimeMs = -1;
    },
    (item: typeof row) => {
      delete item.work.metadataChecks;
    },
    (item: typeof row) => {
      item.consumerBuilds = 0;
    },
    (item: typeof row) => {
      item.scans++;
    },
  ]) {
    const bad = structuredClone(row);
    mutate(bad);
    assert.throws(() => verify(bad));
  }
  assert.throws(() => verifyStartup(samples, original));
  samples[0][key].push(0);
  assert.throws(() => verify());
}, 30000);

for (const trial of startupCases.slice(1)) {
  test(
    'the built CLI honors the fixed selection for ' + trial.label,
    () => {
      const control = startupControl(trial);
      const samples = [{[trial.label + '.elapsed']: control.sample().elapsed}];
      verifyStartup(samples, {[trial.label]: control.observe()}, [trial]);
    },
    30000
  );
}

test('the early-stop oracle rejects a late error, wrong count, stale range and mismatched historical files', () => {
  const trial = startupCases.find((item) => item.count === 300 && item.fast)!;
  const paths = inputs(300);
  assert.deepEqual(paths.toSorted(), paths);
  assert.deepEqual(paths.slice(0, 100), inputs(100));
  assert.equal(new Set(paths).size, 300);
  assert.ok(paths.every((name) => /^consumer-\d{3}\.ts$/.test(name)));
  const first = paths.slice(0, 1);
  const trace = {
    preflight: paths,
    admission: [paths, first],
    analysis: [first],
  };
  verifyStartupInputs(trial, trace);
  for (const invalid of [
    {...trace, preflight: first},
    {...trace, preflight: paths.with(-1, paths[0])},
    {...trace, admission: [first, first]},
    {...trace, admission: [paths.toReversed(), first]},
    {...trace, analysis: [[paths[1]]]},
    {...trace, analysis: [paths]},
  ])
    assert.throws(() => verifyStartupInputs(trial, invalid));
  const message = `Type '"bad"' is not assignable to 'number'`;
  const finding =
    'consumer-000.ts:6:19–6:24  error  ' +
    message +
    '.  (no-incompatible-type-binding)\n';
  const output =
    finding + '\nChecked 1 of 300 files (stopped early). 1 error.\n';
  verifyStartupOutput(trial, output);
  for (const invalid of [
    finding + output,
    output.replace('300', '100'),
    output.replace(':24', ':25'),
    output.replace('000', '299'),
  ]) {
    assert.throws(() => verifyStartupOutput(trial, invalid));
  }
  const historical =
    'Analyzing 300 files...\n./consumer-000.ts\n6:18 error ' +
    message +
    '\n✖ 1 problem in 1 file (1 error, 0 warnings)';
  verifyStartupOutput(trial, historical, true);
  assert.throws(() =>
    verifyStartupOutput(trial, historical.replace('300', '100'), true)
  );
});

test('a confirmed one-file regression vetoes a large-selection improvement in either mode', async () => {
  for (const mode of ['full', 'fast']) {
    const control = (candidate: boolean) => ({
      name: startup.name,
      product: startup.product,
      workload: startup.workload,
      sizes: startup.sizes!,
      sample() {
        return Object.fromEntries(
          startupCases.map(({label, count}) => {
            const ms = !candidate
              ? 500
              : count === 300
                ? 250
                : label === '1-' + mode
                  ? 750
                  : 500;
            return [label + '.elapsed', [ms]];
          })
        );
      },
    });
    const result = await execute(control(true), control(false), 6);
    assert.equal(result.status, 'regression');
    assert.equal(result.attempts.length, 2);
    for (const attempt of result.attempts) {
      assert.equal(attempt.head.growth?.length, 4);
      for (const {label} of startupCases) {
        const name = label + '.elapsed';
        assert.deepEqual(attempt.base?.summary[name], {
          medianMs: 500,
          madMs: 0,
        });
        assert.equal(attempt.head.summary[name].madMs, 0);
      }
    }
  }
});
