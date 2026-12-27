# Discover Web Components with TypeScript 7

```sh
pnpm add @ts7-lit-analyzer/cem-analyzer@alpha
```

Run this standalone ES module with Node.js. The example creates an in-memory project with one custom element.

```js
import {
  createDiscoverySession,
  createRegistryView,
} from '@ts7-lit-analyzer/cem-analyzer';

const fileName = '/virtual/index.ts';
const session = await createDiscoverySession({
  mode: 'standalone',
  currentDirectory: '/virtual',
  rootFiles: [fileName],
  files: [
    {
      fileName,
      text: `export class Counter extends HTMLElement { count = 0; }
customElements.define('ui-counter', Counter);`,
    },
  ],
});

try {
  const view = createRegistryView(await session.collect());
  const counter = view.byTagName('ui-counter');
  console.log(counter?.declaration.tagName, view.issues);
} finally {
  await session.dispose();
}
```

Expect `ui-counter`. Inspect the registry issues and each component's analysis issues before treating missing metadata as evidence of absence. Create a fresh view after each update. See the [registry guide](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/component-registry.md) for lookup and completeness rules.
