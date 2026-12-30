import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import type {AnalyzerWork} from '../../../packages/cem-analyzer/dist/embedded.js';
import {
  driverImports,
  instrument,
  isolated,
  json,
  launch,
  resources,
  timing,
} from '../hosts.js';
import {
  inputs,
  startupCases,
  startupFixture,
  verifyStartupInputs,
  verifyStartupOutput,
  type StartupInputs,
  type StartupCase,
} from '../startup-fixture.js';
import {summarize, type Sample} from '../statistics.js';
import type {Observations, Scenario} from '../types.js';
import {controls} from './controls.js';

const root = resolve(import.meta.dirname, '../../..');
const cli = join(root, 'packages/analyzer-cli');
const bin = join(cli, 'dist/bin.js');
const requireSDK = createRequire(
  join(root, 'packages/analyzer-core/dist/index.js')
);

export function startupVersions() {
  const version = (path: string) => json<{version: string}>(path).version;
  return {
    node: process.version,
    cli: version(join(cli, 'package.json')),
    typescript: version(requireSDK.resolve('typescript/package.json')),
  };
}

export function startCli(
  dir: string,
  trial: StartupCase,
  legacy?: string,
  mode: 'time' | 'work' | 'memory' = 'time'
) {
  const files = inputs(trial.count);
  const args = [
    legacy ?? bin,
    ...files,
    '--strict',
    '--format',
    'list',
    ...(legacy ? ['--noColor'] : ['--no-color', '--show-incomplete']),
  ];
  if (trial.fast) args.push(legacy ? '--failFast' : '--fail-fast');
  const env = {...process.env};
  delete env.TS_API_TIMING_DIR;
  delete env.LIT_PERF_RESOURCES;
  if (mode === 'work') {
    env.TS_API_TIMING_DIR = dir;
    args.unshift(
      ...driverImports(),
      join(root, 'tests/performance/startup-work.ts'),
      join(dir, 'work.json')
    );
  } else if (mode === 'memory') {
    env.LIT_PERF_RESOURCES = instrument(dir).LIT_PERF_RESOURCES;
    args.unshift(...driverImports(true));
  }
  const run = launch(args, dir, env, 1);
  assert.equal(run.result.stderr, '');
  verifyStartupOutput(trial, run.result.stdout, !!legacy);
  return run;
}

type Phases = Record<string, {calls: number; ms: number}>;
function observe(dir: string, trial: StartupCase) {
  const {result} = startCli(dir, trial, undefined, 'work');
  const client = timing(dir, result.pid, 'spawn');
  const {phases, work, trace} = json<{
    phases: Phases;
    work: AnalyzerWork['counts'];
    trace: StartupInputs;
  }>(join(dir, 'work.json'));
  verifyStartupInputs(trial, trace);
  startCli(dir, trial, undefined, 'memory');
  const memory = resources(dir) as ReturnType<typeof resources> & {
    hostPeakRssBytes: number;
    sampledNativeRssBytes: number | null;
  };
  return {
    versions: startupVersions(),
    phases,
    work,
    client,
    memory,
    scans: phases.membership.calls,
    consumerBuilds: phases.program.calls,
  };
}
export type StartupEvidence = ReturnType<typeof observe>;
function requireCount(value: number | undefined, minimum = 1) {
  assert.ok(
    value !== undefined && Number.isSafeInteger(value) && value >= minimum
  );
}

export function verifyStartup(
  samples: Sample[],
  observations: Observations,
  trials = startupCases
) {
  const names = trials.map((t) => t.label);
  assert.deepEqual(Object.keys(observations).sort(), names.toSorted());
  for (const sample of samples) {
    assert.deepEqual(
      Object.keys(sample).sort(),
      names.map((name) => name + '.elapsed').sort()
    );
    for (const times of Object.values(sample)) assert.equal(times.length, 1);
  }
  for (const {count, label, fast} of trials) {
    const {versions, phases, work, client, memory, scans, consumerBuilds} =
      observations[label] as StartupEvidence;
    for (const name of ['node', 'cli', 'typescript'] as const)
      assert.match(versions[name], /^v?\d+\.\d+\.\d+/);
    for (const phase of [
      'startup',
      'command',
      'project',
      'selection',
      'preflight',
      'program',
      'membership',
      'build',
      'admission',
      'index',
      'enrichment',
      'analysis',
      'render',
      'cleanup',
    ]) {
      const {calls, ms} = phases[phase];
      assert.ok(
        Number.isSafeInteger(calls) &&
          calls > 0 &&
          Number.isFinite(ms) &&
          ms >= 0,
        phase
      );
    }
    for (const phase of [
      'startup',
      'command',
      'project',
      'selection',
      'analysis',
      'render',
      'cleanup',
    ])
      assert.equal(phases[phase].calls, 1);
    assert.equal(phases.preflight.calls, count);
    assert.equal(phases.admission.calls, fast ? 2 : 1);
    assert.equal(scans, phases.membership.calls);
    assert.equal(consumerBuilds, phases.program.calls);
    assert.equal(work.checkedFiles, fast ? 1 : count);
    assert.equal(work.templateFiles, fast ? 1 : count);
    requireCount(work.enriched, 2);
    requireCount(work.dependencyParses);
    requireCount(work.indexFiles, 500);
    requireCount(work.graphModules, 500);
    requireCount(work.metadataChecks, 500);
    requireCount(client.requestCount);
    requireCount(client.bytesSent);
    requireCount(client.bytesReceived);
    requireCount(client.sourceFilesFetched);
    requireCount(client.nodesMaterialized, 0);
    assert.ok(Number.isFinite(client.roundTripMs) && client.roundTripMs >= 0);
    assert.equal(
      client.serverTimeMs === null,
      client.transportOverheadMs === null
    );
    for (const ms of [client.serverTimeMs, client.transportOverheadMs]) {
      if (ms !== null) assert.ok(Number.isFinite(ms) && ms >= 0);
    }
    assert.equal(memory.spawned, 1);
    assert.equal(memory.remainingChildren, 0);
    requireCount(memory.hostPeakRssBytes);
    if (memory.sampledNativeRssBytes !== null)
      requireCount(memory.sampledNativeRssBytes);
  }
  return summarize(samples);
}
export function startupControl(trial: StartupCase) {
  function prepare<T>(run: (dir: string) => T) {
    return isolated((dir) => {
      startupFixture(dir);
      return run(dir);
    });
  }
  return {
    label: trial.label,
    sample: () => prepare((dir) => ({elapsed: [startCli(dir, trial).elapsed]})),
    observe: () => prepare((dir) => observe(dir, trial)),
  };
}

export const startup: Scenario = {
  name: 'cli-startup',
  product: 'cli',
  workload:
    'One, 100 and 300 consumers of the same installed package in a fixed graph, full and fail-fast',
  ...controls(startupCases.map(startupControl)),
  sizes: ['full', 'fast'].flatMap((mode) =>
    [
      [1, 100],
      [100, 300],
    ].map(([a, b]) => ({
      small: a + '-' + mode + '.elapsed',
      large: b + '-' + mode + '.elapsed',
      factor: b / a,
    }))
  ),
  verify: verifyStartup,
};
