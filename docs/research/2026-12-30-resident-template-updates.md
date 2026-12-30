# Resident template updates in a configured consumer

## Where does the repeated work come from?

On [the original revision](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/commit/57bb3f4), editing one dashboard value created a new synthetic project inside the successor snapshot. TypeScript transferred the indexed sources again. The registration pass then checked every component before template analysis began. The same work occurred without a contextual array write.

Keeping the owned synthetic project across a compatible overlay update allows the SDK to retain unchanged syntax. The session still needs a new program and checker. Once the ordered graphs, canonical sources and reference inputs establish that the edited module contributes no registration evidence, discovery can retain the neutral registration index too. An unrelated configured root can remain in the native program even when the scoped graph excludes it. Reinstalling the same ordered roots would discard the saved work.

The separate contextual layer was reused across all 20 unchanged analyses. A changed input needed a new layer in the contextual arm. The [study](../../tests/performance/resident.ts) measures the core API. It does not measure editor dispatch, open-tab changes or CLI startup.

## Reproduce

Use the checkout containing this study with Node 26.12.1, pnpm 12.14.0, TypeScript 7.1.1-rc and the [prepared workspace](../performance.md#prepare-the-workspace). Run from the repository root.

```sh
pnpm test:perf resident --format json
pnpm perf:compare --base 57bb3f4 resident --pairs 6 --format json
```

The [fixture](../../tests/performance/resident-fixture.ts) writes 500 or 2,500 component sources and one dashboard to a disposable configured project. The dashboard imports every card and Material Web. Both arms start with the same two open files. Only the array property's declared element type varies. A string array provides the ordinary control and a union of string literals requires contextual verification. Both include a separate invalid numeric property after the edit.

Each fresh process primes a lazy session, repeats unchanged analysis 20 times, alternates a literal attribute four times in both directions and does the same for an array literal. It then changes and restores the imported numeric property. The latter edit must remove the diagnostic and restoration must bring it back. The measured update ends before analysis starts. Every check verifies the current dashboard, error count, rule, severity, message and original UTF-16 span. A separate work process compares all four distinct states with fresh sessions, including documents, coverage and ordering.

## Inspect the evidence

Read each variant under `results.resident.attempts`. Compare the time summaries and dispersion per phase. Within `observations`, the worker records the Node and SDK versions, filesystem type from `statfs`, and work totals for each phase. Divide the totals by `runs` for one operation. Checker, diagnostic and snapshot intervals can overlap. They do not form an additive breakdown of latency.

Per local update, both arms of the original project produced the following counts. The candidate retained unchanged registrations and transferred one edited source at either size.

| Components | Original source transfers | Original registration checks | Candidate source transfers | Candidate registration checks |
| ---------- | ------------------------- | ---------------------------- | -------------------------- | ----------------------------- |
| 500        | 628                       | 545                          | 1                          | 0                             |
| 2,500      | 2,628                     | 2,545                        | 1                          | 0                             |

These are fixture observations. The control accepts other counts on a valid revision. The transfer count includes repeats. The worker distinguishes a main project update from a private file layer by its enclosing operation and the actual parent snapshot. Configuration and supplementary requests have separate lifetimes. Target retention means the selected card still exposes enriched members immediately after the update. The worker also records collection and enrichment work.

The remaining cost includes native program updates, checking that the other sources are unchanged and resolving the edited importer's dependencies for the scoped and project graphs. The fixture deliberately puts many imports in one file. Unknown inputs, a registration candidate, a dependency on the edited export or a real change of program roots require reconciliation. These results do not establish constant-time edits or the same speedup for arbitrary modules.
