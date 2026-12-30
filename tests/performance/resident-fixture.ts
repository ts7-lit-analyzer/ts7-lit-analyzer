import assert from 'node:assert/strict';
import {symlinkSync, writeFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import type {
  RegistryView,
  TemplateAnalysisResult,
} from '../../packages/analyzer-core/dist/index.js';
import {largeProject} from './large.js';

export const arms = ['plain', 'contextual'] as const;
export type Arm = (typeof arms)[number];
export const operations = {
  cold: 1,
  warm: 20,
  attributeUpdate: 8,
  attributeAnalysis: 8,
  arrayUpdate: 8,
  arrayAnalysis: 8,
  dependencyUpdate: 1,
  dependencyAnalysis: 1,
  restoreUpdate: 1,
  restoreAnalysis: 1,
};
export type Phase = keyof typeof operations;

export function residentFixture(dir: string, count: number, arm: Arm) {
  assert.ok(Number.isSafeInteger(count) && count > 1);
  const {options, text} = largeProject(count);
  const tag = 'perf-card-' + (count - 1);
  const card = 'card-' + (count - 1) + '.ts';
  const write = (name: string, body: string) => {
    const fileName = join(dir, name);
    writeFileSync(fileName, body);
    return {fileName, text: body};
  };
  symlinkSync(
    join(options.currentDirectory, 'node_modules'),
    join(dir, 'node_modules'),
    'dir'
  );
  write('package.json', JSON.stringify({type: 'module'}));
  const config = write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: 'ESNext',
        module: 'NodeNext',
        types: [],
      },
      include: ['*.ts'],
    })
  );
  const items = arm === 'contextual' ? "('red' | 'blue')[]" : 'string[]';
  const sources = options.files.slice(0, -1);
  assert.equal(sources.length, count);
  for (const source of sources.slice(0, -1)) {
    write(basename(source.fileName), source.text);
  }
  const last = sources.at(-1)!;
  assert.equal(basename(last.fileName), card);
  const component = write(
    card,
    last.text.replace('count = 0;', 'colors: ' + items + ' = []; count = 0;') +
      "\ndeclare global { interface HTMLElementTagNameMap { '" +
      tag +
      "': Card" +
      (count - 1) +
      ' } }'
  );
  const dashboard = write(
    'dashboard.ts',
    text.replace(' .count=', ' data-note="a" .colors=${[\'red\']} .count=')
  );
  const attribute = dashboard.text.replace(
    'data-note="a"',
    'data-note="longer \u{1f4a1}"'
  );
  const array = dashboard.text.replace("['red']", "['blue', 'red']");
  const changed = component.text.replace('count = 0;', "count = '';");
  assert.notEqual(changed, component.text);
  assert.notEqual(array, dashboard.text);
  assert.notEqual(attribute, dashboard.text);
  const state = (text: string, dependency = component.text) => ({
    dashboard: {...dashboard, text},
    component: {...component, text: dependency},
    mismatch: dependency === component.text,
  });
  return {
    configFileName: config.fileName,
    count,
    tag,
    states: {
      original: state(dashboard.text),
      attribute: state(attribute),
      array: state(array),
      dependency: state(dashboard.text, changed),
    },
  };
}

type Fixture = ReturnType<typeof residentFixture>;
export type State = Fixture['states']['original'];

type Findings = Pick<TemplateAnalysisResult, 'issues' | 'diagnostics'>;
export function verifyFinding({dashboard, mismatch}: State, result: Findings) {
  assert.deepEqual(result.issues, []);
  assert.equal(
    result.diagnostics.length,
    Number(mismatch),
    JSON.stringify(result.diagnostics)
  );
  if (!mismatch) {
    return;
  }
  const [diagnostic] = result.diagnostics;
  const start = dashboard.text.indexOf('.count=') + 1;
  assert.ok(start > 0);
  assert.equal(diagnostic.source, 'no-incompatible-type-binding');
  assert.equal(diagnostic.severity, 'error');
  assert.equal(
    diagnostic.message,
    `Type '"bad"' is not assignable to 'number'.`
  );
  assert.equal(diagnostic.fileName, dashboard.fileName);
  assert.deepEqual(diagnostic.range, {start, end: start + 5});
}

export function evidence(
  fixture: Fixture,
  input: State,
  results: readonly TemplateAnalysisResult[],
  view: RegistryView | undefined
) {
  assert.ok(view);
  assert.equal(results.length, 1);
  const [result] = results;
  assert.equal(result.fileName, input.dashboard.fileName);
  assert.equal(result.snapshotId, view.snapshotId);
  assert.equal(result.projectId, view.project.id);
  assert.equal(result.generation, view.generation);
  assert.deepEqual(
    view.overlayFiles.toSorted(),
    [input.dashboard.fileName, input.component.fileName].sort()
  );
  assert.equal(result.documents.length, 1);
  const [document] = result.documents;
  assert.ok(
    document.virtualText.includes(
      input.dashboard.text.includes('longer')
        ? 'longer \u{1f4a1}'
        : 'data-note="a"'
    )
  );
  const colors = document.bindings.find((b) => b.name === 'colors');
  assert.ok(colors);
  const [range] = colors.expressionRanges;
  assert.equal(
    input.dashboard.text.slice(range.start, range.end),
    input.dashboard.text.includes("['blue'") ? "['blue', 'red']" : "['red']"
  );
  assert.ok(
    view.byTagName(fixture.tag)?.members.some((m) => m.memberName === 'count')
  );
  verifyFinding(input, result);
  return {
    diagnostics: result.diagnostics,
    issues: result.issues,
    documents: result.documents,
  };
}

export const workKeys = [
  'runs',
  'snapshotRequests',
  'mainCreations',
  'mainUpdates',
  'otherCreations',
  'sameSnapshot',
  'childCreations',
  'mainComparisons',
  'childComparisons',
  'childDiagnostics',
  'requestCount',
  'bytesReceived',
  'bytesSent',
  'sourceFilesFetched',
  'resolutionChecks',
  'directoryResolutions',
  'indexFiles',
  'classCollections',
  'registrationChecks',
  'registrationReuses',
  'graphModules',
  'graphEdges',
  'enriched',
  'lostTargets',
  'retainedTargets',
  'mainSnapshotMs',
  'childSnapshotMs',
  'mainComparisonMs',
  'childComparisonMs',
  'childDiagnosticsMs',
] as const;
export type PhaseWork = Record<(typeof workKeys)[number], number>;
export type WorkEvidence = {
  count: number;
  arm: Arm;
  filesystem: string;
  versions: {node: string; typescript: string};
  freshStates: number;
  phases: Record<Phase, PhaseWork>;
};

/** Verify each measured operation before folding it into the phase totals. */
export function verifyPhase(
  name: Phase,
  sample: PhaseWork,
  arm: Arm,
  runs: number
) {
  assert.deepEqual(Object.keys(sample).sort(), workKeys.toSorted());
  for (const key of workKeys) {
    const value = sample[key];
    assert.ok(Number.isFinite(value) && value >= 0, key);
    if (!key.endsWith('Ms')) assert.ok(Number.isSafeInteger(value), key);
  }
  assert.equal(sample.runs, runs);
  assert.equal(
    sample.snapshotRequests,
    sample.mainCreations +
      sample.childCreations +
      sample.otherCreations +
      sample.sameSnapshot
  );
  const update = name.endsWith('Update');
  assert.equal(sample.lostTargets + sample.retainedTargets, update ? runs : 0);
  assert.ok(sample.mainUpdates <= sample.mainCreations);
  if (update || name === 'cold') assert.ok(sample.mainCreations >= runs);
  else assert.equal(sample.mainCreations, 0);
  if (!update) assert.ok(sample.mainComparisons >= runs);
  if (arm === 'plain' || update) {
    assert.equal(
      sample.childCreations + sample.childComparisons + sample.childDiagnostics,
      0
    );
  } else {
    assert.equal(sample.childCreations, name === 'warm' ? 0 : runs);
    assert.ok(
      sample.childDiagnostics >= runs && sample.childComparisons >= runs
    );
  }
}
