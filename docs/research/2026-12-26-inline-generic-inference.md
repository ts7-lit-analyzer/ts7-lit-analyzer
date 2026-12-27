# Why an inline generic call can return unknown in a Lit child

[Issue #111](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/111) asks why moving a two-argument `when` call into a local removes `binding-type-unavailable`. **The native checker already returns `unknown` for the inline call.** The selected overload and the supplied callback's inferred result stay the same. The change is in the result type of the omitted false callback. A plain variable annotated `unknown` reproduces it outside Lit.

## Reproduce the checker observation

Run from the repository root. The recorded run used revision `ec0b465`, Node 26.12.1, pnpm 12.14.0, TypeScript 7.1.0-beta, Lit 3.3.2 and lit-html 3.3.3.

```sh
pnpm install --frozen-lockfile
pnpm fixtures:reference
node docs/research/2026-12-26-inline-generic-inference-probes/run.mjs
```

The [probe](./2026-12-26-inline-generic-inference-probes/run.mjs) uses the root TypeScript SDK with the [reference workspace's compiler options](../../tests/fixtures/reference/tsconfig.base.json) and installed dependencies. A file system layer supplies one configured root, `src/conditional.ts`, containing the issue example followed by controls. The probe selects just this file. Imports and libraries resolve normally in **one project, program and snapshot**. The same four original observations also reproduced with the historical fixture's strict NodeNext settings and DOM libraries.

The probe visits original AST nodes, prints their UTF-16 ranges, contextual and expression types, follows aliases, identifies the selected declaration and reports the generic target, defaults, instantiated parameter types, return type and arrow results. Rendered types serve only for inspection. Across 88 observations, all 59 calls resolved to known signatures. Every signature return shared the expression's checker type ID. The source had no syntactic or semantic diagnostics. Repeating the four original observations after requesting diagnostics produced identical records.

## Where the difference appears

The probe starts with these eight lines. Compare the call that initializes `value` with the identical call inside the first `<div>`.

<!-- prettier-ignore -->
```ts
import {html} from 'lit';
import {when} from 'lit/directives/when.js';

declare const ready: boolean;
const value = when(ready, () => html`<b>OK</b>`);
html`<div>${when(ready, () => html`<b>OK</b>`)}</div>`;
html`<div>${value}</div>`;
html`<div>${when(ready, () => 'yes', () => 'no')}</div>`;
```

The three calls all select the third overload in `lit-html/directives/when.d.ts` at line 26, offset 882. The generic target returns `C extends Falsy ? F : T` and `getDefaultFromTypeParameter` reports `undefined` for `F` in all three. The instantiated parameter types below are the evidence for the inferred callback results.

| Node and range                         | Context   | True callback result | False callback result | Expression type                  |
| -------------------------------------- | --------- | -------------------- | --------------------- | -------------------------------- |
| Initializer call `[116,150)`           | None      | `TemplateResult<1>`  | `undefined`           | `TemplateResult<1> \| undefined` |
| Inline call `[164,198)`                | `unknown` | `TemplateResult<1>`  | `unknown`             | `unknown`                        |
| Child identifier `value` `[220,225)`   | `unknown` | —                    | —                     | `TemplateResult<1> \| undefined` |
| Inline three-argument call `[247,283)` | `unknown` | `string`             | `string`              | `string`                         |

For the first two calls the instantiated condition is `boolean` and the supplied callback has context `(c: true) => TemplateResult<1>`. The last parameter changes from `((c: false) => undefined) | undefined` to `((c: false) => unknown) | undefined`. The outer `undefined` denotes the optional argument in both cases. The inner return controls the false branch. Reading `getResolvedSignature().getReturnType()` again cannot recover the initializer's union.

### Why TypeScript has a candidate for the missing branch

The installed `lit-html/lit-html.d.ts` declares `html` with `...values: unknown[]` at line 264. In TypeScript 7.1.0-beta the checker [treats tagged substitutions as arguments](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30674-L30703) and [indexes the rest parameter](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30416-L30443). This supplies the child context `unknown`.

The checker [infers from the call's context into its return type at lower priority](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L9616-L9659), then [uses arguments that are present](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L9702-L9716). The [default applies when inference supplies no candidate](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/inference.go#L1334-L1380). This explains the observations. The supplied callback gives `T` a concrete type. Without a false callback, contextual `unknown` can supply `F`. The unannotated initializer has no such context. Interpolating the resulting identifier does not infer the original call again.

## Controls

Each pair compares an unannotated initializer with a separate inline call and a child reading the local. The children reading locals retain their initializer types.

| Call with a boolean condition unless noted                                      | Initializer                      | Inline                |
| ------------------------------------------------------------------------------- | -------------------------------- | --------------------- |
| One string callback, direct import or alias                                     | `string \| undefined`            | `unknown`             |
| Optional object condition and a callback reading its narrowed string field      | `string \| undefined`            | `unknown`             |
| Namespace member, borrowed namespace type or borrowed function signature        | `string \| undefined`            | `unknown`             |
| Both callbacks return nested templates                                          | `TemplateResult<1>`              | `TemplateResult<1>`   |
| Both callbacks return strings                                                   | `string`                         | `string`              |
| Third argument is the value `undefined`                                         | `string \| undefined`            | `unknown`             |
| Third argument is `() => undefined` or explicit type argument `F = undefined`   | `string \| undefined`            | `string \| undefined` |
| String callback, literal `true`                                                 | `string`                         | `string`              |
| String callback, literal `false`                                                | `undefined`                      | `unknown`             |
| An unknown callback result on either reachable branch or explicit `F = unknown` | `unknown`                        | `unknown`             |
| User helper `choose` with conditional return and one template callback          | `TemplateResult<1> \| undefined` | `unknown`             |
| User helper `either` with `Y \| N` and `N = undefined`                          | `string \| undefined`            | `unknown`             |
| User helper `maybe` with fixed `Y \| undefined`                                 | `string \| undefined`            | `string \| undefined` |
| Opaque helper or unrelated local function named `when`                          | `unknown`                        | `unknown`             |

The literal `true` call selects the second overload and returns `T` even though the unused callback's result is `unknown`. Outside the template, annotating the receiving variable `unknown` or `string | undefined` makes the omitted callback result match that annotation. The probe also includes a direct `unknown` child.

Changing only the custom conditional's false return from `N` to `NoInfer<N>` in `guarded` [blocks inference at that position](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/inference.go#L140-L152). Both sites now produce `string | undefined` with the branch omitted, `string | number` with a numeric callback and `unknown` with an uncertain one. This is a declaration experiment for library authors. Changing Lit's overloads would require separate checks for contextual inference, narrowing and compatibility.

## What core can prove and what remains open

[Value resolution](../../packages/analyzer-core/src/template/semantics/values.ts) passes an unproven `unknown` to [part checking](../../packages/analyzer-core/src/template/semantics/parts.ts) as incomplete, consistent with the [child rule](../../openspec/specs/lit-binding-rules/spec.md#requirement-lit-values-and-directive-placement). The [original expression](../../openspec/specs/lit-template-analysis/spec.md) stays in its own project and snapshot. A declared default does not establish the instantiated result. The SDK's [signature and context queries](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/proto.go#L124-L196) give no general way to resolve that same call as a fresh uncontextualized initializer. The [internal context-free query](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L7734-L7749) installs `any` and skips context-sensitive work.

- **Generic helpers.** Keep proven returns. Keep unresolved branches incomplete. The `extra` control has the same default and instantiated callback slots as `either`, yet its declared return also permits `{hidden: true}`. The `unsafe` control defaults to this object. Both yield `unknown` inline. Combining callbacks or substituting defaults would erase possible outcomes. Even a hypothetical query for an extracted initializer would answer a different question about arbitrary generic calls.
- **Canonical Lit helper.** The pinned `lit-html/development/directives/when.js` returns the true callback result or `undefined` for two arguments. This runtime contract supports a bounded check in child position. The imported alias `show` resolves to Lit. A local `sameSignature: typeof when` selects the same declaration while its callee symbol remains local. Even the member symbol of `fake.when` can resolve to Lit if `fake` has the namespace's type. The receiver's provenance matters too.
- **Checked outcomes.** For a verified direct call, check the callback's own return against the instantiated true callback result. Pass the proven outcome and the checker's `undefined` through existing child semantics. The fallback-only overload needs checker evidence that both its constraint and the argument contain only falsy literals or nullish values. A declaration using `type Falsy = boolean` lacks that evidence. Ambiguous identities, spreads, explicit type arguments and uncertain results remain outside this recovery.
- **Provenance limits.** The selected declaration must belong to the resolved export in a `lit-html` package directory identified by the current program's metadata. A local copy of the signature without a package manifest fails this check. These checks cannot authenticate the contents of an installed package. The same receiver check applies when an inferred callback returns a directive. A local object typed as the module containing `ref` leaves coverage incomplete even when the placement rule is disabled.

## Compare saved CLI results

The checker probe measures inference separately from analyzer coverage. To compare the original eight lines against the [pinned baseline](../parity.md#reproducible-baseline), run the following from the repository root. The temporary project selects only the issue file and resolves its dependencies from the legacy fixture.

```sh
pnpm fixtures:legacy
pnpm build
root=$PWD
project=$(mktemp -d)
mkdir "$project/src"
ln -s "$root/tests/fixtures/legacy/node_modules" "$project/node_modules"
cp tests/fixtures/legacy/tsconfig.json tests/fixtures/legacy/package.json "$project/"
node docs/research/2026-12-26-inline-generic-inference-probes/run.mjs --original > "$project/src/conditional.ts"
cd "$project"
./node_modules/.bin/lit-analyzer src/conditional.ts --strict --format list --noColor
node "$root/packages/analyzer-cli/dist/bin.js" --format list src/conditional.ts
node "$root/packages/analyzer-cli/dist/bin.js" --format list --fail-on-incomplete src/conditional.ts
node "$root/packages/analyzer-cli/dist/bin.js" --format list --strict --fail-on-incomplete src/conditional.ts
```

With TypeScript 5.2.2, `lit-analyzer` 2.0.3 in strict mode reported zero problems and exited 0. This establishes no coverage guarantee. At `ec0b465` the TS7 CLI reported one `binding-type-unavailable` at 6:13–6:47 and exited 0. Both invocations with `--fail-on-incomplete` exited 1. This gap affects the same call as the checker's inline `unknown`. General inference for custom helpers remains open.

## Analyzer checks

The [core regressions](../../tests/conditional-children.test.ts) exercise both discovery modes. The [CLI tests](../../packages/analyzer-cli/e2e/playground.test.ts) select the [three original expressions](../../tests/fixtures/reference/apps/playground/examples/conditional.ts) as exported values in the reference workspace. Both profiles reported zero errors and no coverage issues, with exit 0 under both policies. The [unknown fallback](../../tests/fixtures/reference/apps/playground/examples/conditional-unknown.ts) produced one issue at 7:5–11:4 and zero errors. Exit status changed from 0 to 1 only with `--fail-on-incomplete`.

In [Catalog](../../tests/fixtures/reference/apps/catalog/src/main.ts#L20), the former issue at 20:9–20:71 spanned the two-argument call. The [editor scenario](../../tests/editor/shared-card-driver.ts) adds an unknown fallback, checks that incomplete coverage returns while Problems stays unchanged, then undoes the edit.

```diff
-      ${when(selected, () => html`<p>Selected: ${selected?.name}</p>`)}
+      ${when(selected, () => html`<p>Selected: ${selected?.name}</p>`, () => undefined as unknown)}
```

The unrelated `.leftIcons=${['back']}` on line 18 still produced a type mismatch at `9dfc3b6`. The later [contextual write check](../architecture.md#contextual-property-writes) in [#105](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/105) accepts that array.

```sh
pnpm exec vitest run --config tests/vitest.config.ts tests/conditional-children.test.ts
pnpm --filter @ts7-lit-analyzer/analyzer-cli test:e2e playground.test.ts reference-apps.test.ts
pnpm exec vitest run --config tests/vitest.config.ts tests/cli-vscode-parity.test.ts -t 'shared card'
```

The last command requires the [desktop setup](../../tests/README.md#real-vs-code-runs).
