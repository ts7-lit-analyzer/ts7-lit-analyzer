# CLI startup with a fixed import graph

[Issue #57](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/57) asks how much a fresh check spends preparing its project. The existing `cli` control changes the configured graph behind one selected file. This [workload](../../tests/performance/startup-fixture.ts) holds that graph fixed and varies the selected prefix.

## Reproduce

Use the [prepared workspace](../performance.md#prepare-the-workspace) and run these commands serially from the repository root. Read each operation's median and median absolute deviation in the JSON report. Check both attempts when the paired runner requests confirmation.

```sh
pnpm test:perf cli-startup cli --format json
pnpm perf:compare --base 54905b8 cli-startup cli --pairs 6 --format json
```

The optional historical study needs a separate installation. It verifies the pinned analyzer and compiler versions. Only the original single-input control accepts a `LIT_LEGACY_CLI` override.

```sh
pnpm fixtures:legacy
pnpm perf legacy-cli-startup --format json
pnpm perf legacy-cli-compare --format json
```

The study used Node 26.12.1, pnpm 12.14.0, workspace CLI 1.0.0-alpha.2 with TypeScript 7.1.1-rc and lit-analyzer 2.0.3 with TypeScript 5.2.2. The workspace version comes from the manifest. The paired run identifies the code by revision.

## Inputs and checks

The configured project has 500 Lit cards, a dashboard importing every card and Material Web, and 300 consumers. Each consumer uses a label from an installed component with a declaration and compiled Lit metadata. Disabling that attribute in the JavaScript introduces an unexpected warning. Consumers 0, 99 and 299 also have invalid numeric writes. Select one, 100 or 300 files. A separate invalid template in the dashboard must stay out of the report.

Every trial captures output from a fresh process. The driver checks the file count, error order, locations, messages, exit code and empty standard error. The TS7 CLI also prints any incomplete checks. Normal runs report one, two or three errors. Early termination still validates the whole input list and checks just the first failing file. The TS7 CLI prints the partial count for larger selections. The historical CLI announces the full list and prints the first error with its own start column. Its report does not establish a checked-file count, a range end or coverage.

Both historical arms use the same directory, source paths and strict mode in six alternating pairs. Consumer 0 imports the dashboard, which reaches all other consumers. This keeps the graph reachable even with the historical compiler's explicit roots. The work process checks the exact ordered preflight paths, scope admissions and analysis batches. A [separate regression](../../packages/analyzer-cli/e2e/project.test.ts) checks project-wide registration from an independent root in the TS7 CLI. Different compilers, rules, project construction and coverage limit comparisons between the tools. Only the frozen revision comparison measures the effect of this change.

## What repeats?

On [the original revision](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/commit/54905b8), preflight enumerated every configured source for each input. A second cost came from promoting dependencies to roots between graph levels even when TypeScript had already loaded them as imports. Early termination saved neither cost.

| Selected inputs | Full scans before | Full scans after | Metadata checks before | Metadata checks after |
| --------------- | ----------------- | ---------------- | ---------------------- | --------------------- |
| 1               | 2                 | 2                | 1,602                  | 1,602                 |
| 100             | 101               | 2                | 80,901                 | 1,602                 |
| 300             | 301               | 2                | 241,101                | 1,602                 |

In both modes one successful scan now belongs to the initial program and one to the final program. Each path still goes through individual eligibility checks. A failed scan can be retried. Replacing the program drops its evidence.

The fixture built eight synthetic programs before the change and two afterwards. Cold discovery reads known members in the current program and promotes the final ordered roots together. Missing inputs still force expansion before reading. The scoped and project graph passes still visit 2,787 modules in total. The SDK recorded 2,052 source transfers before and 2,053 after, including repeated reads of the same paths. Moving the final expansion deferred one declaration's promotion. Both runs transferred the same set of source paths. Total received bytes decreased even in the one-file control. These counts describe the fixture and can change with the SDK or dependency graph.

## Interpreting observations

The measured interval covers the child process from launch to exit. Fixture generation and output verification are outside it. Each side has a separate [work process](../../tests/performance/startup-work.ts) and memory process. The work process records nested spans. Startup includes the observation driver. Analysis can include discovery, indexing and enrichment. Adding these durations double-counts work. `consumerBuilds` counts initial creation and reloads. `graphModules` counts visits. `sourceFilesFetched` counts transfers. Peak host RSS and available native samples come from an independent process. A null native observation means the sampler did not obtain a reading.

Inspect each size and stopping mode separately. The public control for a single selected file and the broader cold and warm workloads check for cost shifting. Compiler client counters and inclusive phase times help locate the difference. They do not determine the paired verdict.
