# Try and verify a release candidate

This assessment covers product revision `5e7ed7b8baff6d4558c4519cfb36f797d33cdd64` and the saved parity checks through `d46526066539e1b7d3ccfc66b74ee4f05006b223`. The [in-flight rename check](../packages/vscode-extension/e2e/rename.ts) at `5ae583e491ed88096a92a87bb67cefe2d15f0ba3` also distinguishes the Lit provider's response from the combined editor command. The open items below prevent a claim of full parity. A maintainer reviews the candidate and supporting evidence before deciding whether to publish. [Release verification issue](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11)

## Install and identify the trial build

These instructions target the current workspace with TypeScript 7.1.1-rc. The historical measurements below used the SDK pinned at each recorded revision.

Try the tools in a disposable Lit project. Keep the previous CLI package and dependency selection or its built checkout. Save the original project manifests, settings and lockfiles. For VS Code, keep the previous editor profile, extension installation and TypeScript SDK selection available. Keep a copy of the previous VSIX if you use a local build.

| Tool              | Setup                                                                                                                                                                                                                                                                                                                                                                                                | Verify the active build                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI               | [Build the CLI](../README.md#build-from-source) with Node 26 and pnpm 12.14.0. From the trial project, run `pnpm link ../ts7-lit-analyzer/packages/analyzer-cli` with the path to your checkout. The built CLI includes TypeScript 7.1.1-rc. The command has also been tested on Node 22.23.4. [CLI options](../packages/analyzer-cli/README.md)                                                     | Record the source revision of a linked build or the SHA-256 of a packed archive. Resolve the package directory from the consumer's `node_modules/@ts7-lit-analyzer/analyzer-cli` and check its physical target when linked. Run `pnpm exec ts7-lit-analyzer --version` and verify the saved behavior below. Two local builds may both report `0.0.0`. |
| VS Code extension | Use desktop VS Code 1.140.0 or later in the 1.x series. Native Preview 1.0.2 with a selected 7.1.1-rc SDK is the tested combination. In a separate VS Code instance, enable Native Preview and install the built VSIX with **Extensions: Install from VSIX...**. [Extension setup](../packages/vscode-extension/MARKETPLACE.md#enable-template-checks), [VSIX build](../README.md#build-from-source) | Record the VSIX SHA-256, editor and Native Preview versions, and selected SDK path and version. Check the installed extension version and, when comparing archives with the same version, check the installed `dist/index.js` digest against its archive entry. Open the analyzer's Output channel and wait for `server.ready`.                       |

Launch the editor trial with its own empty user data and extension directories. Different VS Code profiles can share one extension installation directory. Start from a disposable parent directory containing `trial-project` and use the `code` command for the targeted VS Code version.

```sh
code --new-window --user-data-dir ./trial-user-data --extensions-dir ./trial-extensions ./trial-project
```

If you trial an existing workspace, copy it or preserve its settings and use the isolated window. Keep the original window and SDK setup available for rollback.

For a local CLI link, check the installed target from the trial project. Use `shasum` to record the digest of the VSIX before installing it.

```sh
node -p "require('node:fs').realpathSync('node_modules/@ts7-lit-analyzer/analyzer-cli')"
pnpm exec ts7-lit-analyzer --version
shasum -a 256 ./candidate.vsix
```

These steps apply to local candidates. Published artifacts, when available, are linked from the [release page](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases). Use the [CLI migration guide](cli-migration.md) if the project already uses historical flags or rule switches.

### Smoke check

In a configured project with `lit` installed, save this as `smoke.ts`.

```ts
import {html} from 'lit';
html`<input .value=${42} />`;
html`<div ?data-ready=${true}></div>`;
```

```sh
pnpm exec ts7-lit-analyzer --strict --format list --no-color smoke.ts
```

The CLI exits 1 with one error. The `data-ready` toggle passes.

```text
smoke.ts:2:14–2:19  error  Type '42' is not assignable to 'string'.  (no-incompatible-type-binding)
```

With strict Lit checks enabled in the [project profile](../packages/vscode-extension/MARKETPLACE.md#configure-project-rules), the editor should underline `value`. Make this edit and check that the error clears. Save and rerun the command to verify exit 0.

```diff
-html`<input .value=${42} />`;
+html`<input .value=${'ok'} />`;
```

For the visual check, use the [counter example](../packages/vscode-extension/MARKETPLACE.md#try-a-binding). With the caret after `.co`, open suggestions and accept `count` of type `number`. Only the property name should change.

```diff
-html`<counter-element .co=${2}></counter-element>`;
+html`<counter-element .count=${2}></counter-element>`;
```

### Restore the previous setup

**CLI.** Restore the previous package selection in `package.json`, `pnpm-lock.yaml` and, if linking changed it, `pnpm-workspace.yaml`. Reverse only the trial edits. From the trial project, reinstall the restored selection.

```sh
pnpm install --frozen-lockfile
```

After replacing an existing build, verify the previous target and repeat its saved smoke check.

```sh
node -p "require('node:fs').realpathSync('node_modules/@ts7-lit-analyzer/analyzer-cli')"
pnpm exec ts7-lit-analyzer --strict --format list --no-color smoke.ts
```

After a first installation, verify that both trial paths are gone.

```sh
test ! -e node_modules/.bin/ts7-lit-analyzer
test ! -e node_modules/@ts7-lit-analyzer/analyzer-cli
```

The local-link rollback restored the previous report and exit status in a disposable project. The first-install rollback removed both paths.

**VS Code.** Close the trial window and return to the original window or reopen the project with your usual VS Code launch and original profile. Verify the extension identity, active TypeScript service and SDK, and previous diagnostic outcome. After a first trial you can leave the two trial directories available or remove them after confirming the original setup. The real Extension Host check used two isolated instances with separate user data and extensions directories, different `0.0.0` VSIX digests and different SDK paths. The saved sample produced two errors with the previous build, one with the candidate and the original two on returning. The messages, ranges and SDK matched the initial observation. Both instances' settings, the project configuration and the source retained their bytes. Overwriting an active same-version installation remains outside this check.

## Evidence for the assessment

| Check                          | Evidence and scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rule and host parity           | On three saved TypeScript files, core, built CLI and real VS Code Problems match exact IDs, levels, messages and UTF-16 ranges for all 24 rules. The optional CLI comparison explains the nine additional sites and how the unselected registration changes the historical result. [Inventory](../tests/README.md#cross-package-checks-and-historical-evidence), [historical study](research/2026-12-26-rule-inventory.md)                                                                                                                                                                                                                                                                                                                           |
| Manifest states                | The same saved input was checked with no manifest, a complete mapping, a partial mapping, a displaced alias, malformed JSON and a manifest-only alias backed by a verified declaration. The comparison checks exact diagnostics and coverage separately. Valid JavaScript can preserve an independently verified mapping in the first five states. The manifest-only alias retains its name and declaration-backed information, and unknown conversion withholds value suggestions. [Saved manifest comparison](../tests/editor/manifest-states.ts)                                                                                                                                                                                                  |
| Standalone and editor packages | The packaging suite exercises a clean installed CLI and public library client. Separate real hosts exercise the VSIX with Native Preview, its packaged settings schema and grammars, the active file command and restored tabs. Verify the archive identity alongside the behavioral result. [Standalone test](../tests/packaging.test.ts), [VSIX tests](../packages/vscode-extension/test/packaging/vsix.test.ts)                                                                                                                                                                                                                                                                                                                                   |
| Visible editor                 | The installed candidate displayed HTML, tagged and inline SVG, CSS, a color swatch and the number property suggestion in a synthetic TypeScript file. A reviewer examined the isolated workbench image and the driver confirmed exact replacement of `co` with `count`. The dot, expression and saved file survived. The check used VS Code 1.140.0 on macOS arm64 with Default Dark Modern and the selected SDK above. The existing token tests cover other supported source file types. [Manual guide](editor-acceptance.md), [installed token tests](../packages/vscode-extension/test/packaging/installed-driver.ts)                                                                                                                             |
| Invalidation and recovery      | Controls cover unsaved buffer changes and save or discard, edited and closed dependencies, repeated disk notifications, configuration and package exports, cancellation across independent projects and restoration of a current result after reopening, repair or server restart. The current view and coverage history are checked separately from displayed findings. Stable siblings keep their accepted results. These are scoped observations for the named fixtures. [Root editor driver](../tests/editor/editor-driver.ts), [provider and coverage driver](../packages/vscode-extension/e2e/providers.ts), [selective refresh](../packages/vscode-extension/e2e/selective.ts), [cancellation](../packages/vscode-extension/e2e/isolation.ts) |
| Historical setup               | The optional legacy fixture can be installed before or after the root without rewriting the product SDK links. The original historical tests and skips retain their own expectations. The current workspace and desktop suites also passed in a full source export with the historical fixture omitted. [Test setup and recovery](../tests/README.md#historical-installation)                                                                                                                                                                                                                                                                                                                                                                        |

The invalidation checks cover these different lifetimes.

- Opening consumers with shared or distinct receivers uses the current project generation. The batch controls compare actual rule passes, and the discovery workload distinguishes indexing a new file from checking an edit. [Batch #26](../tests/performance/batch.ts), [initial work #27](../tests/performance/editor/discovery.ts), [incremental graph #33](../packages/cem-analyzer/test/module-graph-incremental.test.ts)
- The selective host test changes a contributor and verifies that the dependent document updates without changing the independent project's publication. The held-analysis control observes the successor reaching its deadline before the preceding analysis finishes. Cancellation tests keep a second project active while the first caller is cancelled. [Deadline #32](../packages/vscode-extension/src/test/scheduling.test.ts), [independence #34](../packages/vscode-extension/e2e/selective.ts), [cancellation #36](../packages/vscode-extension/e2e/isolation.ts)
- Coverage history distinguishes closing the last affected file from repairing the underlying issue. The host checks reopening, eviction and restart. Documentation refresh controls exercise changed manifests and edited inputs. [Coverage #35](../packages/vscode-extension/e2e/providers.ts), [documentation #65](../packages/cem-analyzer/test/supplied.test.ts)

### Paired measurements

Prepare the [performance workspace](performance.md#prepare-the-workspace) from the candidate checkout. Compare the original base `19fa680b006b44ddc9c982a7ca905bcb40de33a5` with the exact candidate commit. The runtime changes end at `5e7ed7b8baff6d4558c4519cfb36f797d33cdd64`. The following command uses the current checkout's drivers and committed product inputs for both endpoints. Record the resolved head SHA in the review bundle.

```sh
mkdir -p .test-dist
pnpm perf:compare \
  --base 19fa680b006b44ddc9c982a7ca905bcb40de33a5 \
  --head HEAD --all --format json > .test-dist/release-comparison.json
pnpm perf:report .test-dist/release-comparison.json --format markdown
```

Check the [comparison inputs](performance.md#check-the-comparison-inputs) before reading the deltas. Both sides use one frozen workload, SDK, reference fixture and settings. The pinned `@jridgewell/sourcemap-codec` 1.6.0 moves from the extension to core. Each revision builds against its own manifest. The CLI reference scenario expects the original Catalog finding and incomplete coverage and the Playground boolean binding error on the base. Both applications are initially clean on the candidate. The same subsequent declaration edit must trigger new property errors in Catalog and Offers on both sides. Check the three navigation checkpoints for map and source work and `canonical.reads` and `canonical.bytes`. [Measurement policy](performance.md#interpret-the-decision)

#### Results for the reviewed revisions

The Linux run on `5203d27` passed the package and editor tests and all six measurement groups. The independent assessment classified 15 scenarios as stable and nine as inconclusive. Each scenario ran for [one series of six pairs](performance.md#pull-request-measurements). Within `cli-reference`, the `catalog.after` operation showed a regression signal. The scenario remained inconclusive because the run had no confirmation series.

The local macOS comparison of the same commits confirmed a slowdown in `cli-reference`. Both `catalog.before` and `catalog.after` slowed down in the initial and confirmation series. Twenty scenarios were stable. The results for `metadata`, `editor-typing` and `editor-consumers` remained inconclusive. The maintainer accepted the cold CLI cost isolated in [#52](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/52). The full comparison includes other changes and still requires human review.

The supplemental editor checks compared `19fa680` with product revision `5e7ed7b`. All nine size and project combinations completed with each revision's original manifest. The restored-window checks used each revision's own VSIX for passive startup and immediate requests. The overlapping disk changes used the aligned base capture described below. The editor discarded stale answers and kept the independent project current during those changes. The [watcher and compiled reference limits](#open-limits-and-dependencies) still apply.

#### Earlier comparison and reproduction limits

All six CI groups on the initial pull request revision `d46526066539e1b7d3ccfc66b74ee4f05006b223` rejected the codec ownership change before collecting measurements. Aligning the dependency declarations alone would leave the older CLI results incompatible with that revision's current-only assertions. The original verifier also rejected flat navigation counter names during a separate local replay. The revised runner retains the original commits and records the expected answers and navigation work in the formats described above.

The first local comparison used an aligned base capture and a separate CLI driver. The local bundle identifies these two inputs so a reviewer can distinguish that experiment from the current procedure.

- `aligned-133.patch` (SHA-256 `cf8e9ef54ff5324ca2929ddef8582ace1981b8062024f7b665a52fb93d768cb8`) aligned the two codec declarations and lockfile importers to the candidate without changing product sources. Its base capture was `55b11e676a1b26480eff54a90f2c2f3938df43d99b47c15b235b6471abec7ac6`.
- `cli-reference-release.patch` (SHA-256 `61621e3018345cb5569a12c7015ea665bf6e8543d28f3603defeb069d213affe`) provided one frozen driver with distinct results for the two endpoints. That comparison used `--base snapshot:<capture>`, the original product commit `5e7ed7b` as head and `--all`.

#### What to inspect

Use alternating serial pairs for discovery, core, CLI and the production editor. Check outputs, selected files and graph shape on both sides. In the CLI scope workload, importing the analyzer's own declarations changes the consumer graph when the package changes. Compare this case on each fixed declaration graph before attributing a change in requests or source transfers to the binary. [CLI scope workload](../tests/performance/scenarios/cli.ts)

Record cold and warm runs, time to Problems, unchanged completion and hover, recovery after saving or undoing an edit, work through dependency edits and process memory. Measure warm provider latency after priming both queried files. Use separate instrumented profiles for transport estimates, analysis work and memory. Shared Extension Host memory and TS7 client traffic describe their sampled process or connection. Per-project work requires project-specific execution and publication evidence.

The shared editor consumer workload uses 1 and 4 open files. The release comparison also needs paired Extension Host profiles for 1, 5 and 20 consumers, with one configured project, an independent project already open, and source-backed references alongside an independent project. In each size, compare opening all selected consumers, time to first and final correct Problems, an unsaved single-file edit, a change to an unopened dependency and warm alternating hover and completion. Record the fixture, SDK, debounce, maximum wait, sample size, median, applicable p95, dispersion and signed deltas. Keep the supplemental driver, workload identity, raw pairs and all timed evidence in the local review bundle.

Include restored tabs and overlapping disk changes in fresh profiles. Check passive restoration and immediate completion and definition, also when requested together. For overlapping changes, verify that a held stale result is discarded, the latest saved diagnostics agree with the CLI and unrelated work remains current. The lifecycle controls and source-backed scale workloads exercise different graphs from the compiled reference case below. Preserve that distinction in the evidence. [Stock reload](../packages/vscode-extension/e2e/reload-driver.ts), [disk replay](../tests/editor/editor-driver.ts), [provider timing](performance.md)

The maintainer checks both sides' validity, records missing or invalid observations, applies the existing noise policy to deltas only and records the release decision. A successful command, a quiet delta or one focused fixture leaves the other acceptance requirements in force.

## Open limits and dependencies

- In the [Catalog input](../tests/fixtures/reference/apps/catalog/src/main.ts), the direct array bound to `leftIcons` needs a contextual write to avoid a false positive. [Core](../packages/analyzer-core/src/template/semantics/contextual-writes.ts) groups eligible writes and submits the projected files together. The [discovery file layer](../packages/cem-analyzer/src/session/file-layer.ts) manages a private child snapshot. Core uses its checker for both operands and requests semantic diagnostics for each projected file. The measured cost of this example cannot be applied to every literal or to a warm editor request. Keep this trade-off visible when reviewing `cli-reference`. [Contextual API study](research/2026-12-26-contextual-checker-api.md)
- During watcher setup on both revisions, the first notification for an existing closed dependency could look like a structural change and cause extra work in an independent project. The local replacement controls kept that project current after observation was established. The frequency difference during setup remains unexplained.
- The [compiled reference example](#compiled-project-reference) fails on both revisions. The editor can also fail to recover when a referenced declaration output disappears. [Editor follow-up](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/77)
- Strict mode can warn about a missing registration import. Applying that import still requires the developer. Markup fixes, static tag operations and HTML indentation have their own documented scope. [Editor guide](../packages/vscode-extension/MARKETPLACE.md), [registration import follow-up](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/82)
- At the assessed revision, `repeat` checked nested templates but skipped the item callback result. The [current examples](parity.md#rendering-helpers-in-child-parts) cover direct calls with and without a key. The [placement checks](parity.md#directive-placement-and-call-signatures) leave call signatures to TypeScript. Recheck both changes on a new release candidate.
- Dynamic names, unknown directive results, unknown converters and incomplete discovery can leave some checks unfinished. Projects written primarily in JavaScript and browser-hosted analysis are [out of scope](parity.md#out-of-scope). [Coverage limits](parity.md#ts7-coverage-limits)
- Release assessment also depends on the editor parity, architecture and CI prerequisites. Their acceptance remains separate from the observed examples here. [Editor parity](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10), [architecture](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/43), [CI and publishing](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46)

### Compiled project reference

From the repository root, build the CLI and emit the UI package's JavaScript and declarations. Then check the [reference consumer](../tests/fixtures/reference/apps/references/src/main.ts).

```sh
pnpm build
pnpm fixtures:reference
cli="$PWD/packages/analyzer-cli/dist/bin.js"
cd tests/fixtures/reference/apps/references
node "$cli" --project tsconfig.json --strict --fail-on-incomplete --format list src/main.ts
```

On both the base and candidate, the CLI exits 2 with `Semantic root was not included` for `packages/ui/dist/index.d.ts`. Analysis stops before the CLI can report template diagnostics.
