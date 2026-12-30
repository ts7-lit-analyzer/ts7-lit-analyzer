import assert from 'node:assert/strict';
import {test} from 'vitest';
import {residentControl, verifyResident} from './scenarios/resident.js';
import {verifyFinding, verifyPhase} from './resident-fixture.js';
import {render, type Report} from './reporting/report.js';
import {readReport} from './reporting/replay.js';
import {compareWork} from './reporting/work.js';

test('resident trials distinguish contextual checks and reject incomplete measurements', () => {
  const sizes = [4];
  for (const arm of ['plain', 'contextual'] as const) {
    const variant = residentControl(4, arm);
    const sample = variant.sample();
    const evidence = variant.observe();
    const measurements = Object.fromEntries(
      Object.entries(sample).map(([name, value]) => [
        variant.label + '.' + name,
        value,
      ])
    );
    const work = {[variant.label]: evidence};
    const verify = () => verifyResident([measurements], work, sizes, [arm]);
    const summary = verify();
    assert.ok(summary[variant.label + '.attributeUpdate']);
    assert.equal(evidence.phases.arrayUpdate.mainUpdates, 8);
    const head = {samples: [measurements], summary, observations: work};
    const report: Report = {
      schemaVersion: 2,
      command: ['pnpm', 'test:perf', 'resident'],
      selection: [],
      results: {
        resident: {status: 'measured', reason: 'verified', attempts: [{head}]},
      },
    };
    const replay = readReport(render(report, 'json'));
    const output = render(replay, 'markdown');
    assert.ok(
      output.includes(
        '| ' +
          variant.label +
          ' | head | ' +
          evidence.versions.node +
          ' | ' +
          evidence.versions.typescript +
          ' | ' +
          evidence.filesystem +
          ' | 4 |'
      )
    );
    assert.match(output, /Child diagnostics/);
    assert.ok(
      output.includes('| ' + variant.label + '.arrayAnalysis | head | 8 |')
    );
    replay.results.resident.attempts[0].base = head;
    const paired = render(replay, 'terminal').replace(/\s+/g, ' ');
    assert.ok(paired.includes(variant.label + '.arrayUpdate base 8 '));
    assert.ok(paired.includes(variant.label + '.arrayUpdate head 8 '));
    if (arm === 'contextual') {
      const missing = {...evidence.phases.warm, runs: 1, childDiagnostics: 0};
      assert.throws(() => verifyPhase('warm', missing, arm, 1));
    }
    const key = variant.label + '.arrayAnalysis';
    const original = measurements[key];
    delete measurements[key];
    assert.throws(verify);
    measurements[key] = original.slice(1);
    assert.throws(verify);
    for (const invalid of [
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      JSON.parse('null') as number,
    ]) {
      measurements[key] = [invalid, ...original.slice(1)];
      assert.throws(verify);
    }
    measurements[key] = original;
    const changes = evidence.phases.arrayUpdate;
    const valid = {...changes};
    changes.mainCreations = changes.snapshotRequests = 0;
    assert.throws(verify);
    Object.assign(changes, valid);
    const counts = evidence.phases.arrayAnalysis;
    const previous = counts.childCreations;
    counts.childCreations = arm === 'plain' ? 1 : 0;
    assert.throws(verify);
    counts.childCreations = previous;
    const copy = structuredClone(work);
    counts.requestCount++;
    assert.equal(
      compareWork(copy, work)[
        variant.label + '.phases.arrayAnalysis.requestCount'
      ].delta,
      1
    );
    delete (counts as Partial<typeof counts>).resolutionChecks;
    assert.throws(verify);
  }
}, 60000);

test('a late range shift, stale coverage or an error left after changing the dependency fails the control', () => {
  const dashboard = {
    fileName: 'dashboard.ts',
    text: "html\x60<x-card .count=${'bad'}></x-card>\x60",
  };
  const input = {
    dashboard,
    component: {fileName: 'card.ts', text: ''},
    mismatch: true,
  };
  const start = dashboard.text.indexOf('count');
  const error = {
    source: 'no-incompatible-type-binding',
    message: `Type '"bad"' is not assignable to 'number'.`,
    fileName: dashboard.fileName,
    severity: 'error' as const,
    range: {start, end: start + 5},
  };
  const clean = {diagnostics: [error], issues: []};
  verifyFinding(input, clean);
  assert.throws(() => verifyFinding({...input, mismatch: false}, clean));
  assert.throws(() =>
    verifyFinding(input, {
      ...clean,
      issues: [
        {
          code: 'binding-type-unavailable',
          message: 'stale',
          fileName: dashboard.fileName,
          range: error.range,
        },
      ],
    })
  );
  assert.throws(() =>
    verifyFinding(input, {
      ...clean,
      diagnostics: [{...error, range: {start: start + 1, end: start + 6}}],
    })
  );
});
