import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {discoveryAt} from './runner/inputs.js';
import type {StartupInputs} from './startup-fixture.js';
import type {AnalyzerWork} from '../../packages/cem-analyzer/dist/embedded.js';

// This process runs only for observations. Wrap the actual built entry points
// to include selection, preflight, early termination and disposal in the trace.
const root = resolve(import.meta.dirname, '../..');
const cli = join(root, 'packages/analyzer-cli/dist');
const core = join(root, 'packages/analyzer-core/dist');
const discovery = join(root, discoveryAt(root).folder, 'dist');
const output = process.argv[2];
process.argv.splice(1, 2);
assert.equal(process.argv[1], join(cli, 'bin.js'));
const phases: Record<string, {calls: number; ms: number}> = {};
const trace: StartupInputs = {preflight: [], admission: [], analysis: []};
function input(file: unknown) {
  assert.ok(typeof file === 'string');
  return relative(process.cwd(), file);
}
type Operation = (this: unknown, ...args: unknown[]) => Promise<unknown>;
function wrap(name: string, original: Operation): Operation {
  assert.equal(typeof original, 'function', name);
  assert.ok(!phases[name]);
  const phase = (phases[name] = {calls: 0, ms: 0});
  return async function (...args) {
    if (name === 'preflight') trace.preflight.push(input(args[0]));
    if (name === 'admission' || name === 'analysis') {
      assert.ok(Array.isArray(args[0]));
      trace[name].push(args[0].map(input));
    }
    const start = performance.now();
    if (name === 'command') phases.startup = {calls: 1, ms: start};
    try {
      return await original.apply(this, args);
    } finally {
      phase.calls++;
      phase.ms += performance.now() - start;
    }
  };
}

const hooks = new Map<string, string>();
function observe(dir: string, file: string, targets: Record<string, string>) {
  const key = pathToFileURL(join(dir, file + '.js')).href;
  hooks.set(
    key,
    Object.entries(targets)
      .map(
        ([name, target]) =>
          target + ' = globalThis.traceStartup("' + name + '", ' + target + ');'
      )
      .join('\n')
  );
}
observe(cli, 'commands/check', {command: 'check'});
observe(cli, 'selection', {selection: 'selectFiles'});
observe(cli, 'report', {render: 'renderReport'});
observe(core, 'session', {
  project: 'createRegistrySession',
  cleanup: 'RegistrySessionImpl.prototype.dispose',
});
observe(core, 'template/analysis', {
  analysis: 'TemplateAnalysisSessionImpl.prototype.analyzeFiles',
});
observe(discovery, 'session/session', {
  index: 'DiscoverySessionImpl.prototype.refreshIndex',
  enrichment: 'DiscoverySessionImpl.prototype.enrichCurrent',
  admission: 'DiscoverySessionImpl.prototype.collectScope',
  preflight: 'DiscoverySessionImpl.prototype.validateProjectSourceFile',
});
observe(discovery, 'session/snapshot-factory', {
  build: 'SnapshotFactory.prototype.build',
  program: 'SnapshotFactory.prototype.createProgramSnapshot',
  membership: 'SnapshotFactory.prototype.sourceFiles',
});

Object.defineProperty(globalThis, 'traceStartup', {
  value: wrap,
  configurable: true,
});
const probe = registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    const instrumentation = hooks.get(url);
    if (!instrumentation) return result;
    assert.equal(result.format, 'module');
    assert.ok(result.source);
    hooks.delete(url);
    return {
      ...result,
      source: result.source.toString() + '\n' + instrumentation,
    };
  },
});
try {
  const {
    withAnalyzerWork,
  }: typeof import('../../packages/cem-analyzer/dist/work.js') = await import(
    pathToFileURL(join(discovery, 'work.js')).href
  );
  const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
  await withAnalyzerWork(
    work,
    () => import(pathToFileURL(process.argv[1]).href)
  );
  assert.equal(hooks.size, 0, 'Missing CLI instrumentation target');
  writeFileSync(output, JSON.stringify({phases, work: work.counts, trace}));
} finally {
  probe.deregister();
  Reflect.deleteProperty(globalThis, 'traceStartup');
}
