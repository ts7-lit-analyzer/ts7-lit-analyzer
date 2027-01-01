# Performance checks

Use `pnpm test:perf` to measure a correct result on one build. Use `pnpm perf:compare` to compare the same work on two builds. Both commands select from the same [scenario registry](../tests/performance/registry.ts). Vitest checks the measurement code and its decisions separately.

## Prepare the workspace

Use Node 26 and the pinned pnpm version. Run from the repository root on an idle machine, with no other tests or builds in progress. Leave `TS_API_TIMING_DIR` and `LIT_PERF_RESOURCES` unset. The runner sets them for separate observations.

```sh
pnpm install --frozen-lockfile
pnpm test:perf --list --all
pnpm test:perf template edit
```

The list command previews selection without building products or opening VS Code. Measurements prepare the [reference workspace](../tests/fixtures/reference/README.md) and build the selected products outside the measured intervals. For repeated local work, `pnpm perf:setup` prepares the reference once and `pnpm perf <names...>` rebuilds products while reusing that preparation. No test compilation step is needed.

Editor scenarios require the [pinned Native Preview archive and real VS Code host](../packages/vscode-extension/README.md#native-preview-archive). The [manual checklist](editor-acceptance.md#short-pass) covers visible menus and insertion. Provider timings stop at the verified response.

## Choose a scenario

Both commands run nine focused core and parser scenarios by default. Choose names, `--all` for all standard workloads, or `--affected` to select by changed paths. Add `--list` to inspect the reasons. Shared analysis changes include downstream hosts. A CLI-only change selects CLI scenarios. Documentation-only changes can select none. Unknown impact selects all standard workloads. Named investigations require explicit selection and historical comparisons require a separate command.

| Scenarios                                     | What one session exercises                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `template`, `edit`                            | Cold and warm analysis, providers and a reversible unsaved edit                                                  |
| `checker`, `eager`, `lazy`                    | Member types, full collection and on-demand lookup across installed packages                                     |
| `large`, `large-edit`, `large-member`         | A dashboard importing 500 components and Material Web, registration changes and a field-type update              |
| `parser`                                      | Adjacent comment expressions at 20, 40 and 80 and false textarea endings at 8, 16 and 32 thousand characters     |
| `metadata`                                    | One and four consumers of a linked declaration package, with and without a manifest                              |
| `memory`                                      | Separate heap and resident memory observations across analysis, edits and disposal                               |
| `memory-sustained`                            | One session with two templates, four warm-up cycles and 40 measured edit, deletion and recovery cycles           |
| `cli`, `cli-scope`                            | One selected file, different project sizes and independent third-root imports                                    |
| `cli-reference`, `cli-catalog`                | Full Catalog, Offers and Playground apps or two selected Catalog consumers, before and after a saved type change |
| `cli-batch`                                   | One and 16 inputs through the batch API and the built CLI on the 500-component graph                             |
| `editor`, `editor-typing`, `editor-discovery` | Cold startup, diagnostics, completions, deletion, cancellation and reuse across two open documents               |
| `editor-catalog`                              | Catalog startup, completion and navigation before and after a closed dependency changes on disk                  |
| `editor-consumers`, `editor-batch`            | One and four open consumers through the production extension or the public server session in VS Code             |
| `editor-navigation`                           | Definition lookup, first and repeated target visits, Back and completion with and without declaration maps       |

Use `pnpm test:perf resident` or `pnpm perf:compare --base main resident` for a [resident consumer study](research/2026-12-30-resident-template-updates.md). It separates registry updates from reanalysis on disk at 500 and 2,500 components, with and without contextual array writes. This larger investigation is available by name only, outside `--all`, `--affected` and the standard CI inventory.

Use `pnpm test:perf cli-startup` or `pnpm perf:compare --base main cli-startup` for the [fixed-graph CLI study](research/2026-12-30-cli-startup.md). Select one, 100 or 300 consumers with and without early termination. The study is available by name only. The optional `pnpm perf legacy-cli-startup` command requires `pnpm fixtures:legacy` and runs separately.

The [full-app check](../tests/scenarios/reference-apps.ts) and [saved Catalog edit](../tests/scenarios/catalog.ts) reuse the CLI E2E expectations. Each runs in a disposable copy. The Catalog editor benchmark uses real disk renames and verifies current diagnostics and provider results. Only the functional race test deliberately holds a request. Compare each app and saved state with its counterpart on the other build.

The `cli` scenario checks one diagnostic on one selected file under three configurations. The minimal control has two explicit roots. The reference input has a third unselected Lit import. The larger control keeps the selected input and adds 27 roots including a dashboard importing Material Web. Its integration test verifies the configured roots and dependency graph. `sourceFilesFetched` counts transfers, including repeats. It does not count selected files or unique source paths.

The `cli-scope` control keeps the same two explicit files and varies a third module. The compiler checks all three roots, including the unselected import of `Program` from `typescript/async`, the public TS7 API. The historical project uses the TypeScript 5 root export.

The fixed-size controls isolate parsing, registration, consumer fan-out and batch work. They expose each size separately and report growth between the extremes. Compare ratios and differences across revisions when investigating growth. No scale profile is required.

## Compare two revisions

```sh
pnpm perf:compare --base main --affected --list
pnpm perf:compare --base main cli-catalog editor-catalog
pnpm perf:compare --base main --head HEAD template edit
```

The default head is the working tree including local edits. `--head HEAD` selects the commit only. For a task starting with existing edits, capture the product state **before editing** and reuse the printed identifier.

```sh
before="$(pnpm perf:compare --capture)"
pnpm perf:compare --base "$before" --affected
```

A capture stores local product inputs under `.test-dist/perf-snapshots/`. Keep the referenced commit available. A capture does not retain historical test code. At comparison time the runner freezes the current measurement drivers, helpers and prepared reference once, then builds each endpoint in a temporary directory. Each build resolves its own workspace packages. A new reference example applies equally to both builds.

Only compare trusted revisions. The runner checks the installed and requested product dependency graphs, including the SDK and build tools. A test-only lockfile difference can be compatible. Missing driver APIs, incompatible dependencies or mismatched samples fail the check. To compare two generations of the runner itself, run each revision's own suite separately and check the inputs and work counts before comparing the two independent series.

When only the exact TypeScript 7 pins and matching native distributions change, the runner builds both revisions with the installed head SDK. The checkout, installation and head must agree. Each workspace package must keep the same dependency role, and the native platform set and all other build and product inputs must match. Both builds and all selected correctness checks must pass.

The report lists the declared base and head versions and the effective SDK in `inputs.sharedSdk`. The timing difference measures source changes under that SDK. To study the compiler upgrade itself, run independent measurements with each pinned toolchain.

### Check the comparison inputs

The installed product graph must match the checkout. Each revision builds with its own declared dependencies. One pinned runtime library may move between two directly connected workspace packages if each revision has exactly one runtime owner. The runner requires the same registry package, SHA-512 integrity and empty dependency snapshot. The installed link must point directly to the exact unpatched package in pnpm 12's isolated virtual store. Changes to peer or transitive resolutions, optional dependencies, tools or workspace links fail the comparison. The JSON field `inputs.ownership` identifies the package, version and owners on both revisions and in the installation. Test helpers resolve their own tools outside the product build.

For `cli-reference`, `inputs.referenceContracts` records each revision's expected results and their origin by version. Both builds run the same three applications before and after the same edit. Version 1 covers the initial diagnostics. Versions 2, 3 and 4 incorporate the reviewed changes to data attributes, conditional children and property literals respectively. Current single runs and end-to-end checks use version 4.

The only supported declaration in the private root `package.json` is numeric `4` under `testContracts.cli-reference`. Review all six answers and add explicit support before declaring a new version. The runner rejects invalid declarations without falling back to an earlier contract. For revisions predating `testContracts`, only the four reviewed assertion files are recognized by SHA-256. A changed working tree or snapshot supplies the recorded digest. Otherwise the runner reads the file from the original commit. An unrecognized file prevents measurement of that scenario.

## Read and render results

Interactive terminals show tables. When redirected, standard output contains one versioned JSON document. Setup and progress use standard error. Use `--format json`, `--format markdown` or `--format terminal` to override the default. `--json` remains a shorthand. The separate `--capture` command prints the snapshot identifier for shell use, or a JSON object with `--json`.

```sh
mkdir -p .test-dist
pnpm perf:compare --base main template > .test-dist/comparison.json
pnpm perf:report .test-dist/comparison.json --format markdown > .test-dist/comparison.md
pnpm perf:report --format terminal < .test-dist/comparison.json
```

Rendering reads the saved report without running fixtures or products. `--verbose` includes the recorded evidence below the tables. Keep measurements out of version control.

- **JSON** uses `schemaVersion: 3`. Replay accepts versions 1 and 2. Only version 3 is eligible for the current CI assessment. It records the command, environment, input identities, selection and `results` keyed by scenario. Each result contains a status, reason and attempts. Each attempt contains `head` and optionally `base`, with raw session samples, summary, work observations and applicable growth. Paired metrics include `deltaMs`, `deltaPercent`, `tailMs` and `tailPercent`. Missing tails and undefined percentages display as a dash.
- **Single measurements** use five fresh sessions for timed operations. The center is the median of session medians. MAD measures the dispersion of those medians. The p95 is the nearest-rank percentile across pooled repeats. Operations with one value per session normally omit p95. The typing workload also reports the pooled p95 across fresh profiles. Each memory workload records one instrumented trial per control without a relative verdict.
- **Paired measurements** alternate launch order for six pairs by default. The median table reports the median of within-pair differences and percentages. These can differ from subtracting the displayed medians. The separate p95 table compares the two pooled percentiles directly. Positive deltas mean slower. Use an even `--pairs` value, for example 12 on a noisy machine.
- **Work and memory** come from independent instrumented processes. Peak Node RSS includes the driver and its TypeScript loader. Native RSS is sampled and may miss peaks. Editor RSS covers the shared Extension Host. Compare like measurements using the same loader on both sides.
- **Navigation work** reports canonical declaration reads and bytes under `canonical.reads` and `canonical.bytes` at each cold, first and warm checkpoint. The separate `bytes` counter tracks map and source inputs. Earlier reports retain their original counter names.

## Interpret the decision

A single successful run is `measured`. Correctness errors, invalid or missing observations and execution errors are `failed` and set a nonzero exit status. Check sample counts and require finite, nonnegative timings and integer counters. There are no per-revision performance limits. Deliberate omissions are `skipped`.

Each comparison attempt keeps the raw observations and reports matching counters in `workDeltas` with base, head and signed change. Markdown and terminal tables omit unchanged rows by default. Use `--verbose` to see them. A missing side has no delta. One instrumented run per revision cannot establish a trend. Review changes in calls, transfers and reuse alongside paired timings and memory.

The [comparison policy](../tests/performance/reporting/classification.ts) uses the median of paired session changes for timing decisions. A signal must clear both 15% and the absolute floor of 5 ms for CLI and startup operations, 1 ms for other editor operations or 0.1 ms for other core operations. Directional median signals need at least 75% agreement in each series. High dispersion, fewer than four pairs or a zero baseline can leave a result inconclusive.

**Interpreting p95 support.** Inspect the nearest-rank p95 for intermittent stalls that the median may miss. The count shows how many session pairs move in the direction of the pooled change. Ties remain in the denominator. Below 20 observations per session the session p95 is the maximum, so support is unavailable. A diagnostic change of at least 25% reaching the absolute floor remains visible even when the median is stable. Neither p95 nor its support affects repetition, classification or approval. Incorrect samples and inconsistent summaries still fail verification.

Schema 3 records the median-only policy. Local replay of schema 1 and 2 preserves the recorded decisions and labels the legacy policy. The trusted verifier accepts only evidence for its own policy. The publisher skips legacy reports and rejects mixed policies. To compare dependency changes, keep required API migrations with their upgrade and consider separate PRs for unrelated refactors. The [shared SDK exception](#compare-two-revisions) still applies.

The runner repeats a suspicious or noisy series once. A sustained slowdown on the same operation yields `regression`. A confirmed improvement with no unresolved slowdown yields `improved`. Differences within tolerance are `stable`. Insufficient, conflicting or observation-only evidence is `inconclusive`. Two pairs are useful for testing the harness. Relative performance decisions are review signals. A maintainer decides whether a trade-off is acceptable.

### Interactive providers

Use `pnpm test:perf editor editor-catalog editor-typing editor-navigation editor-consumers` with the [desktop prerequisites](../packages/vscode-extension/README.md#native-preview-archive). The provider table reports median waiting and execution times from a separate instrumented Extension Host. End-to-end samples come from the normal host. A prepared answer can have zero execution time.

The `providers` arrays in the observations contain the operation, request ID, provider kind, file name, document version, offset, outcome and both durations. Each verified command must match one successful `work.feature` event during the command. A missing, ambiguous, stale or cancelled request fails the workload. The controlled hold used by the functional race test stays outside these measurements.

Each `editor-typing` sample uses a new workspace, VS Code profile and Extension Host. This resets project and extension caches while allowing the OS to cache files. The driver inserts `<x-` before a button in a direct template return as soon as the document is visible. `coldFirstResponse` includes the first reply even when empty. `coldTags` measures time from opening until the list contains a local element, an imported element and a tag from an unopened development dependency. It includes retries after partial answers. `cold` measures the first expected diagnostic. Neither measures widget paint.

`closeAfterImport` adds a registration import and immediately inserts `>` at the end of the new opening tag. Timing ends when Native Preview inserts the matching close. For a separate control, the driver restores the prefix and removes the import, then measures reinsertion through idle as `importOnly`. It measures the next delimiter through automatic closing as `closeSettled`. Compare the three work checkpoints for snapshot requests, indexed files and JavaScript parses. The control runs in the same profile and can reuse data from the first import. The measurements exclude suggestion acceptance and import lookup. The focused [registration probe](../packages/vscode-extension/e2e/registration-probe.ts) also checks acceptance and typing inside the resulting pair.

The Editor job checks incremental import work on the candidate. After building, run `pnpm exec tsx tests/performance/check-import-work.ts` with the same desktop prerequisites to verify the candidate independently. It uses the instrumented typing fixture and checks the first definition after each closing path. The cold control must show work in the existing package. Import and closing must preserve both enriched controls and avoid scans, artifact checks, documentation misses and implementation parses in that package. The first definition may query the successor's checker. Each import, closing and definition checkpoint allows up to eight existing-package source lookups. The candidate also holds the first discovery build while typing a prefix across document versions, checks completion on return from the imported definition and verifies reuse during tag and rapid event edits. Local edits, settled closing and definition queries must avoid index inputs, JS parses and repeat class collection. Definition queries must reuse the snapshot. The paired runner accepts a rebuilding base so its cost remains measurable.

For each package, `previouslyParsed` counts distinct JS paths parsed in an earlier checkpoint and again in this one. `duplicateParses` counts additional parses of the same path within this checkpoint. These are path counts, not content comparisons. The candidate rejects duplicate parses within either import transition. The navigation log for `unopened-elements` accumulates from the first close checkpoint through the definition request, target opening, return, first completion and idle. Do not sum those rows. A separate completion after idle must add no snapshot requests, indexed files, JS parses or class recollections. Opening a declaration can start asynchronous project work that finishes during a later request.

The supplied-program regression in [package-addition.test.ts](../packages/cem-analyzer/test/package-addition.test.ts) varies the number of unrelated components and checks work through the first member query. Fresh comparisons, explicit queries to the controls and a later change to the original package run outside the work window.

`closingName` measures restoring the name in an empty end tag with the delimiter already present. The editor consistency test also checks the missing delimiter before a sibling. It requires the exact insertion range and checks that ordinary tag edits and closing completion avoid reindexing with and without 250 extra components.

In `editor-navigation`, the provider-only F12 samples keep their original checkpoints. The driver then opens the actual definition of a tag using the returned URI and selection. The mapped library contains a Lit template and its own unopened dependency. `firstVisit` and `repeatVisit` each record the following measurements.

- `openDefinition` covers the definition request through opening the destination.
- `back` covers Back through activation of the original document. `backToTags` includes the following successful tag request.
- `untilIdle` covers the round trip through analyzer idle. `hostDelay` records the largest excess delay of a 10 ms timer in the Extension Host during that interval. Neither measures screen repaint.

Compare `tag` with `conditionalTag` for the same keystroke in a direct return and a return inside an if block. Inspect `observations.work.conditionalTag0` for framework scans, provenance scans and class collections. A fast unchanged query alone can hide expensive work on the preceding edit. The supplied-program integration test checks registration index reuse independently of wall time.

For `editor-typing`, inspect `observations.work.deletionKeys` and `bindingDeletionKeys` alongside the corresponding work counters. Each entry records elapsed time and cumulative snapshot requests after a keystroke. Both sequences schedule keystrokes every 25 ms from the start of the burst. The seven-key sequence should finish before the first maximum wait. The 33-key sequence should cross one maximum wait before the final completion request. Compare how many updates and scans each revision performs. An intermediate snapshot can finish before the next keystroke or be cancelled.

### Memory comparisons

Run `pnpm test:perf memory memory-sustained` for one observation or `pnpm perf:compare --base main memory memory-sustained` for alternating pairs. Each trial starts a fresh process and analysis session. The sustained control fixes a binding, removes the second template, restores the file and verifies the recovered diagnostic on a stable snapshot. It records a checkpoint after warm-up, halfway through the run and after the last cycle. An outstanding native child after disposal fails the workload.

Raw trials in each side's `resources` retain the driver heap, driver RSS and live native RSS in bytes. Checkpoints follow two event loop turns with explicit garbage collection in the instrumented driver. The independent peak observations and shared Extension Host readings remain descriptive. The attempt's `resources` table compares matching checkpoints with paired deltas, medians and MAD. An increase can require review even when latency improves.

The initial calibration policy requires a 15% change and at least 4 MiB of heap or 16 MiB of RSS, with 75% pair agreement. MAD above both the absolute floor and 15% of the median signals noise. Fewer than four pairs cannot establish a change. A signal or noise receives at most one confirmation. Conflicting results stay inconclusive. These floors await same-revision calibration on hosted runners.

## Pull request measurements

For [full PR checks](../tests/README.md#pull-request-checks), the [workflow](../.github/workflows/checks.yml) compares the pull request's base and head commits on up to six dedicated Ubuntu x64 runners. The [selection](../tests/ci/selection.ts) combines the shared affected preview with `cli-reference`, `cli-catalog`, `cli-batch`, `editor-catalog`, `editor-typing` and `editor-navigation` in registry order. Documentation and OpenSpec alone skip measurements and receive no performance verdict. The historical suite stays manual.

The matrix, group plans, timing classifier and measurement drivers come from the exact base revision that verifies the evidence. This includes the editor scripts, fixture builders and extension test helpers used by each driver. Both product revisions run the same frozen drivers using the prepared reference and toolchain from the head checkout. A PR that changes the plan or driver contract first uses the existing base policy, including its confirmation count. New checks apply to later PRs once the change lands. Exercise proposed drivers separately with local paired comparisons.

**Performance plan** chooses the group count from the relative cost of the selected scenarios. It assigns the most expensive remaining scenario to the lightest group. Each group runs its scenarios serially in registry order. Each scenario starts with six alternating pairs. Any non-stable median or memory decision triggers one more series of six pairs on the same runner. Conflicting or insufficient signals remain inconclusive. Reporting mode leaves merge decisions to maintainers. Use `--single-series` locally to skip confirmation. Different groups can run concurrently.

After PR checks finish, the [comment workflow](../.github/workflows/performance-comment.yml) updates a single comparison on the current PR. It starts working once installed on the default branch. The first PR can use the same [renderer](../tests/ci/comment.ts) manually. Only complete measurements for the current revisions qualify. The SHA pair identifies which revision a comment describes if a later run is skipped or incomplete.

The summary counts each operation once within its scenario, even when a different operation makes the scenario inconclusive. Memory metrics have a separate count. Confirmed regressions, repeated unresolved median slowdowns and confirmed improvements appear first. Expand the details for other uncertainty, diagnostic p95 changes and large relative slowdowns below the time filter. Each operation has one row. Follow the artifact link for each series, including excursions hidden by pooling.

Rows combine compatible series only for display. Each revision shows the median of session medians and the nearest-rank p95 of all observations. The paired percentage is the median of within-pair changes and may differ from the change between the displayed medians. Memory rows use MiB and paired percentages. Bold values cross both filters. A dash means zero in the summary or unavailable in a row. A stable median increase of at least 30% below the time floor is shown when at least 75% of the pairs are slower. The two series still decide independently.

Open **PR / Benchmarks (N)** for the group's reproduction command and live progress. The Actions log shows the scenario index within its group, attempt, revision and session, followed by the outcome and elapsed time. Progress goes to stderr so redirected stdout remains a single JSON document. Download the group's artifact for that run attempt to inspect `plan.json` (both SHAs, changed lockfiles and selection reasons), `report.json` (raw evidence) and `report.md` (rendered tables). Replay the JSON with `pnpm perf:report report.json --format markdown`. To reproduce CI, use the same head checkout with both Git objects and the [desktop prerequisites](../packages/vscode-extension/README.md#native-preview-archive). Set `BASE_SHA` to the base commit in `plan.json`, prepare the drivers below, then run the printed comparison in that shell. Unset `LIT_PERF_POLICY_ROOT` to return to local drivers.

```sh
mkdir -p .test-dist
export LIT_PERF_POLICY_ROOT=$(mktemp -d .test-dist/pr-policy-XXXXXXXX)
git archive "$BASE_SHA" tests packages/vscode-extension | tar -xf - -C "$LIT_PERF_POLICY_ROOT"
```

**Performance assessment** checks out the base revision in a fresh job, reconstructs the expected groups, reads every group's evidence for the current attempt as data and replays the shared statistical policy and reported work deltas. A successful measurement process can still report a confirmed regression or an inconclusive comparison. Inspect the scenario table to distinguish them from execution failures. A missing base verifier, including on the PR introducing the verifier, cannot yield a verified pass. Rerun the whole workflow to obtain fresh evidence.

When the base verifier is available, assessment starts once all groups succeed. On the first PR introducing the verifier, **Change scope** reports its absence. In reporting mode, inspect the group reports manually. Assessment is skipped and there is no verified verdict. Missing, stale or incompatible groups block the combined result. One comparison ID binds all group plans and reports.

By default, maintainers interpret the reports. Regressions and inconclusive results are informational. Invalid measurements, incorrect results and infrastructure errors still fail their jobs.

With `PERFORMANCE_REVIEW=required`, the review preflight waits for all required jobs to pass. **Performance decision** evaluates the prerequisites, current PR endpoints and any [required review](../CONTRIBUTING.md#performance-review). A confirmed regression is eligible for a review only when the environment already has designated reviewers. Uncertainty always blocks a successful decision.

Keep enforcement disabled until hosted calibration and the protected approval path have been verified. The assessment does not establish that candidate code produced truthful samples. Protect the workflows, workloads and policy through maintainer review before relying on them for merges.

## Scheduled runs and calibration

The [default branch workflow](../.github/workflows/performance.yml) checks at 03:17 UTC whether the latest full attempt succeeded on the current revision. A new SHA, failure, cancellation or unverifiable history triggers `pnpm test:perf --all --format json`. A successful schedule that skipped measurements does not count as a full attempt. The history check inspects up to 100 recent workflow runs. The job summary links the qualifying run when it skips measurements.

Use **Run workflow** on the default branch and select **full** to force the same suite. It includes the registry's fixed-size controls and both memory scenarios. When a distinct published revision is available, a separate paired comparison checks cumulative drift. A missing or incompatible release baseline gives no drift verdict.

Select **calibration** to compare the event commit with itself. To reproduce it, replace both occurrences of `HEAD` with that SHA and run `pnpm perf:compare --base HEAD --head HEAD --all --format json` under the same desktop setup. Repeat on fresh runners. Look for false regressions, persistent uncertainty and changes in work counts. Inspect the paired medians, p95 and dispersion before enabling required checks. Calibration changes no thresholds and cannot authorize a pull request or satisfy the nightly check.

## Previous measurements

- [Registry and template studies](research/2026-11-18-analysis-baselines.md) cover eager and lazy collection, memory and template analysis.
- [VS Code comparison](research/2026-12-21-performance-report.md#reproduce-the-comparison) pins the original fixture, probe scripts and checkout.
- For the original CLI configuration, run `pnpm fixtures:legacy` followed by `pnpm perf legacy-cli-compare`. Compare `ts7Explicit` with `ts7Full` for the two explicit roots and the entire 29-file configuration in the same project. These measurements include independent work and memory observations. The `Minimal`, `Empty`, `OneImport` and `Full` pairs exercise both CLIs. The `unselected` observations retain the four original third-root controls. This manual study is excluded from mandatory checks, CI, `--all` and `--affected`. It can be removed with the historical project.

### Comparing discovery across the package rename

The runner selects the discovery directory independently in each commit, working tree or captured snapshot. Earlier revisions use `packages/cem-analyzer-ts7`. Current builds use `packages/cem-analyzer`. Each build resolves its own workspace imports. The runner checks the directory, manifest name, lockfile importer and exact workspace link before comparing the two names as the same product. The installed graph must match the checkout. A missing or ambiguous identity, a substituted link or a simultaneous change in compiler inputs or external resolutions prevents a comparison in either direction.
