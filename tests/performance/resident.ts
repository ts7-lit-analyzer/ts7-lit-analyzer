import assert from 'node:assert/strict';
import {realpathSync, statfsSync} from 'node:fs';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
  type RegistrySession,
  type TemplateAnalysisResult,
} from '../../packages/analyzer-core/dist/index.js';
import {
  residentFixture,
  operations,
  evidence,
  type Phase,
  type State,
  type WorkEvidence,
} from './resident-fixture.js';
import type {Sample} from './statistics.js';

const [path, size, arm, mode] = process.argv.slice(2);
assert.ok(arm === 'plain' || arm === 'contextual');
assert.ok(mode === 'time' || mode === 'work');
const dir = realpathSync(path);
const fixture = residentFixture(dir, Number(size), arm);
const {configFileName, states, tag, count} = fixture;
const files = [states.original.dashboard.fileName];
const samples: Sample = {};
let registry: RegistrySession | undefined;
const probe =
  mode === 'work'
    ? (await import('./resident-work.js')).observe(tag, arm, () => registry)
    : undefined;

async function measure<T>(phase: Phase, run: () => Promise<T>) {
  if (probe) {
    return probe.measure(phase, run);
  }
  const start = performance.now();
  const result = await run();
  const elapsed = performance.now() - start;
  (samples[phase] ??= []).push(elapsed);
  return result;
}

const open = (collectTiming: boolean) =>
  createRegistrySession({
    mode: 'consumer',
    configFileName,
    currentDirectory: dir,
    eagerness: 'lazy',
    collectTiming,
  });
const clean = new Map<State, ReturnType<typeof evidence>>();
if (probe) {
  for (const input of Object.values(states)) {
    const fresh = await open(false);
    try {
      await fresh.update([input.dashboard, input.component]);
      const results =
        await createTemplateAnalysisSession(fresh).analyzeFiles(files);
      clean.set(input, evidence(fixture, input, results, fresh.current()));
    } finally {
      await fresh.dispose();
    }
  }
}

function check(input: State, results: readonly TemplateAnalysisResult[]) {
  const current = evidence(fixture, input, results, registry?.current());
  if (probe) {
    assert.deepEqual(current, clean.get(input));
  }
}
try {
  const {session, results} = await measure('cold', async () => {
    registry = await open(!!probe);
    await registry.update([
      states.original.dashboard,
      states.original.component,
    ]);
    const session = createTemplateAnalysisSession(registry);
    return {session, results: await session.analyzeFiles(files)};
  });
  check(states.original, results);
  const view = registry?.current();
  assert.ok(view);
  for (let i = 0; i < count; i++) {
    assert.ok(view.byTagName('perf-card-' + i));
  }
  for (const sentinel of ['md-dialog', 'md-slider']) {
    assert.ok(view.byTagName(sentinel));
  }
  const analyze = () => session.analyzeFiles(files);
  for (let i = 0; i < operations.warm; i++) {
    check(states.original, await measure('warm', analyze));
  }

  async function edit(
    name: 'attribute' | 'array' | 'dependency' | 'restore',
    input: State
  ) {
    const changed =
      name === 'attribute' || name === 'array'
        ? input.dashboard
        : input.component;
    const before = registry!.current()!;
    const after = await measure(`${name}Update`, () =>
      registry!.update([changed])
    );
    assert.ok(after.generation > before.generation);
    check(input, await measure(`${name}Analysis`, analyze));
  }
  for (const name of ['attribute', 'array'] as const) {
    for (let i = 0; i < 4; i++) {
      await edit(name, states[name]);
      await edit(name, states.original);
    }
  }
  await edit('dependency', states.dependency);
  await edit('restore', states.original);
} finally {
  await registry?.dispose();
}
const report = probe
  ? ({
      count,
      arm,
      filesystem: String(statfsSync(dir).type),
      versions: {node: process.version, typescript: probe.version},
      phases: probe.phases,
      freshStates: clean.size,
    } satisfies WorkEvidence)
  : samples;
console.log(JSON.stringify(report));
