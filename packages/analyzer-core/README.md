# Analyze Lit templates with TypeScript 7

Install the analyzer in your Lit project.

```sh
pnpm add @ts7-lit-analyzer/analyzer-core@alpha
```

Run this ES module from the directory containing your `tsconfig.json`. Pass the path to a project file as the first argument, for example `node check.mjs src/view.ts`.

```js
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '@ts7-lit-analyzer/analyzer-core';

const file = process.argv[2] ?? 'valid.ts';
const registry = await createRegistrySession({
  mode: 'consumer',
  currentDirectory: process.cwd(),
  configFileName: 'tsconfig.json',
  eagerness: 'lazy',
});

try {
  const templates = createTemplateAnalysisSession(registry);
  const result = await templates.analyzeFile(file);
  console.log(result.diagnostics, result.issues);
  const index = await templates.indexFile(file);
  console.log(index.entries.map((entry) => entry.tagName));
} finally {
  await registry.dispose();
}
```

Diagnostics report template mistakes. Inspect issues even when there are no diagnostics because a missing input can make analysis incomplete. The markup index lists references in source order.

For unsaved files, update the registry with overlays and request fresh results. Cancel obsolete requests and await outstanding work before disposal. The [API guide](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/analyzer-core-api.md) covers overlays, cancellation, navigation, indexing and project settings.
