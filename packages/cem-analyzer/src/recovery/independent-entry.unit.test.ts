import assert from 'node:assert/strict';
import {test} from 'vitest';
import {ModuleKind} from 'typescript/async';
import type {
  ModuleGraph,
  ModuleDependency,
  ModuleRecord,
} from '../graph/module-graph.js';
import {independentEntry} from './independent-entry.js';

function route(
  name: string,
  folder = '/app/node_modules/' + name
): ModuleDependency {
  return {
    moduleSpecifier: name,
    sideEffectOnly: true,
    resolutionMode: ModuleKind.ESNext,
    resolutionInputs: [folder + '/package.json'],
    resolvedFileName: folder + '/index.d.ts',
  };
}
const first = route('cards');
const second = route('buttons');
const added = new Set([second.resolvedFileName!]);
function graph(
  imports: ModuleDependency[],
  extra?: Partial<ModuleRecord>
): ModuleGraph {
  const modules: ModuleRecord[] = [
    {fileName: '/app/a.ts', provenance: [], dependencies: imports},
    {fileName: first.resolvedFileName!, provenance: [], dependencies: []},
  ];
  if (extra)
    modules.push({
      fileName: second.resolvedFileName!,
      provenance: [],
      dependencies: [],
      ...extra,
    });
  return {modules, rootFiles: ['/app/a.ts'], unresolvedModules: []};
}

test('either position of an isolated side-effect entry preserves existing routes', () => {
  for (const order of [
    [first, second],
    [second, first],
  ]) {
    assert.equal(
      independentEntry(graph([first]), graph(order, {}), added)?.entry,
      second
    );
  }
});

test('a competing route, repaired miss, changed mode or different installation needs reconciliation', () => {
  const existing = graph([first]);
  for (const candidate of [
    graph([first, second, second], {}),
    graph([first, {...second, moduleSpecifier: './local.js'}], {}),
    graph([{...first, resolutionMode: ModuleKind.CommonJS}, second], {}),
    graph([route('cards', '/other/node_modules/cards'), second], {}),
    graph([first, second], {dependencies: [first]}),
    graph([first, second], {referencePaths: ['/app/augment.d.ts']}),
    graph([first, second], {
      dependencies: [{moduleSpecifier: 'missing', resolutionMode: undefined}],
    }),
  ])
    assert.equal(independentEntry(existing, candidate, added), undefined);
  const missing = graph([
    first,
    {moduleSpecifier: 'buttons', resolutionMode: ModuleKind.ESNext},
  ]);
  assert.equal(
    independentEntry(missing, graph([first, second], {}), added),
    undefined
  );
});
