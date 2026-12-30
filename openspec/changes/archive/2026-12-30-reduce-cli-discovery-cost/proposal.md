# Proposal

## Why

[Issue #57](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/57) asks why fresh CLI runs spend much of their time preparing a project. The historical control changes the import graph under a single consumer. It cannot show how preflight and discovery scale with the number of selected files in one fixed project.

## What Changes

- Add an explicit CLI workload with a fixed configured graph, independent fresh processes and separate observations of selection, discovery, analysis, reporting and disposal.
- Offer the same workload as an optional alternating comparison with the pinned historical CLI. Keep this study separate from revision verdicts and the one-file controls.
- Share a successful project membership scan between validations of the same initial program. Confirm actual traversal and source transfer costs before changing intermediate program construction.
- Document reproduction, workload differences, checks and the measured cause without publishing machine-specific timings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `package-testing` — Specify a fixed-graph workload for normal and fail-fast CLI runs and a separate historical study.
- `ts7-component-discovery` — Preserve project validation and authoritative registration discovery while removing repeated startup work.

## Impact

Performance drivers, owned initial program validation and discovery internals, focused tests and research documentation. Preserve the CLI interface, default workloads, conditional CI selection, checker ownership, supplied programs, package dependencies and diagnostics.
