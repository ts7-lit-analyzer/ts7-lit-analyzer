import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  ruleIds,
  ruleProfile,
} from '@ts7-lit-analyzer/analyzer-core/project-settings';
import {builtins} from '../dist/template/rules/builtins.js';

import {
  analyzerPackageVersion,
  type AnalyzerCodeFix,
  type AnalyzerCodeFixAction,
  type AnalyzerConfig,
  type AnalyzerDiagnostic,
  type SourceRange,
} from '@ts7-lit-analyzer/analyzer-core';

test('exports the analyzer package version', () => {
  assert.equal(
    analyzerPackageVersion,
    JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ).version
  );
});

test('project settings accept exactly the built-in rules', () => {
  assert.deepEqual(ruleIds.toSorted(), builtins.map(({id}) => id).sort());
  assert.equal(new Set(ruleIds).size, ruleIds.length);
  assert.ok(Object.isFrozen(ruleIds));
  const rules = Object.fromEntries(ruleIds.map((id) => [id, 'warn']));
  assert.deepEqual(ruleProfile({rules}).rules, rules);
});

test('exports the analyzer TypeScript contracts', () => {
  const config: AnalyzerConfig = {strict: true};
  const range: SourceRange = {start: 0, end: 10};
  const diagnostic: AnalyzerDiagnostic = {
    source: 'test',
    message: 'example diagnostic',
    fileName: '/virtual/index.ts',
    range,
    severity: 'error',
  };
  const action: AnalyzerCodeFixAction = {newText: 'replacement'};
  const fix: AnalyzerCodeFix = {actions: [action]};

  assert.deepEqual(
    {config, range, diagnostic, action, fix},
    {
      config: {strict: true},
      range: {start: 0, end: 10},
      diagnostic: {
        source: 'test',
        message: 'example diagnostic',
        fileName: '/virtual/index.ts',
        range,
        severity: 'error',
      },
      action: {newText: 'replacement'},
      fix: {actions: [{newText: 'replacement'}]},
    }
  );
});
