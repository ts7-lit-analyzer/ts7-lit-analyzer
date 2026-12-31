# Which imports prove that a custom element is registered?

The local registration cases produced identical diagnostics on [main at 9848271](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/tree/9848271849104d9311505ef58f94fc77ff968b89) and the [#110](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/110) and [#82](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/82) integration branch (6623c9b plus the registration import changes). The difference for installed packages comes from discovering registrations outside the TypeScript program. Completion also has a provider-specific reachability check.

## Local registration

The template uses `<ui-button>`. A separate configured root calls `customElements.define`. The table shows `no-missing-import` with that rule enabled. “Incomplete” means no warning and an `import-path-unavailable` issue. “Clear” means no warning or issue for that import.

| Import in the template file                 | Legacy 2.0.3 | TS7 main and integration |
| ------------------------------------------- | ------------ | ------------------------ |
| None                                        | Warning      | Warning                  |
| Side-effect import of the registration      | Clear        | Clear                    |
| Named import used only in a type annotation | Clear        | Clear                    |
| `import type {Button}`                      | Warning      | Warning                  |
| `import {type Button}`                      | Clear        | Warning                  |
| `import('./button.js')`                     | Clear        | Incomplete               |
| `import('./empty.js')`                      | Warning      | Incomplete               |
| `const name = './button.js'; import(name)`  | Warning      | Incomplete               |
| `require('./button.js')`                    | Warning      | Incomplete               |

[Legacy traversal](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/parse/parse-dependencies/visit-dependencies.ts#L112-L139) follows top-level imports and exports except whole type-only clauses. It follows dynamic imports with literal arguments. It ignores variable arguments and ordinary `require` calls. [TS7 traversal](../../packages/analyzer-core/src/template/semantics/reachability.ts) also excludes all-type named lists. A dynamic branch leaves the check incomplete unless a static path already proves presence.

Neither traversal checks whether TypeScript erases a named import used only as a type. With TypeScript 7.1.1-rc and ESNext output, the compiler drops both that import and the inline type list by default. With `verbatimModuleSyntax` enabled, it retains the named import and emits `import {} from './button.js'` for the inline list. Both load the module. An explicit `import type` is erased in either mode.

## Installed registration

The package exports a JS registration and a declaration with a global tag map. Only the TS7 implementations were compared for this fixture. Main offers neither registration action.

| Consumer                                                        | Main        | Integration    | Completion import | Quick Fix |
| --------------------------------------------------------------- | ----------- | -------------- | ----------------- | --------- |
| No import                                                       | Unknown tag | Missing import | Yes               | Yes       |
| Static side effect or ordinary named import used only as a type | Clear       | Clear          | No                | No        |
| Whole or inline type-only import                                | Clear       | Missing import | Yes               | Yes       |
| Literal dynamic import or `require` of the package              | Clear       | Incomplete     | No                | No        |
| Dynamic import of an unrelated literal                          | Unknown tag | Incomplete     | Yes               | No        |
| Dynamic import of a variable holding the package name           | Unknown tag | Incomplete     | No                | No        |

Before the #82 review fix, completion also offered an import in the last row. The selected package check now uses TS7 string literal types, including members of unions, to withhold an import when a loader could name the provider. A wide string alone does not block this edit. Local imports and diagnostics use the stricter traversal. Quick Fix requires an actual warning. These observations do not establish execution order, bundler behavior or a project-wide bootstrap policy.

## Choosing the first registration import

The [route check](../../packages/cem-analyzer/src/registry/dependency-tags.ts) asks TS7 for the mode of an existing ordinary import when available. Before the #82 review fix, a consumer without such an import could receive the name but neither action could insert the registration.

TypeScript's [auto-import view](https://github.com/microsoft/typescript-go/blob/89d5d5b2849a0db0957065889ca58536fa6d2e4a/internal/ls/autoimport/view.go#L41-L60) gets export conditions and preferred endings from the importing file's default resolution mode. The [compiler](https://github.com/microsoft/typescript-go/blob/89d5d5b2849a0db0957065889ca58536fa6d2e4a/internal/compiler/fileloader.go#L1006-L1078) distinguishes this default from the mode at an actual import. The async API in TypeScript 7.1.1-rc exposes the latter and source metadata. It has no direct equivalent of the Go method `GetDefaultResolutionModeForFile`.

The [first-import probe](./2026-12-31-import-evidence-probes/first-import.mjs) compares the original metadata with an actual side-effect import added in a child snapshot. A package exposes different declarations for `import` and `require`. The 36 cases cover three project configurations, three package types (module, commonjs, unspecified) and four consumers (.ts, .mts, .cts and .ts with an export).

| Consumer                                                       | Raw impliedNodeFormat | Mode of the inserted import |
| -------------------------------------------------------------- | --------------------- | --------------------------- |
| NodeNext, .ts in a module package                              | ESNext                | ESNext                      |
| NodeNext, .ts in other packages                                | CommonJS              | CommonJS                    |
| Bundler with ESNext or Preserve, .ts with or without an export | CommonJS              | ESNext                      |
| All configurations, .mts                                       | ESNext                | ESNext                      |
| All configurations, .cts                                       | CommonJS              | CommonJS                    |

All 12 NodeNext cases matched. In 12 of 24 Bundler cases the raw format selected the wrong package export. TS7 [filters the implied format for emit](https://github.com/microsoft/typescript-go/blob/89d5d5b2849a0db0957065889ca58536fa6d2e4a/internal/ast/utilities.go#L2584-L2607) and [defaults Bundler to import conditions](https://github.com/microsoft/typescript-go/blob/89d5d5b2849a0db0957065889ca58536fa6d2e4a/internal/module/resolver.go#L1938-L1955) when no mode applies. Omitting the mode unconditionally also chose the wrong branch for NodeNext ESM and Bundler .cts.

The ESM fallback checks `isExternalModule` before inserting a first import. All six plain Bundler .ts scripts became modules in the probe, which can hide global declarations. The six corresponding .ts files with an export were already modules. The fallback uses the implied format for Node resolution and import conditions for Bundler ESM and Preserve inputs outside explicit CommonJS extensions. Both actions still verify the destination with the TS7 resolver. The matrix does not cover JavaScript, project references or custom resolution options.

The [consumer session](../../packages/cem-analyzer/src/session/configuration.ts) supplies NodeNext when it builds its own program and the configuration omits `moduleResolution`. In the [Preserve regression case](../../packages/analyzer-core/test/dependency-tags.test.ts), removing the explicit Bundler setting made the import-only package entry unavailable in a package without a declared type. The same happened with an unrelated static import already present. The first-import fallback leaves session defaults unchanged.

Reproduce from the project root with `node docs/research/2026-12-31-import-evidence-probes/first-import.mjs`. Each row shows the module setting, relative path, module status before and after the edit, package type in TS metadata, raw and actual modes, and the entries selected using the raw mode, no mode and the actual import.

## When Preserve omits moduleResolution

The [TS7 compiler](https://github.com/microsoft/typescript-go/blob/89d5d5b2849a0db0957065889ca58536fa6d2e4a/internal/core/compileroptions.go#L223-L236) defaults Preserve to Bundler. With TypeScript 7.1.1-rc, `tsc --traceResolution` selects `import` and `types` for the side-effect import. Explicitly combining Preserve with NodeNext resolution produces TS5110. At 9848271 the CLI's [owned session](../../packages/cem-analyzer/src/session/configuration.ts) supplied that combination internally when the setting was absent. A supplied TS7 project kept the parsed options.

The [reproduction](./2026-12-31-import-evidence-probes/preserve.mjs) selects only an exported template in app.ts with both name rules enabled. A separate import.ts checks TypeScript resolution without adding an import to the template. The package registers ui-button on the import branch and ui-other on the require branch. The node-first case puts a node condition pointing to ui-other before import.

The table records the results before the fix at revision c9f9f18.

| Consumer and package                   | TS7 static import | Owned index | CLI for ui-button | Supplied index |
| -------------------------------------- | ----------------- | ----------- | ----------------- | -------------- |
| Preserve, no package type, import only | button            | No tag      | Unknown tag       | ui-button      |
| Preserve, no package type, dual        | button            | ui-other    | Unknown tag       | ui-button      |
| Preserve, explicit Bundler, dual       | button            | ui-button   | Missing import    | ui-button      |
| Preserve, type module, dual            | button            | ui-button   | Missing import    | ui-button      |
| Preserve, type module, node first      | button            | ui-other    | Unknown tag       | ui-button      |
| ESNext, no package type, dual          | button            | ui-other    | Unknown tag       | ui-button      |
| NodeNext, no package type, dual        | other             | ui-other    | Unknown tag       | ui-other       |

Two effects are visible. With dual exports and no package type, the [index](../../packages/cem-analyzer/src/registry/dependency-tags.ts) reads the implied CommonJS format under the injected NodeNext setting. Even the synthetic TS7 program still selects the import branch for the actual Preserve import in this case. With node first, the extra node condition changes TypeScript's own resolution as well.

Run `pnpm build` then `node docs/research/2026-12-31-import-evidence-probes/preserve.mjs`. The output also includes an invalid explicit NodeNext control. The supplied path uses the core server with a configured snapshot in place of the editor transport. The CLI is the built executable. The in-process control removes any injected resolution setting for omitted inputs.

After the fix, owned sessions leave omitted resolution to TS7. The owned and supplied projects agreed on tags, edits and diagnostics in all eight cases. The CLI reported the same rule IDs. The [artifact recovery path](../../packages/cem-analyzer/src/session/snapshot-factory.ts) now uses the same Node condition check as the index. The [regression tests](../../packages/analyzer-core/test/dependency-tags.test.ts) verify the actual registration after applying the first import. Checking only that the warning disappeared missed a registration recovered from the wrong runtime branch.

## Reproduce

Use the repository toolchain and a separately built checkout of the baseline. From the integration repository root, set `BASE` to that checkout's absolute path. The [probe](./2026-12-31-import-evidence-probes/run.mjs) uses the pinned legacy fixture with TypeScript 5.2.2, and the TS7 lazy session with ESNext and bundler resolution. It selects only the template file for diagnostics, checks both name rules, requests the opening tag and queries fixes at that tag. An unrelated static import supplies an ESM usage site in every case.

```sh
pnpm fixtures:legacy
pnpm build
pnpm --dir "$BASE" build
node docs/research/2026-12-31-import-evidence-probes/run.mjs "$BASE"
node docs/research/2026-12-31-import-evidence-probes/run.mjs
```

To check emit separately, compile a consumer containing each import and a `let b: Button` annotation against a file exporting the registered class. Compare `pnpm exec tsc --ignoreConfig --skipLibCheck --module esnext --moduleResolution bundler --target esnext app.ts` with the same command plus `--verbatimModuleSyntax`.

[Issue #115](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/115) tracks type-only uses of ordinary imports. [Issue #111](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/111) tracks shared reachability for diagnostics and edits, including local dynamic paths such as a setup module that loads the provider.
