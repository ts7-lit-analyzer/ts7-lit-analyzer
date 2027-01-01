import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';

// Isolate the open-tag wait in the built core for one fixed HTML position.
// This process never serves editor requests or applies completion edits.
const early = process.argv.includes('--early');
const root = resolve('tests/fixtures/reference/apps/catalog');
const file = resolve(root, 'src/main.ts');
const text = await readFile(file, 'utf8');
const offset = text.indexOf('<shop-navigation') + 1;
assert.ok(offset > 0);

let skipped = 0;
const hook = registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    if (!early || !url.endsWith('/template/markup-features.js')) return result;
    const source = String(result.source);
    const wait = 'await input.checks.dependencies()';
    assert.equal(source.split(wait).length, 2);
    skipped++;
    return {
      ...result,
      source: source.replace(
        wait,
        '(globalThis.skipCatalog ? undefined : await input.checks.dependencies())'
      ),
    };
  },
});

const {createRegistrySession, createTemplateAnalysisSession} =
  await import('../../../packages/analyzer-core/dist/index.js');
const registry = await createRegistrySession({
  mode: 'consumer',
  configFileName: resolve(root, 'tsconfig.json'),
  currentDirectory: root,
  eagerness: 'lazy',
});
try {
  const session = createTemplateAnalysisSession(registry, {
    htmlTemplateTags: ['html'],
  });
  const names = async () => {
    const items = await session.complete(file, offset);
    const labels = items
      .map((item) => item.label)
      .filter((label) => label.includes('-'))
      .sort();
    assert.ok(labels.includes('shop-navigation'));
    return labels;
  };
  globalThis.skipCatalog = early;
  const first = await names();
  globalThis.skipCatalog = false;
  const settled = await names();
  assert.equal(skipped, Number(early));
  assert.ok(first.every((name) => settled.includes(name)));
  assert.deepEqual(await names(), settled);
  console.log(JSON.stringify({first: first.length, settled}));
} finally {
  delete globalThis.skipCatalog;
  hook.deregister();
  await registry.dispose();
}
