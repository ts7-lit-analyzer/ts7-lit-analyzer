# What Lit renders for map, cache, keyed and until

Does the checker expose enough information to prove the child values in [#115](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/115)? **Yes, for these four direct calls.** The checker retains the callback result for `map`, the value passed to `cache` and `keyed`, and the possible placeholder and fulfilled values for `until`. A bare `Generator<unknown>` or an opaque `DirectiveResult` lacks that evidence.

## What reaches a child part

The [legacy fixture](../../tests/fixtures/legacy/package.json) pins Lit 3.3.2 and resolves lit-html 3.3.3. Each `lit/directives/<name>.js` re-exports its counterpart in `lit-html`. Under NodeNext the declaration selected by TypeScript is `lit-html/development/directives/<name>.d.ts`. The table summarizes those declarations and the adjacent development JavaScript.

| Helper           | Public type                                                                                                                                      | Child behavior                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `map(items, f)`  | Takes `Iterable<T>` or `undefined` and `(value: T, index: number) => unknown`. Returns `Generator<unknown, void, unknown>`.                      | A synchronous generator yields each callback result with a zero-based index. An undefined input yields nothing. Lit gives every yielded item its own child part. The generator's completion value never renders.                                                  |
| `cache(v)`       | Takes `unknown` and returns `DirectiveResult<typeof CacheDirective>`. Its update on a `ChildPart` returns `unknown[]`.                           | Returns `[v]` so the value has its own movable child part. When switching templates, Lit stores and restores the previous part by template strings identity. A non-template value also goes through the child part.                                               |
| `keyed(k, v)`    | Takes an unknown key and a value of type `V`. Returns `DirectiveResult<typeof Keyed<V>>`. Its update on a `ChildPart` returns `V`.               | A key change under strict inequality resets the committed value, forcing a fresh commit even for the same template. The rendered value is `v`. The key supplies no child value.                                                                                   |
| `until(...args)` | For an argument tuple `T`, returns `DirectiveResult<typeof UntilDirective<T[number]>>`. Its update takes a general `Part` and returns `unknown`. | Scans in priority order, starting at index zero. The first synchronous value supplies the fallback. Without one, pending work returns `noChange`. A fulfillment can replace the display only while its promise is still present and outranks the displayed value. |

The browser update path in `until.js` recognizes non-primitives with a callable `then` and uses `Promise.resolve`. Its public `render` return type only unwraps `Promise` and misses the asynchronous writes through `setValue`. For example, `until(Promise.resolve(view), 'Loading')` can display both values. A later argument after a definite synchronous fallback cannot win. Rejection, disconnection and scheduling are separate runtime concerns.

## Browser observation

On 2026-12-26 the [browser probe](./2026-12-26-rendering-helpers-probes/browser.mjs) ran in a Chromium webview in VS Code 1.140.0 with Lit 3.3.2 and lit-html 3.3.3. The console version of the probe uses the same renders in a fresh document.

- Mapping `[2, 4]` to bold values plus their indices produced two nodes with text `2` and `5`. Mapping `undefined` left the container empty.
- Switching templates removed the first bold node from the container. Returning to the original template restored the same node with updated text.
- The same key kept the node. A new key replaced it even though the template came from the same call site.
- Two pending promises displayed `Loading`. Resolving the second and then the first produced `Fallback` and then `First`. A separate promise resolved after its replacement and left `New` on screen.

To reproduce in a disposable copy of the repository, run the following from the root after a frozen install. Open Playground on the local Vite server and inspect the console. The probe requires `Promise.withResolvers` and a fresh page with a `main` element. This covers one browser engine.

```sh
pnpm fixtures:reference
cp docs/research/2026-12-26-rendering-helpers-probes/browser.mjs tests/fixtures/reference/apps/playground/src/main.ts
pnpm --dir tests/fixtures/reference dev
```

## Checker evidence

The [Node probe](./2026-12-26-rendering-helpers-probes/run.mjs) checks the installed generator for laziness, value order, indices and an undefined input. It then supplies two in-memory sources alongside the saved issue file to a single TypeScript 7.1.0-beta program. One source contains the direct calls and controls, the other re-exports all four helpers. Only those calls are inspected. No TypeScript input executes.

- The checker resolved direct calls and re-exports to the same four Lit declarations. All four local names resolved to the consumer file.
- The inline callback in #115 had a single call signature returning `TemplateResult<1>`. The named callback declared to return `unknown` kept that type. The namespace call used an identity callback returning `number`. All three generators had the same public yield type, `unknown`.
- The cache wrapper erased the argument type. The keyed constructor produced `Keyed<TemplateResult<1>>`. The until constructor produced `UntilDirective<string | Promise<TemplateResult<1>>>`. Calling the checker's `getAwaitedType` on each original argument yielded `TemplateResult<1>` and the literal `"Loading"`. A `Promise<unknown>` control yielded `unknown`.
- In a generic function, awaiting `Promise<T>` produced `Awaited<T>`. The checker identified this result as an unresolved conditional type. It cannot establish that the fulfilled value renders.
- The constructor of `CacheDirective` retained its own symbol. The instantiated constructors of `Keyed` and `UntilDirective` had synthetic symbols. In all three cases, the single construct signature returned an instance whose class symbol matched the original module export after alias resolution.

## Reproduce the baseline

Use Node 26.12.1 and pnpm 12.14.0 from the repository root. The CLI comparison selects only `src/render.ts`, the sole configured source in the temporary strict NodeNext project. Dependencies and DOM libraries resolve through the [pinned fixture](../parity.md#reproducible-baseline). The probe's two extra sources exist only during the separate checker observation.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm fixtures:legacy
mkdir -p .test-dist
sample=$(mktemp -d .test-dist/rendering.XXXXXX)
mkdir "$sample/src"
cp tests/fixtures/legacy/package.json tests/fixtures/legacy/tsconfig.json "$sample/"
ln -s "$PWD/tests/fixtures/legacy/node_modules" "$sample/node_modules"
cat > "$sample/src/render.ts" <<'RENDER'
import {html} from 'lit';
import {map} from 'lit/directives/map.js';
import {cache} from 'lit/directives/cache.js';
import {keyed} from 'lit/directives/keyed.js';
import {until} from 'lit/directives/until.js';

const view = html`<span>OK</span>`;
html`<div>${map([1, 2], n => html`<b>${n}</b>`)}</div>`;
html`<div>${cache(view)}</div>`;
html`<div>${keyed(1, view)}</div>`;
html`<div>${until(Promise.resolve(view), 'Loading')}</div>`;
html`<div>${[view, view]}</div>`;
RENDER
node docs/research/2026-12-26-rendering-helpers-probes/run.mjs "$sample"
root=$PWD
(
  cd "$sample" || exit 1
  ./node_modules/.bin/lit-analyzer src/render.ts --strict --format list --noColor
  node "$root/packages/analyzer-cli/dist/bin.js" --format list --no-color src/render.ts
  node "$root/packages/analyzer-cli/dist/bin.js" --format list --no-color --fail-on-incomplete src/render.ts
)
```

With TypeScript 5.2.2, `lit-analyzer` 2.0.3 reported zero problems and exited 0. Its CLI offers no corresponding coverage report. At `9dfc3b6`, TS7 reported four incomplete checks and zero errors. The generator's unknown yield produced `binding-type-unavailable` at 8:13–8:48. The wrappers for `cache`, `keyed` and `until` each produced `unsupported-lit-binding-value` at 9:13–9:24, 10:13–10:27 and 11:13–11:52 respectively. The array passed. The exit status changed from 0 to 1 with `--fail-on-incomplete`.

## Scope

The [ordinary iterator lookup](../../packages/analyzer-core/src/template/semantics/targets.ts) skips completed branches. The [child check](../../packages/analyzer-core/src/template/semantics/parts.ts) leaves unknown yields incomplete. The [value resolver](../../packages/analyzer-core/src/template/semantics/values.ts) excludes built-in classes from generic custom directive inference. A verified child call supplies the missing evidence through the original callback or arguments. Like [conditional child evidence](./2026-12-26-inline-generic-inference.md), verification uses the exported value, direct receiver, selected declaration and package metadata. These checks cannot authenticate installed code.

- `map` needs one reliable callback signature when the input can yield items. An input proven to be `undefined` never calls the callback. A stored generator with unknown yields remains incomplete.
- `cache` and `keyed` pass the original content through existing child checks. The key supplies no content. Promises outside `until` receive ordinary child checks.
- `until` needs each reachable fulfillment and possible fallback. A higher-priority unknown fulfillment still matters when the fallback renders successfully. A `then` property typed as `string | number` or an optional number cannot be called, so the value wins synchronously. An optional callable keeps later arguments in play. The analyzer never waits for a promise or models rejection, connection state or timing.
- A declared `void` result can erase an actual runtime value. For example, TypeScript permits `const run: () => void = () => Promise.resolve(view)`. The four helpers leave this result incomplete, including an awaited `Promise<void>`. In `until(run(), placeholder)`, the placeholder remains reachable. A value proven to be `undefined` wins synchronously.
- For `cache`, `keyed` and `until` the wrapper must refer to the expected directive class from the helper module. A different class behind the same `DirectiveResult` wrapper supplies no proof of built-in behavior.
- A directly returned directive can retain placement and payload evidence. An opaque wrapper cannot establish the same facts. Other parts and custom directives retain their existing handling.

## Analyzer checks

With #115 the exact saved source above reported zero errors and no coverage gaps. Both invocations exited 0. The [eager and lazy regressions](../../tests/rendering-helpers.test.ts) exercise aliases, borrowed signatures, nested directives, uncertain alternatives, rule overrides and edits to a shared result. For example, `until(Promise.resolve(mystery), ref(createRef()))` with `mystery: unknown` keeps both the incomplete fulfillment and the misplaced placeholder on the original child range.

The [CLI checks](../../packages/analyzer-cli/e2e/playground.test.ts) select the [five examples](../../tests/fixtures/reference/apps/playground/examples/rendering.ts) as one exported array in the reference project. Default and strict profiles passed under both exit policies. The [unknown results](../../tests/fixtures/reference/apps/playground/examples/rendering-unknown.ts) produced two `binding-type-unavailable` issues at 7:15–7:41 and 8:15–8:57 with zero errors. Only `--fail-on-incomplete` changed the status from 0 to 1.

After building and preparing the reference, run the following from the root. The [editor driver](../../tests/editor/shared-card-driver.ts) introduces an independent property error, changes the fulfillment to `unknown` and restores it. It compares current coverage and Problems with fresh saved CLI runs. The last command requires the [desktop setup](../../tests/README.md#real-vs-code-runs).

```sh
pnpm exec vitest run --config tests/vitest.config.ts tests/rendering-helpers.test.ts
pnpm --filter @ts7-lit-analyzer/analyzer-cli test:e2e playground.test.ts
pnpm exec vitest run --config tests/vitest.config.ts tests/cli-vscode-parity.test.ts -t 'shared card'
```
