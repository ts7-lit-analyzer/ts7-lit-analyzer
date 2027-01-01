import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {API, ModuleKind, ModuleResolutionKind} from 'typescript/async';
import {createFileSystem} from 'typescript/fs';
import {withAnalyzerWork} from '../../../packages/cem-analyzer/dist/embedded.js';
import {createDiscoverySession} from '../../../packages/cem-analyzer/dist/session/index.js';
import {
  DependencyCatalog,
  DependencyTags,
} from '../../../packages/cem-analyzer/dist/registry/dependency-tags.js';

// These observations deliberately include the first query after a transition.
async function measure(operation) {
  const work = {counts: {}, paths: [], decisions: []};
  await withAnalyzerWork(work, operation);
  return work.counts;
}

async function scope(size, extend) {
  const files = Array.from({length: size}, (_, i) => ({
    fileName: '/virtual/item' + i + '.ts',
    text: `export class Item${i} extends HTMLElement { value = ${i}; }
customElements.define("x-item-${i}", Item${i});`,
  }));
  const session = await createDiscoverySession({
    mode: 'standalone',
    currentDirectory: '/virtual',
    eagerness: 'lazy',
    collectTiming: true,
    retentionBound: 1,
    rootFiles: files.map((file) => file.fileName),
    files,
  });
  try {
    const initial = await session.collectScope([files[0].fileName]);
    const [first, second] = initial.components.map(
      (c) => c.declarationEvidence.id
    );
    assert.ok(first !== undefined && second !== undefined);
    const old = await session.enrich([first]);
    const {indexFiles, strategyFiles, sourceLookups} = await measure(
      async () => {
        if (extend) await session.collectScope([files[1].fileName]);
        const current = await session.enrich([second]);
        assert.equal(current.components[0], old.components[0]);
        const member = await session.getMemberType(second, 'value');
        assert.equal(member?.text, 'number');
      }
    );
    console.log({size, extend, indexFiles, strategyFiles, sourceLookups});
  } finally {
    await session.dispose();
  }
}

async function catalog() {
  const api = new API({runExternalCode: false, collectTiming: true});
  const files = Array.from({length: 16}, (_, i) =>
    resolve('tests/fixtures/reference/apps/catalog/src/consumer-' + i + '.ts')
  );
  try {
    const snapshot = await api.createSnapshot({
      fileSystem: createFileSystem(files.map((file) => [file, 'export {};'])),
      createPrograms: [
        {
          rootFiles: files,
          compilerOptions: {
            noLib: true,
            module: ModuleKind.ESNext,
            moduleResolution: ModuleResolutionKind.Bundler,
            types: [],
          },
        },
      ],
    });
    try {
      const program = snapshot.operation.createdPrograms[0];
      const tags = new DependencyTags(api, new Map());
      let reads = 0;
      tags.options = {
        observe(kind) {
          if (kind === 'reads') reads++;
        },
      };
      const first = await tags.forFile(program, files[0]);
      assert.ok(
        reads && first.tags.size,
        'Prepare the reference fixture first'
      );
      for (const observed of [false, true]) {
        const owner = new AbortController();
        // Simulate the lifetime of a continuous watch on a fixed fixture.
        if (observed) first.watched(owner.signal);
        for (const size of [1, files.length]) {
          reads = 0;
          await api.resetTimingInfo();
          const {artifactChecks} = await measure(async () => {
            for (const path of files.slice(0, size)) {
              assert.equal(await tags.forFile(program, path), first);
            }
          });
          const requests = (await api.getTimingInfo()).totals.requestCount;
          console.log({observed, size, artifactChecks, reads, requests});
        }
        const route = await measure(() => assert.ok(tags.validRoute(first)));
        console.log({observed, routeChecks: route.artifactChecks});
        owner.abort();
      }
    } finally {
      await snapshot.dispose();
    }
  } finally {
    await api.close();
  }
}

for (const size of [10, 100]) {
  await scope(size, false);
  await scope(size, true);
}
await catalog();

async function selection() {
  const {analyzeSelection} =
    await import('../../../packages/analyzer-cli/dist/analysis.js');
  const {configure} =
    await import('../../../packages/analyzer-cli/dist/options.js');
  const root = resolve('tests/fixtures/reference/apps/catalog');
  const files = [
    'src/selection-total.ts',
    'src/selection-preview.ts',
    'src/main.ts',
  ];
  const flags = {strict: true, format: 'code', color: false};
  const config = configure(resolve(root, 'tsconfig.json'), flags);
  const original = DependencyCatalog.prototype.current;
  const calls = [];
  DependencyCatalog.prototype.current = function (...args) {
    if (!this.owner) return original.apply(this, args);
    const work = {counts: {}, paths: [], decisions: []};
    const result = withAnalyzerWork(work, () => original.apply(this, args));
    calls.push({checks: work.counts.artifactChecks, valid: result});
    return result;
  };
  try {
    for (const size of [1, 2, 3]) {
      calls.length = 0;
      const result = await analyzeSelection(
        root,
        files.slice(0, size),
        config,
        flags
      );
      console.log({
        size,
        checked: result.fileCount,
        findings: result.diagnostics.map((d) => d.source),
        calls,
      });
    }
  } finally {
    DependencyCatalog.prototype.current = original;
  }
}
await selection();
