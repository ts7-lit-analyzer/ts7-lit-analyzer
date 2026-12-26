# Checking contextual property writes in a project snapshot

Can one TypeScript program per project verify all suspicious Lit property literals? **One temporary program can check a whole batch of sites together.** In [#105](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/105) it agreed with direct assignments on all 19 cases. A fixed snapshot can be reused for identical requests. Changes to the base or the projected text require a replacement. In a separate local configured-project control, updating a layer with two files took most of the time even for a single user edit. The compiler source suggests why.

This is a feasibility study from 2026-12-26. The [accepted contract](../../openspec/specs/lit-template-analysis/spec.md#requirement-direct-expression-analysis-on-the-shared-snapshot) currently requires the original shared program for binding analysis. Shipping this approach would require an explicit change to that contract. The [checker source review](./2026-12-26-contextual-checker-api.md) explains why two already resolved types cannot restore contextual inference.

## What the assignments established

The analyzer at `f922687` reported six incompatible writes in the original eight examples and sixteen across the extended nineteen. We selected one consumer in a strict NodeNext project with Lit 3.3.2 and TypeScript 7.1.0-beta. The [matrix probe](./2026-12-26-contextual-property-checks-probes/matrix.mjs) constructs the same nineteen expressions as unmodified substitutions, direct assignments and assignments inside the original substitutions. It runs both a configured project and a program created with the parsed compiler options. Each comparison uses its own checker for both operands.

| Cases in the probe | Write target and input                                                                                                          | Rejected cases |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1–8                | Mutable icon array with valid names, misspellings, a typed variable, a wide variable, an inline const assertion and `satisfies` | 3, 4, 6        |
| 9–13               | Named readonly tuple, typed and wide spreads, readonly target                                                                   | 9, 11          |
| 14–15              | Two-element tuple and short tuple                                                                                               | 15             |
| 16–17              | Object with a literal union member                                                                                              | 17             |
| 18–19              | Array of such objects                                                                                                           | 19             |

All three checks agreed on the same eight rejected writes. We compared the direct control's diagnostic locations, the projected diagnostic locations and the relation between the projected right and left types. The wide spread produced two compiler diagnostics for one write. The matrix counts one rejection per statement. The separate lifetime probe maps each failed assignment back to its original property name. The original source alone gives no equivalent assignment context inside the tag.

For a separate native editor check we used VS Code 1.140.0 and Native Preview 1.0.2 with the same workspace SDK. We opened the extended single-root fixture, connected with `API.fromLSPConnection`, requested the current server snapshot and waited for the document text and project configuration to match. We applied the same in-memory layer as in the matrix, disposed it, then queried the original and a freshly acquired server snapshot again. The projected copy of the saved source rejected eight writes. Editing the first valid literal to a typo without saving rejected nine. Restoring it rejected eight. Narrowing the icon type to `'search'` rejected sixteen writes and produced separate errors outside the binding ranges. The layer did not modify the live document or the original diagnostics. This checks the SDK transport and overlays only. Product diagnostics still require an integrated Extension Development Host test.

## How to create a context

For the isolated example the checker receives this expression in place of the original substitution value. The receiver is a type-only stand-in. The program is never emitted or run.

```ts
(null! as MyHeader).leftIcons = ['back'];
```

This keeps the expression in its original lexical scope. In the [guard probe](./2026-12-26-contextual-property-checks-probes/guards.mjs) `[input]` passed inside `if (input === 'back')` and failed after the block. The write selected an array setter despite a numeric getter. A class name alone is unsafe. A local class named `Header` with a `string[]` property made a typo pass for a different component. A confirmed `globalThis.HTMLElementTagNameMap["x-header"]` lookup works across files without adding imports. Even this lookup must resolve to the original registration and write declaration. The issue's local class has no such map. It requires a verified in-scope class reference. A constructor invocation is unnecessary and could impose unrelated constructor requirements.

The [lifetime probe](./2026-12-26-contextual-property-checks-probes/run.mjs) starts from preselected, disjoint ranges supplied by its synthetic fixture. It copies unchanged segments, inserts a receiver and assignment around each original expression and records the original name and expression spans and projected name, right operand and enclosing span. Each original input and transformed file must match the text read by its own program. The probe verifies the assignment node, exact operand slice, declaration file and setter offset. It includes CRLF and non-BMP text. Every diagnostic in this clean fixture must map uniquely. Production would need to distinguish unrelated findings, remap any shifted declarations and decline ambiguous or overlapping spans.

## Preconditions for a product change

1. Run the existing check first. Require an enabled applicable property rule, one expression and a failed ordinary comparison against an established writable member. Skip a successful comparison, a named wide or frozen value, unrelated binding kinds, directives, unresolved targets and unavailable expression evidence.
2. Start with directly written arrays and objects, including inline const assertions. Keep the whole expression with its spreads, nested values, explicit annotations and scope. Let the checker handle literals, tuple length, freshness and correlated alternatives. Leave other syntax to the current behavior. A recovery that only revisits mismatches will miss fresh-literal errors on structurally assignable expressions such as `{side: 'left' as const, extra: true}`. It cannot deliver full direct-assignment parity.
3. Require a verified receiver, declaration identity and write path in the projected program. Preserve generic guards. Do not mix type handles, compare rendered types, treat a getter as a setter or trust a matching spelling. Where identity cannot be proved, retain the original evidence.
4. Require valid mapped syntax, a positive native compatibility check and no applicable compiler errors. Silence is insufficient. `@ts-ignore`, `@ts-nocheck` and `noCheck` suppressed real errors in controls. A duplicate property or unresolved identifier can leave assignable types alongside diagnostics. Exclude suppressed or otherwise unverifiable cases. Never publish projected diagnostics directly.
5. Verify that projecting one expression cannot alter the inference of another. The guard probe gives a counterexample with a generic tag returning its substitution type. Projecting `const prior = tag` with an inline array narrows `prior`. A later write of `[...prior]` then passes only when both expressions are projected. Even disjoint ranges can interact. Restrict recovery to verified fixed-result Lit tags and independent sites. Compare isolated and combined answers in both orders. Exclude custom context-sensitive tags and ambiguous nested inputs.
6. Keep all rule decisions and Lit mappings in core. A native owner could supply a narrow, lease-bound operation to check a file layer. It must not know about Lit, expose raw parent handles or create an independent client. Publish only validated results on original ranges. Do not permit a failed or stale experiment to authorize a write.

## Snapshot ownership and invalidation

A native [snapshot update](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/session.go#L1460-L1504) retains the base for the operation and clones from it with the requested file layer. The SDK's single-file `runWithTemporaryFileUpdate` unconditionally disposes the update result in this version. That makes it unsuitable for a potential no-op. For a batch we use `base.update({fileSystem: {kind: 'layer', files}, ensurePrograms: [project.id]})`. A no-op can return the base itself. Never dispose it as a child. A [release](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/session.go#L723-L743) decrements the server reference count and removes the entry at zero. Releasing a snapshot does not guarantee immediate RSS reclamation.

The prototype keeps one slot per project. It replaces a layer by disposing the old child before deriving the new one from the current base. It never chains one child to the next. The following counts are identical for one and 150 sites in file A, with 112 and 731 project files. File B has one more site.

| Operation                                               | New layers | Reason                                    |
| ------------------------------------------------------- | ---------: | ----------------------------------------- |
| First failed batch in A                                 |          1 | All sites share the same layer            |
| Six equivalent reads                                    |          0 | Same base and covered inputs              |
| Admit B alongside A                                     |          1 | Replacement with both files               |
| Request A again                                         |          0 | Covered subset                            |
| Four typo and restore pairs                             |          8 | Each change replaces the base             |
| Narrow the setter, then edit unrelated text in its file |          2 | Both operations change the base           |
| Widen the setter so ordinary checks pass                |          0 | Previous layer retired, no new candidates |
| Restore the original setter and check A and B together  |          1 | One replacement covers both files         |

That is 13 children created and 13 released over 21 requests, at most one live and zero left. The single-file control makes 12 because the expansion step can reuse A. Each instrumented process launched one compiler, with none left after the client closed. The prototype holds immutable source plans and answers in memory. An unchanged request still runs the ordinary comparisons. The additional layer made no requests on a cache hit.

For a real implementation the slot must be shared across template sessions for one project owner. Key it by the native base and exact validated inputs, including receiver identities and projected text. A registry generation alone is insufficient. Verify the current view, signal and read lease before and after asynchronous work. Serialize conflicting requests, drain readers on retirement, and release failed or cancelled builds in cleanup. Retire on logical base replacement, even if [history retention](../../packages/cem-analyzer-ts7/src/session/snapshot-retention.ts) keeps an older base physically alive. Dispose before releasing the owning project or connection. The sequential prototype does not establish concurrent correctness.

## Why the number of files matters

In TS 7.1.0-beta the [project builder](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/project/projectcollectionbuilder.go#L1566-L1616) can remember one changed file. A second distinct changed path clears that shortcut. The [project update](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/project/project.go#L539-L599) can then construct a new program. Even a single file must pass [reuse checks](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/compiler/program.go#L336-L409). This source behavior is consistent with the increase we observed in the update step when projecting two files. We timed the public update call separately in a local configured project. We did not instrument the compiler internally. The public `--configured --observe` variant reports `update` separately in milliseconds and `projectedFiles` on each replacement. The graph and runtime settings affect how much work is reused.

- The [CLI](../../packages/analyzer-cli/src/analysis.ts) normally checks its entire selection in one request. Collect candidates across [all core file groups](../../packages/analyzer-core/src/template/analysis.ts) before the fallback. Waiting inside a group for the final batch could deadlock. With `--fail-fast` only the currently admitted file may be checked. Never precheck other files or disable early stopping to improve reuse.
- The [editor](../../packages/vscode-extension/src/host/server-analysis.ts) knows the current affected consumers. Include just the required files for each new base. Replaying all previously projected files on every keystroke can forfeit single-file reuse. Adding a newly requested file to an immutable plan requires replacement. A single permanently extensible snapshot is unavailable.
- The project may be shared or externally supplied. A requested native project ID scopes preparation. It does not establish that a layered change is free of effects on other projects in the cloned workspace. Check this and independent ownership before extending the design.

## Reproduce the public study

At the repository root use Node 26.12.1, pnpm 12.14.0, TypeScript 7.1.0-beta and the reference fixture. The checker matrix supplies one configured root and the same synthetic root, with declarations and imports resolved from the fixture. The lifetime study creates a synthetic program with three source roots, optionally 500 additional Lit components and one Material Web import. The `--configured` variant uses those same roots through a virtual project configuration, avoiding a separate request to open each file. No fixture files are changed.

```sh
pnpm install --frozen-lockfile
pnpm fixtures:reference
probe=docs/research/2026-12-26-contextual-property-checks-probes
node "$probe/matrix.mjs"
node "$probe/guards.mjs"
node "$probe/run.mjs" 1 0
node "$probe/run.mjs" 150 500 --ordinary
node "$probe/run.mjs" 150 500
node "$probe/run.mjs" 150 500 --single
node "$probe/run.mjs" 150 500 --observe
node "$probe/run.mjs" 150 500 --configured --observe
node "$probe/run.mjs" 150 500 --configured --observe --single
mkdir -p .test-dist
LIT_PERF_RESOURCES=.test-dist/context-resources.json node --expose-gc "$probe/run.mjs" 150 500
```

For each original synthetic graph and site count we alternated the ordinary and projected variants in six fresh process pairs. Compare per-process medians and pooled p95 separately. The ordinary control intentionally retains false positives. It measures the extra cost of a candidate check. The timer excludes compiler startup, initial fixture loading and the first ordinary warm-up. Edits include the main snapshot transition on both sides. Use separate runs for request counters and memory. The resource sampler needs process RSS access on macOS or Linux. The scripts print local data only. These measurements do not include candidate discovery, application rules or editor scheduling.

The source review used the installed SDK revision. Inspect the corresponding version of `dist/api/async/api.js` for `updateSnapshot`, `runWithTemporaryFileUpdate` and `disposeWorker`. The prototype does not change binding behavior on its own. Additional controls are needed for overlapping sites, stale requests, shared workspace snapshots, suppression and declaration identity before implementation.
