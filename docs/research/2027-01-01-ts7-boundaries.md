# How far can discovery delegate to TypeScript 7?

**Use the consumer program wherever it can answer the exact question.** A second program covering the entire installation would still need package selection, runtime registration evidence, and invalidation. The [target architecture](../incremental-discovery.md) keeps these responsibilities in discovery.

## Independent investigations

| Question                               | Report                                                | Decisive case                                                                          |
| -------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------- |
| What can a snapshot answer?            | [SDK](2027-01-01-ts7-boundaries/sdk.md)               | Two occurrences of the same specifier can select different exports.                    |
| Is the tag loaded?                     | [Imports](2027-01-01-ts7-boundaries/imports.md)       | A declaration, an executable path and an eligible public entry prove different things. |
| Can program files replace the catalog? | [Artifacts](2027-01-01-ts7-boundaries/artifacts.md)   | An unopened package entry can supply the very first suggestion.                        |
| Which results survive edits?           | [Updates](2027-01-01-ts7-boundaries/updates.md)       | Repairing a missing dependency changes the answer without changing the importer.       |
| When can a user type again?            | [Scheduling](2027-01-01-ts7-boundaries/scheduling.md) | A cooperative task can still hold the queue slot needed by completion.                 |
| How can we detect displaced work?      | [Validation](2027-01-01-ts7-boundaries/validation.md) | Measure through the next query and compare with a fresh session.                       |

## Reproduce the additional checks

Run from the repository root with dependencies installed and the probes present. The measured tree at `4239ad6` matches the squash merge `1a35166`. The runtime matches `b1bfab1`. The [probe](2027-01-01-ts7-boundaries-probes/run.mjs) uses Node 26.12.1, pnpm 12.14.0 and TypeScript 7.1.1-rc.

```sh
pnpm build
pnpm fixtures:setup
node docs/research/2027-01-01-ts7-boundaries-probes/run.mjs
```

### Scope expansion

Start with all synthetic files in the standalone program and one selected file. Enrich the first component. Optionally select a second file, then enrich the second component and read its property type. Both paths retain the first record and return `number`.

| Roots | Extend selection | indexFiles | strategyFiles | sourceLookups |
| ----: | :--------------: | ---------: | ------------: | ------------: |
|    10 |        No        |          0 |             0 |             4 |
|    10 |       Yes        |          0 |            10 |            17 |
|   100 |        No        |          0 |             0 |             4 |
|   100 |       Yes        |          0 |           100 |           107 |

The [session](../../packages/cem-analyzer/src/session/session.ts) can preserve the index while dropping full discovery fragments. The strategy counter measures the size of the input supplied to strategies. Source lookups independently show work growing with the program. Neither counter measures parser invocations.

### Catalog validation

Open 16 virtual consumers under the same reference package with an ESNext/Bundler program. Warm the catalog, then count checks for repeated lookups. The watch control supplies a lifetime signal on a fixed fixture. It does not exercise filesystem event delivery.

| Catalog state              | 1 consumer | 16 consumers | One explicit route check |
| -------------------------- | ---------: | -----------: | -----------------------: |
| Unwatched                  |        105 |        1,680 |                      105 |
| Simulated continuous watch |          0 |            0 |                      105 |

All four lookup batches recorded zero artifact content reads and zero SDK requests. The checks still inspect filesystem metadata. Route validation remains independent.

Finally, instrument `DependencyCatalog.current` for the duration of [CLI selection](../../packages/analyzer-cli/src/analysis.ts) on saved files. Select `selection-total.ts`, add `selection-preview.ts`, then add `main.ts`. Each fresh strict analysis reports one `no-missing-import`. The three selections perform 105, 210 and 315 checks respectively. This exercises the CLI analysis function without process startup.

The counts identify where to experiment. They do not establish end-to-end latency, editor responsiveness, or the safety of skipping validation when a package changes mid-request.

## Reconciliation of the two architecture reviews

Both reviews kept one consumer program and separate proofs for suggestions, diagnostics and edits. The first prioritized the blocked editor request. The second started from repeated package work. The probes above exposed independent costs, so the agreed plan measures each change separately.

| First proposal                  | Second proposal                                   | Agreed decision                                                                                                                             |
| ------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Extend existing owners narrowly | Introduce one project evidence store              | Keep four categories with existing owners. Separate local syntax, dependent interpretation, resolution outcomes and short-lived validation. |
| Recompute ordered closures      | Maintain reverse dependencies immediately         | Track helper inputs and misses from the start. Add a reverse index only if closure traversal remains expensive.                             |
| Deliver independent names first | Cache package facts first                         | Begin with a held scan and the CLI control. A warm cache cannot help the first external scan.                                               |
| Keep directory grouping         | Prefer program resolution for covered occurrences | Compare both on identical inputs. Preserve independent freshness checks and measure transport as well as work.                              |

Neither design requires retaining every installed syntax tree. The open question is how much CPU, memory and queue time the smaller changes save together on large projects. The [rollout criteria](../incremental-discovery.md#rollout-and-acceptance) define the evidence needed before adoption.

### Where to centralize invalidation

The [proposal](../incremental-discovery.md#ownership-and-invalidation) keeps the four kinds of evidence above and puts dependency recording and publication under one project owner.

| Alternative                                      | Decision                                                                                                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local caches with a shared table of change kinds | Reject. Every new dependency would require another manual update to the table and every dependent cache.                                                  |
| Universal store for all payloads and queries     | Defer. It duplicates existing graph indexes and couples native leases, package budgets and editor lifetimes.                                              |
| Project revisions with tracked domain reads      | Adopt for planning. Reuse existing indexes and charge the cost of recording dependencies to retained results. Test for direct reads that bypass tracking. |

[Preloading](../../packages/analyzer-core/src/server/project.ts) collects catalog files for observation. [Template checks](../../packages/analyzer-core/src/template/analysis.ts) can detect demand independently, and [binding queries](../../packages/analyzer-core/src/template/binding-context.ts) can request dependencies directly. A cached catalog alone does not establish that its inputs were continuously observed. Compare all three paths before attributing repeated checks to this difference.

## Isolate the open-tag wait

Run these two processes after the setup above. [The probe](2027-01-01-ts7-boundaries-probes/names.mjs) intercepts one call in the built markup provider in memory. It fails if the targeted call changes. Both processes use the same saved opening tag.

```sh
node docs/research/2027-01-01-ts7-boundaries-probes/names.mjs
node docs/research/2027-01-01-ts7-boundaries-probes/names.mjs --early
```

| Reference catalog                                     | First custom names | Settled custom names |
| ----------------------------------------------------- | -----------------: | -------------------: |
| Current core                                          |                 58 |                   58 |
| Skip the catalog once, then request the complete list |                  8 |                   58 |

The settled labels matched exactly across processes. The probe asks again explicitly. It establishes a separable source of names at this position. It cannot establish editor admission, automatic refresh, import eligibility or the safety of a concurrent read.

## What the prototypes change

The following decisions come from exploratory runs on two larger configured projects. Their inputs and timings stay outside the repository. Treat these observations as hypotheses for public regression fixtures. The historical release predates the external catalog. Compare common labels across releases and require the complete current set from each candidate.

| Experiment                                                | Observation                                                                                                                                                                                                            | Remaining test                                                                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Alternate six fresh core sessions per variant per project | Early delivery recovered the historical first list. Time to the full list and the subsequent edit remained close to current.                                                                                           | Hold a scan, change text while it runs, and test acceptance before and after settlement.                                     |
| Force a catalog rebuild with one declaration overlay      | Reusing detached facts with matching content and helper observations reduced thousands of SDK syntax calls to one. The new label appeared, the tag evidence matched a fresh build and undo restored the original list. | Include eviction, helper changes, denied reads, coverage and competing routes. Compare with an ordinary warm hit separately. |
| Yield between modules under a shared budget               | Cache hits can remove natural breaks. Explicit yields helped this case. Cold scans still showed long timer gaps. Synchronous validation alone accounted for much of the longest warm gap.                              | Trace validation, entry selection, merging and native calls separately. A timer gap includes scheduling noise.               |
| Retain full fragments on fixed inputs during scope growth | Framework input fell to zero. Source lookups still reached four figures. The historical release showed the same broad work as current.                                                                                 | Trace remaining calls. Recreate the result from a fresh session after changing an unrelated global contribution.             |
| Prefer program resolution before directory lookup         | Explicit resolver calls fell while per-occurrence queries increased. Registration and sampled member results agreed.                                                                                                   | Compare every edge and package identity, failed lookups, transfer volume and memory before changing the default.             |

Only the core comparison used six alternating rounds. The other probes isolate mechanisms and do not establish a performance verdict. The trials used separate short-lived processes with fixed package inputs. They do not measure retained memory after production cache churn.

### Editor control

In separate VS Code 1.140.0 profiles with Native Preview 1.0.2 and SDK 7.1.1-rc, insert an opening delimiter in an existing Lit template immediately after opening the file. Poll the completion provider during startup. Compare an archived extension, the current bundle, a fixed-position read of committed project names and an additional preview of manifest labels. Restore the editor buffer after each trial.

The current provider returned a small startup list followed by requests that completed together. The project preview filled the gap with independently available names. A manifest preview exposed an external name before full coverage. The preview bypassed normal admission at a known position. It cannot certify command safety, conflict handling, widget refresh or a complete provider protocol. These single runs include polling and overlapping requests. Reproduce in a public fixture with a controlled barrier before drawing latency conclusions.

## Independent architecture review

| Boundary         | Improvement over current                               | Risk and decision                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Early completion | The next request can use more than the startup subset. | [Candidate selection](../../packages/analyzer-core/src/template/registration-import.ts) consults external providers even for local names. Preserve listing-time commands, or keep those candidates pending.                                         |
| Ownership        | A second waiter can continue after the first cancels.  | [Core](../../packages/analyzer-core/src/server/project.ts) owns settlement. The host receives checked results. Tie [shared promises](../../packages/cem-analyzer/src/registry/dependency-tags.ts) to revision lifetime and reject obsolete commits. |
| Manifest hints   | A cheap label can surface much earlier.                | Query-dependent traversal could change the verified subset at the path limit. Preserve canonical order.                                                                                                                                             |
| Fragment reuse   | An owned selection can skip a framework pass.          | Verify dependencies and native lifetimes. A supplied editor program follows a different transition.                                                                                                                                                 |

## Editing controls for the same project

A follow-up screen used one isolated development host per position in six files of one configured project. Warm the complete list, insert one letter after an opening delimiter and request completions immediately. Repeat three times. Then insert seven letters at a fixed cadence without awaiting a provider response between edits. Request a completion after the last edit. Inspect work for each revision. These trials measured programmatic document changes and provider delivery. They did not measure rendered keystrokes or editing with the extension disabled.

| Proposed public fixture                                                                  | Observed distinction                                                                                                                               | Regression check                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A template in a field initializer callback and another in the same class's render method | The callback reached broad invalidation. The method retained the index. Removing an additional global event map alone did not remove the fallback. | Compare the actual affected set, first useful answer and work after both edits. Change a real global contribution as a negative control.                                                                                                                  |
| A constructor callback and a direct method return                                        | Both sites were in the same file. Only the constructor case rebuilt the index.                                                                     | Cover [template classification](../../packages/cem-analyzer/src/templates/method-edit.ts) and [contribution invalidation](../../packages/cem-analyzer/src/session/contributions.ts) separately. Preserve metadata when a callback affects the public API. |
| A native-only template, then the same file with an existing custom tag                   | Both retained the index. The former repeatedly checked installed artifacts.                                                                        | Compare [catalog preparation](../../packages/analyzer-core/src/server/project.ts) and on-demand lookup under identical observation. Verify that typing the first custom name works without prior markup.                                                  |
| A request on every edit in a burst                                                       | Superseded requests returned no usable result. The last response spent most of its time waiting.                                                   | Measure queue wait, execution, wasted work, cancellation drain and final delivery. Include a second run with no explicit requests.                                                                                                                        |

Use the [editing constraint](../incremental-discovery.md#editing-must-stay-responsive) for broader operations. These measurements do not establish the cost of method deletion, rename, paste or Undo.

## How often does the syntax proof apply?

After building the revision above, run the [edit probe](2027-01-01-ts7-boundaries-probes/edits.mjs) from the repository root.

```sh
node docs/research/2027-01-01-ts7-boundaries-probes/edits.mjs
```

The default reference project yielded six positions in three files. Three matched the template proof and three the explicitly typed body proof. Pass one or more source directories as arguments to repeat the screen.

The probe inserts one letter after the first apparent opening delimiter in a static part of each literal tagged with the identifier `html`. It counts each position once. The search is syntactic and can include non-Lit tags or comments. It excludes aliases, expression edits, deletions and broken TypeScript during ordinary typing. It calls two existing checks in isolation. A miss can take another incremental path. A match can still encounter changed membership, observations, enrichment or other downstream work.

On two larger trees most sampled positions matched. Unmatched sites concentrated in functions and field initializers. One component can have both fast and slow positions. Measure the complete path before deciding which proof to extend.

| Stage                                                                              | What to verify after a match                                                                                                                                     |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Supplied program](../../packages/cem-analyzer/src/session/supplied.ts)            | Separate checking ordered membership from rereading every source. Count actual changed inputs.                                                                   |
| [Document reuse](../../packages/analyzer-core/src/template/documents.ts)           | Shift a template near the top of a file and count reparses of later unchanged templates. Preserve UTF-16 ranges, substitutions and current expression ownership. |
| [Catalog observation](../../packages/vscode-extension/src/host/server-analysis.ts) | Compare a first tag request in native-only markup with a continuously watched custom-element consumer. Preserve independent action validation.                   |
| [Enrichment](../../packages/analyzer-core/src/template/analysis.ts)                | Request an already known receiver, then a new one. Record any expansion of the prepared set and generation change.                                               |

To test whether work follows the actual edit, cross the same local change and a genuine public setter change with zero, one and many consumers. Add a consumer whose only link is a tag name and a previously missing provider. Compare old and new reachability and check the first dependent query against a fresh run. The syntax probe alone cannot establish those outcomes.
