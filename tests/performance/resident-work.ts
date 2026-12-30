import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import type {
  CreateSnapshotParams,
  Snapshot as SdkSnapshot,
} from 'typescript/async';
import {resolve as resolvePath} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {AnalyzerWork} from '../../packages/cem-analyzer/dist/embedded.js';
import {discoveryAt} from './runner/inputs.js';
import type {RegistrySession} from '../../packages/analyzer-core/dist/index.js';
import {
  workKeys,
  verifyPhase,
  type Arm,
  type Phase,
  type PhaseWork,
} from './resident-fixture.js';

// This module runs only in the isolated work trial. Use the actual product SDK.
const root = resolvePath(import.meta.dirname, '../..');
const {
  withAnalyzerWork,
}: typeof import('../../packages/cem-analyzer/dist/embedded.js') = await import(
  pathToFileURL(resolvePath(root, discoveryAt(root).folder, 'dist/embedded.js'))
    .href
);
const requireSDK = createRequire(
  new URL('../../packages/analyzer-core/dist/index.js', import.meta.url)
);
const {
  API,
  Snapshot,
  Checker,
  Program,
  ModuleResolver,
}: typeof import('typescript/async') = await import(
  requireSDK.resolve('typescript/async')
);

let parent: SdkSnapshot | undefined;
let updating = false;
const childOwners = new WeakMap<object, SdkSnapshot>();
function activeChild(receiver: object) {
  const owner = childOwners.get(receiver);
  if (!owner) return false;
  assert.equal(
    owner,
    parent,
    'A retired child cannot verify the current input'
  );
  return true;
}
let active: PhaseWork | undefined;
type Create = (params: CreateSnapshotParams) => Promise<SdkSnapshot>;
function snapshots<K extends 'createSnapshot' | 'update'>(
  prototype: Record<K, Create>,
  method: K
) {
  const original = prototype[method];
  const wrapped: Create = async function (this: object, params) {
    const row = active;
    const start = performance.now();
    const snapshot = await original.call(this, params);
    if (!row) {
      return snapshot;
    }
    const duration = performance.now() - start;
    row.snapshotRequests++;
    if (params?.ensurePrograms && !params.createPrograms?.length) {
      assert.ok(typeof params.ensurePrograms !== 'boolean');
      assert.equal(method, 'update');
      assert.ok(parent && this === parent);
      assert.equal(params.fileSystem?.kind, 'layer');
      assert.equal(params.ensurePrograms.length, 1);
      if (snapshot === parent) {
        assert.ok(updating);
        row.sameSnapshot++;
        return snapshot;
      }
      const [id] = params.ensurePrograms;
      const base = parent.getProject(id);
      const project = snapshot.getProject(id);
      assert.ok(
        base &&
          project &&
          base.program !== project.program &&
          base.checker !== project.checker
      );
      if (!updating) {
        childOwners.set(project.checker, parent);
        childOwners.set(project.program, parent);
        row.childCreations++;
        row.childSnapshotMs += duration;
        return snapshot;
      }
      row.mainUpdates++;
    } else if (
      params?.fileSystem?.kind !== 'layer' ||
      !params.createPrograms?.length
    ) {
      // Configuration loading and supplementary metadata have separate lifetimes.
      row.otherCreations++;
      return snapshot;
    }
    assert.notEqual(snapshot, this);
    parent = snapshot;
    row.mainCreations++;
    row.mainSnapshotMs += duration;
    return snapshot;
  };
  Object.assign(prototype, {[method]: wrapped});
}
snapshots(API.prototype, 'createSnapshot');
snapshots(Snapshot.prototype, 'update');

const resolve = ModuleResolver.prototype.resolveModuleName;
ModuleResolver.prototype.resolveModuleName = function (...args) {
  if (active) {
    active.directoryResolutions++;
  }
  return resolve.apply(this, args);
};
const compare = Checker.prototype.isTypeAssignableTo;
Checker.prototype.isTypeAssignableTo = async function (...args) {
  const row = active;
  if (!row) {
    return compare.apply(this, args);
  }
  const child = activeChild(this);
  row[child ? 'childComparisons' : 'mainComparisons']++;
  const start = performance.now();
  try {
    return await compare.apply(this, args);
  } finally {
    row[child ? 'childComparisonMs' : 'mainComparisonMs'] +=
      performance.now() - start;
  }
};
const diagnostics = Program.prototype.getSemanticDiagnostics;
Program.prototype.getSemanticDiagnostics = async function (...args) {
  const row = active;
  if (!row || !activeChild(this)) {
    return diagnostics.apply(this, args);
  }
  row.childDiagnostics++;
  const start = performance.now();
  try {
    return await diagnostics.apply(this, args);
  } finally {
    row.childDiagnosticsMs += performance.now() - start;
  }
};

function empty() {
  return Object.fromEntries(workKeys.map((name) => [name, 0])) as PhaseWork;
}
export function observe(
  tag: string,
  arm: Arm,
  registry: () => RegistrySession | undefined
) {
  const phases = {} as Record<Phase, PhaseWork>;
  async function measure<T>(phase: Phase, run: () => Promise<T>) {
    const row = empty();
    const work: AnalyzerWork = {counts: {}, paths: [], decisions: []};
    const before = registry();
    const target = before?.current()?.byTagName(tag);
    await before?.resetTimingInfo();
    assert.equal(active, undefined);
    active = row;
    updating = phase.endsWith('Update');
    try {
      const value = await withAnalyzerWork(work, run);
      row.runs++;
      if (phase.endsWith('Update')) {
        assert.ok(target?.members.length);
        const next = before?.current()?.byTagName(tag);
        row[next?.members.length ? 'retainedTargets' : 'lostTargets']++;
      }
      const timing = await registry()?.getTimingInfo();
      assert.ok(timing?.enabled);
      for (const key of [
        'requestCount',
        'bytesReceived',
        'bytesSent',
        'sourceFilesFetched',
      ] as const) {
        row[key] += timing.totals[key];
      }
      for (const key of [
        'resolutionChecks',
        'indexFiles',
        'classCollections',
        'registrationChecks',
        'registrationReuses',
        'graphModules',
        'graphEdges',
        'enriched',
      ] as const) {
        const count = work.counts[key];
        assert.notEqual(count, undefined);
        row[key] += count!;
      }
      verifyPhase(phase, row, arm, 1);
      const total = (phases[phase] ??= empty());
      for (const key of workKeys) total[key] += row[key];
      return value;
    } finally {
      active = undefined;
      updating = false;
    }
  }
  return {
    phases,
    measure,
    version: requireSDK('typescript/package.json').version as string,
  };
}
