import assert from 'node:assert/strict';
import {test} from 'vitest';
import {lookup} from './lookup.js';
import type {ModuleGraph} from './module-graph.js';

test('only current resolutions to the declaration contribute package names', () => {
  const declaration = '/pkg/index.d.ts';
  const base = {
    moduleSpecifier: 'pkg',
    resolutionMode: undefined,
    resolvedFileName: declaration,
  };
  const graph: ModuleGraph = {
    rootFiles: ['/app.ts'],
    unresolvedModules: [],
    modules: [
      {
        fileName: '/app.ts',
        provenance: [],
        dependencies: [
          base,
          {...base, packageName: 'first'},
          {...base, moduleSpecifier: 'alias', packageName: 'first'},
          {
            ...base,
            packageName: 'other',
            resolvedFileName: '/other.d.ts',
            implementationFileName: declaration,
          },
        ],
      },
      {
        fileName: declaration,
        packageName: 'stale',
        provenance: [],
        dependencies: [],
      },
    ],
  };
  const names = lookup(graph).resolvedPackageNames(declaration);
  assert.deepEqual(names, ['first']);
  assert.ok(Object.isFrozen(names));
  const next = lookup({
    ...graph,
    modules: [
      ...graph.modules,
      {
        fileName: '/second.ts',
        provenance: [],
        dependencies: [{...base, packageName: 'second'}],
      },
    ],
  });
  assert.deepEqual(next.resolvedPackageNames(declaration), ['first', 'second']);
  assert.deepEqual(lookup(graph).resolvedPackageNames(declaration), ['first']);
});
