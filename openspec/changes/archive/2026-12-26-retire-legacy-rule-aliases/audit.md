# Compatibility audit before #10

Reviewed on 26 December 2026 at `0cfb368` before changing the implementation. The repository base is `e0e8dcd`. The current toolchain is Node 26.12.1, pnpm 12.14.0, TypeScript 7.1.0-beta and VS Code 1.140.0. The comparison uses the [pinned legacy sources](https://github.com/runem/lit-analyzer/tree/a518bf7c84ac338a7e8ab3db9dad006c06144426) and the existing fixture with `lit-analyzer` 2.0.3, `ts-lit-plugin` 2.0.2 and TypeScript 5.2.2.

The only planned configuration removals in [#10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) are the eight Boolean rule switches and the public list that exposed them. They affect saved projects. There are no matching standalone CLI flags or VS Code user preferences. The following inventory covers the host and public API implications for the whole issue. Editor features and indexing require separate implementation and verification.

## Rule switches

The shared `ruleProfile` at this revision reads these Booleans before explicit levels. Each row gives the explicit replacement for a true value. For a false value, delete the key. When a rule already has an explicit level, keep that level. In particular, replacing a false switch with an explicit warning could override the strict profile or a future default.

| Retire                  | Set in `rules` when true             |
| ----------------------- | ------------------------------------ |
| `skipCssChecks`         | `no-invalid-css` to `"off"`          |
| `skipMissingImports`    | `no-missing-import` to `"off"`       |
| `skipUnknownTags`       | `no-unknown-tag-name` to `"off"`     |
| `skipUnknownAttributes` | `no-unknown-attribute` to `"off"`    |
| `skipUnknownProperties` | `no-unknown-property` to `"off"`     |
| `skipUnknownSlots`      | `no-unknown-slot` to `"off"`         |
| `checkUnknownEvents`    | `no-unknown-event` to `"warn"`       |
| `skipTypeChecking`      | Set all seven rules below to `"off"` |

- `no-invalid-boolean-binding`
- `no-noncallable-event-binding`
- `no-boolean-in-attribute-binding`
- `no-complex-attribute-binding`
- `no-nullable-attribute-binding`
- `no-incompatible-type-binding`
- `no-incompatible-property-type`

Reject a retired key even if false or superseded. A silent change can enable checks a team deliberately disabled. Keep invalid project behavior consistent with other malformed profiles. The CLI must report a usage error without publishing results. The editor must report a redacted warning, use defaults for that project and recover on save. Provide a schema for the analyzer entry. The existing extension manifest contains five preferences for host scheduling and logging, with no analyzer profile schema.

## Other compatibility paths

| Surface before the change                                                                                                                                                                                                                                                     | Decision and migration                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./project-settings` exposes `ruleAliases` and `ruleIds` based on a single mapping. The CLI uses the former for accepted options and the latter for flag construction.                                                                                                        | Remove `ruleAliases` from declarations and runtime. Use `ruleIds` for the supported IDs. Validate the complete built-in set independently. Keep the 23 legacy rule IDs and the TS7 generic registration check.                                                               |
| [#130](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/130) already removed the third `ruleLevel` argument. The packed client tested that change. Typed Boolean and numeric levels, textual levels and a one-element array are separate from the deprecated keys. | Retain these inputs and the two-argument validator. Convert only the five exact primitive CLI spellings in the CLI. Keep quoted primitive strings invalid in saved JSON. Follow the earlier migration in `docs/cli-migration.md`.                                            |
| The effective JSONC plugin array replaces inherited arrays. Only the unique `ts7-lit-analyzer` entry supplies data. The CLI warns for a legacy-only `ts-lit-plugin` entry and VS Code selects defaults.                                                                       | Retain selection and the notice. Rename the entry and migrate unsupported settings, or keep separate entries for two tools. Never execute plugin code. Retain the editor's tolerance of unrelated CLI-only keys.                                                             |
| The CLI accepts `externalHtmlTagNames` as a fallback and supports custom HTML data and global names. It accepts `securitySystem: "off"`.                                                                                                                                      | Retain the fallback. Prefer `globalTags`, including an explicit empty array. Omit the inert security setting. Keep Closure Safe Types, unsupported import-depth controls and editor options unsupported. HTML data supplies names and values, never component registrations. |
| CLI reporting has kebab-case flags, quiet counting, independent coverage, one-based exclusive UTF-16 ranges, three formats and exit statuses 0, 1 and 2.                                                                                                                      | Keep these contracts. Use `--max-warnings`, `--out-file` and `--fail-fast`. Do not reintroduce camelCase flags. Keep the migration guide's distinctions around glob selection, inheritance, disabled analysis and report replacement.                                        |
| HTML `@ts-ignore`, optional Polymer syntax checks, Lit import aliases, attribute mappings, compiled decorator helpers and the legacy Boolean target policy affect diagnostics.                                                                                                | Retain the accepted semantics. Use `rules.no-legacy-attribute` for the Polymer check. These behaviors are independent of project option spellings. Preserve the checker and evidence requirements on both hosts.                                                             |
| Core exports registry views and lookups shared with discovery after #128. It also exposes property-specific queries, compatibility types and the minimal `AnalyzerConfig`, `AnalyzerCodeFix` and `AnalyzerCodeFixAction` contracts.                                           | Retain these imports and the separate server and settings entry points. Use the existing queries for point lookups. The minimal fix types lack verified edit targets, ranges and version guarantees, so new editor edits need a distinct contract.                           |
| The extension registers diagnostic, navigation, completion, highlighting, CSS and color support. Its API exposes analyzer version and orchestration. Startup and live-document ownership stay with the host.                                                                  | Retain these providers, controller isolation, settings and Native Preview SDK selection. Check new commands and edit providers against live versions and the existing providers. Keep general property and attribute rename out of scope.                                    |

## Indexing boundary

The [legacy iterator](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/lit-analyzer.ts#L82) accepts a classic TypeScript source file. The [HTML implementation](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/document-analyzer/html/lit-html-document-analyzer.ts#L152) emits node and attribute references that have definitions. The results can contain document objects and TypeScript nodes. The [indexer tests](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/test/indexer/index-entries.ts) check tag-map and cross-file targets, properties, setters, Boolean attributes and absence of an event target derived from a like-named property. Event evidence requires a genuine event declaration.

A TS7 replacement should accept a file name on the core template session and return asynchronous, serializable reference data for a single checked view. Index exporters can consume source names, original UTF-16 spans, reference kinds and declaration targets without keeping a classic program alive. Preserve the distinction between unresolved evidence and a confirmed reference. Check eager and lazy views, overlay edits, cancellation, packed use and alignment with point definitions. The registry's component view and embedded registration index answer different questions and remain available.

## Evidence and reproduction

At the audited revision run the following from the repository root with frozen workspace dependencies.

```sh
pnpm build
node --input-type=module -e '
import {ruleAliases, ruleIds, ruleProfile} from "./packages/analyzer-core/dist/project-settings/index.js";
for (const name of new Set(ruleAliases.filter(Boolean))) {
  const {rules} = ruleProfile({[name]: true});
  console.log(name, rules, ruleProfile({[name]: false}).rules);
}
console.log("IDs", new Set(ruleIds).size);
console.log("override", ruleProfile({skipUnknownTags: true, rules: {"no-unknown-tag-name": [2]}}));
'
```

The probe returned 24 distinct IDs, the eight mappings above, no explicit levels for false values and an error for the explicit override. The workspace and real editor checks at this revision passed before the change. Inspect the same baseline without altering a shared checkout using `git show 0cfb368:<path>`.

- Shared settings and CLI paths are in `packages/analyzer-core/src/project-settings/`, `packages/analyzer-core/src/server/profile.ts` and `packages/analyzer-cli/src/{options,config,html-data,command}.ts`.
- Check the built public declarations and `packages/analyzer-core/src/{index,contracts,template/analysis}.ts`, `packages/vscode-extension/{package.json,src/index.ts}`, `docs/known-deviations.md` under BD-8, `docs/cli-migration.md` and `docs/parity.md`.
- Existing cases live in `packages/analyzer-cli/e2e/project.test.ts`, `packages/analyzer-core/test/server.test.ts`, `tests/fixtures/reference/packages/rules/checks.json`, `tests/cli-vscode-parity.test.ts`, `tests/installed-consumer.ts` and `tests/legacy-cli-baseline.test.ts`.
- Accepted requirements affected by the removal are **Explicit configuration compatibility**, **Shared project rule levels** and **Rule profile from the owning project**. Also preserve **Command-line rule level conversion**, **Project-scoped rule updates**, **Packed project settings contract** and **Reproducible CLI migration guidance**.

The source review is historical evidence. It does not imply that the planned editor or indexing operations have passed their acceptance tests.
