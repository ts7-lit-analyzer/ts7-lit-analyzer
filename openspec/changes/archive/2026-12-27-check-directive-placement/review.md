# Review of directive placement and repeat coverage

[Issue #115](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/115) · Working changes on `2aad97f`. R1 is fixed locally. R2 through R4 are tracked for beta. Keep argument diagnostics in TypeScript, strict receiving-property checks in core and a separate incomplete-coverage policy.

The [second review](#second-review) below supersedes the original disposition. The first review is retained for comparison.

## Merge blockers

### P1. Genuine Lit exports lose existing errors

**Retest.** The original example now produces four errors on the intended ranges. See R1 for remaining receiver forms.

[values.ts](../../../../packages/analyzer-core/src/template/semantics/values.ts#L64) calls [hasDirectCallee](../../../../packages/analyzer-core/src/template/semantics/nodes.ts#L37) before checking placement or unwrapping `live`. The guard rejects nested namespace exports and optional calls on definite imports.

```ts
// barrel.ts
export * as l from 'lit/directives/live.js';
export * as r from 'lit/directives/ref.js';
export * as c from 'lit/directives/cache.js';
```

```ts
// consumer.ts
import {html} from 'lit';
import * as d from './barrel.js';
import {live} from 'lit/directives/live.js';
import {createRef} from 'lit/directives/ref.js';

const r = createRef();
html`<input .value=${d.l.live(42)} />`;
html`<input .value=${live?.(42)} />`;
html`<div>${d.r.ref(r)}</div>`;
html`<div title=${d.c.cache(42)}></div>`;
```

The base reports two incompatible writes and one misplaced directive, with incomplete coverage for `cache`. The changed CLI reports four incomplete checks and zero errors. With `--strict` the exit status changes from 1 to 0. TypeScript accepts all four expressions.

Trace namespace exports back to the imported module and recognize optional calls on definite canonical exports. Keep borrowed namespaces opaque. Test both discovery modes, original ranges, muted rules and a local object typed as the module. Expect two property errors and two placement errors under the new contract.

### P2. The placement and renderer checks accept insufficient declaration evidence

**Retest.** The copied cache declaration now passes and both altered repeat calls report incomplete coverage. See R3 and R4 for variants with a manifest.

[values.ts](../../../../packages/analyzer-core/src/template/semantics/values.ts#L51) dispatches placement on a matching path and symbol name before confirming package ownership. In a separate fixture with no `lit-html/package.json`, use this declaration and consumer.

```ts
// node_modules/lit-html/directives/cache.d.ts
export declare const cache: (value: string) => string;
```

```ts
import {html} from 'lit';
import {cache} from './node_modules/lit-html/directives/cache.js';

html`<div title=${cache('hi')}></div>`;
```

The changed CLI flags the ordinary string in `title`. The base accepts it. Check module and package provenance before applying the placement table, independently of call validity. A misplaced real `cache(...args)` should still fail.

[rendering.ts](../../../../packages/analyzer-core/src/template/semantics/rendering.ts#L38) also accepts an altered export in a fixture with a package manifest identifying `lit-html` version 3.3.3.

```ts
// node_modules/lit-html/directives/repeat.d.ts
export declare const repeat: (items: number[], key: () => unknown) => unknown;
```

```ts
import {html} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {repeat} from 'lit-html/directives/repeat.js';

html`<div>${repeat([1], () => ref())}</div>`;
html`<div>${repeat([1], () => 1)}</div>`;
```

The changed CLI flags `ref()` in the first call and reports complete coverage for the second. The base accepted both indiscriminately. Neither declaration proves the callback renders children. Require evidence for the supported `RepeatDirectiveFn` declaration and overloads before interpreting a callback. Leave both results incomplete when evidence is missing. Extend the [copied and altered declaration tests](../../../../tests/rendering-helpers.test.ts#L328) in both discovery modes.

### P2. A reachable fallback disappears with strictNullChecks disabled

**Retest.** The example now reports incomplete coverage with either nullability setting. See R2 for a placement violation on that fallback.

[rendering.ts](../../../../packages/analyzer-core/src/template/semantics/rendering.ts#L59) chooses the third callback using its inferred type. Lit selects the second callback whenever the third argument evaluates to `undefined`.

```ts
import {html} from 'lit';
import {repeat} from 'lit/directives/repeat.js';

declare const cond: boolean;
declare const unknownResult: unknown;
const maybe = cond ? () => 'ok' : undefined;

html`<div>${repeat([1], () => unknownResult, maybe)}</div>`;
```

With `strictNullChecks: true`, the changed CLI reports one incomplete check and exits 1 with `--strict --fail-on-incomplete`. With it disabled the compiler drops the undefined alternative and the CLI exits 0. The base also missed this case. This is a remaining gap against the new requirement to retain reachable uncertainty.

Require evidence of a definite third renderer when nullability information is unavailable. Preserve incomplete coverage for uncertain selection. Test both compiler settings with the conditional above, explicit `undefined` and a definite third callback whose key returns an unknown value.

## Follow-ups

### Preserve evidence for directly nested repeat expressions

**Retest.** The first example passes and the second reports misplaced ref on the outer child expression.

[Rendering callback analysis](../../../../packages/analyzer-core/src/template/semantics/rendering.ts#L205) discards the expression of an inferred arrow returning `unknown` before the resolver can inspect a nested helper.

```ts
import {html} from 'lit';
import {repeat} from 'lit/directives/repeat.js';
import {ref} from 'lit/directives/ref.js';

html`<div>${repeat([1], () => repeat([1], (n) => n))}</div>`;
html`<div>${repeat([1], () => repeat([1], () => ref()))}</div>`;
```

Both now report incomplete coverage. The base skipped both. Pass the direct expression to the resolver for verified nested helpers. Test for complete coverage in the first case and one placement error in the second. Keep arbitrary unknown results incomplete.

### Isolate the CLI exit policy in an automated test

**Retest.** The [isolated CLI test](../../../../packages/analyzer-cli/e2e/configuration.test.ts#L273) now verifies both forms, exact ranges, edits and exit policies and passed again.

The [editor scenario](../../../../tests/editor/shared-card-driver.ts#L532) checks saved CLI counts for the two-argument form. An independent property error already forces exit 1. Add a CLI-only test containing just the [two repeat examples](../../../../docs/parity.md#rendering-helpers-in-child-parts). Assert exact coverage codes and ranges, zero errors and both exit policies. Changing the renderer from unknown to a template and back should give counts of 2, 0 and 2. A manual replay passed with exit codes 0, 0 and 0 under `--strict` and 1, 0 and 1 with the additional flag.

## Verification

- Compared the built working CLI with the build at `94a1d29`. The core and CLI package trees match `2aad97f`. The example projects passed TypeScript checking.
- The focused Lit rules, conditional children and rendering helper suites passed all 106 tests. The new edge cases above were checked separately with the CLI.
- The earlier full workspace and editor runs and paired template, edit and Catalog measurements cover the same implementation. This review did not rerun them.

## Second review

All original reproductions now behave as requested. The following findings apply to the revised working tree on `2aad97f`, including the new `lit-exports.ts`. The base CLI comparison uses the same package trees as in the first review. The maintainer deferred R2, R3 and R4 to `1.0.0-beta`.

### R1. P1. Genuine namespace aliases silently lose entire templates

The reviewed `hasDirectReference` required each receiver to resolve directly to a source file. The declaration of an immutable local alias is a variable. Even parentheses around the imported namespace can interrupt resolution.

```ts
import * as tags from 'lit';

const lit = tags;
lit.html`<input .value=${42} />`;
lit.css`div { invalid-color: red; }`;
lit.svg`<rect .id=${42} />`;
```

The base CLI reports three errors. The revised CLI exits 0 even with `--strict --fail-on-incomplete` and reports no coverage gaps. Both of the following genuine imports also lose their diagnostics.

```ts
const lit = await import('lit');
lit.html`<input .value=${42} />`;
(await import('lit')).html`<input .value=${42} />`;
```

<!-- prettier-ignore -->
```ts
import * as tags from 'lit';
import * as inputs from 'lit/directives/live.js';

(tags).html`<input .value=${42} />`;
tags!.svg`<rect .id=${42} />`;
tags.html`<input .value=${(inputs).live(42)} />`;
```

The directive case degrades to incomplete coverage. Unwrap transparent receiver syntax at every step. Follow immutable initializers back to a verified namespace or resolved literal dynamic import with cycle protection. Test all three languages and directive calls in eager and lazy modes. Keep negative controls for borrowed types, mutable aliases and unresolved imports. Verify the CLI error exit and original ranges.

**Fixed locally.** [Receiver verification](../../../../packages/analyzer-core/src/template/semantics/lit-exports.ts#L40) now traces the value back to its module. All three CLI reproductions match the base output exactly with three, two and three errors respectively. Each exits 1 with no coverage gaps. [Core tests](../../../../tests/rendering-helpers.test.ts) exercise both discovery modes and [CLI tests](../../../../packages/analyzer-cli/e2e/configuration.test.ts) check the original ranges.

### R2. Deferred to beta in [#141](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/141)

An optional third renderer can hide an invalid fallback. This case is outside the merge criteria for #115.

[Renderer selection](../../../../packages/analyzer-core/src/template/semantics/rendering.ts#L71) considers only an absent or definitely undefined third argument when selecting the second callback. With strict null checks, [the union guard](../../../../packages/analyzer-core/src/template/semantics/rendering.ts#L302) then abandons the entire call.

```ts
import {html} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {repeat} from 'lit/directives/repeat.js';

declare const ready: boolean;
declare const mystery: unknown;
const maybe = ready ? () => 'ok' : undefined;
const uncertain = ready ? () => mystery : undefined;

html`<div>${repeat([1], () => ref(), maybe)}</div>`;
html`<div>${repeat([1], () => ref(), uncertain)}</div>`;
```

The base skipped both. The revised CLI reports two incomplete checks, zero placement errors and exit 0 under `--strict`. When the third argument is undefined, Lit renders the second callback. Both calls have a reachable element-only directive. This is a remaining [rule ownership gap](specs/lit-binding-rules/spec.md#scenario-nested-evidence-preserves-precedence).

Check both reachable outcomes when the third argument can be undefined. Preserve placement on the original child range and retain the independent unknown result in the second example. Test muted placement, a definite third renderer that excludes the key, and explicit undefined. Avoid inventing an undefined branch for a definite callback.

### R3. P2. A changed callback contract passes the overload check

Deferred to beta in [#142](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/142).

[repeatSignature](../../../../packages/analyzer-core/src/template/semantics/rendering.ts#L211) compares the names of generic references. In an isolated package fixture, keep the three supported overload declarations and change only the callback alias.

```diff
-export type ItemTemplate<T> = (item: T, index: number) => unknown;
+export type ItemTemplate<T> = (item: T, index: number) => void;
```

```ts
import {html} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {repeat} from 'lit-html/directives/repeat.js';

html`<div>${repeat([1], () => ref())}</div>`;
html`<div>${repeat([1], () => 'ok')}</div>`;
```

TypeScript accepts both callbacks even with library checking enabled. A void callback contract supplies no evidence that the callee uses the result. The revised CLI reports misplaced `ref` and complete coverage for the second call. The base skipped both. Verify the resolved item callback contract with the captured checker before deriving child outcomes. Add the altered alias to the existing eager and lazy tests and expect two incomplete checks without a placement error.

### R4. P2. An unrelated package installed under the expected directory gains Lit semantics

Deferred to beta in [#143](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/143).

[litModule](../../../../packages/analyzer-core/src/template/semantics/lit-exports.ts#L114) extracts the package name from the path. The metadata check confirms the manifest directory. It does not check the declared name. In a separate fixture with real Lit installed in an ancestor and a local package under `node_modules/lit-html`, use the following files.

```json
{"name": "unrelated-widget", "type": "module", "version": "1.0.0"}
```

```ts
// node_modules/lit-html/directives/cache.d.ts
export declare const cache: (value: string) => string;
```

```ts
import {html} from 'lit';
import {cache} from 'lit-html/directives/cache.js';

html`<div title=${cache('hi')}></div>`;
```

The compiler trace identifies `unrelated-widget/directives/cache.d.ts@1.0.0`. The base accepts the string and the revised CLI reports a placement error. Reject conflicting package identities from the resolution or manifest evidence available in the current snapshot. Check the owner of the actual declaration through re-exports. Test the mismatched package beside the genuine Lit dependency and retain the copied-file control.

### Follow-up on sentinel identity

[Sentinel recognition](../../../../packages/analyzer-core/src/template/semantics/values.ts#L227) still uses a path and symbol name. This predates the change. A copied declaration without a package manifest can suppress a real property error.

```ts
// node_modules/lit-html/lit-html.d.ts
export declare const noChange: unique symbol;
```

```ts
import {html} from 'lit';
import {noChange} from './node_modules/lit-html/lit-html.js';

declare const regular: unique symbol;
html`<input .value=${noChange} />`;
html`<input .value=${regular} />`;
```

Both builds report only the second write. Reuse package ownership evidence for sentinel declarations. Test both copied symbols as ordinary values and genuine Lit sentinels as controls.

### Second review evidence

- Replayed the original cases and compared the added cases on both CLI builds. The new cases above pass TypeScript checking. The separate compiler control assigning undefined to string failed as expected with default settings.
- A suggested default-nullability failure did not reproduce on TypeScript 7.1.0-beta. With both options omitted, strict enabled, strict disabled or strict null checks disabled, the unknown fallback produced one incomplete check and exit 1 with the failure flag.
- All 193 focused workspace tests and the isolated CLI test passed. The full workspace, editor and paired performance suites already ran on this implementation. This review changed only the report and did not rerun those suites.
