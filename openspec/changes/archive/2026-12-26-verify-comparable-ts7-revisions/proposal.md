# Proposal

## Why

[The first run of PR #139](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/actions/runs/52010999853) stopped all six benchmark groups before any measurement. A locked runtime library changed workspace owner. On the same saved examples, reviewed fixes also changed the correct CLI answers, and the base report verifier does not know two new work counter names. [Issue #11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11) needs a reproducible comparison between the actual TS7 revisions. The shared measurement runner belongs to the testing work described in [#38](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/38).

## What Changes

- Build each TS7 endpoint with its own declared product dependencies. Prove when a workspace ownership transfer preserves the exact external inputs and reject unproven changes.
- Require the same CLI calls, source files and edit on both sides. Select one reviewed set of exact reference expectations for each endpoint before measuring.
- Expose canonical declaration reads and bytes using the established nested counter format. Check that the unmodified base verifier can replay the evidence.

## Capabilities

### New Capabilities

### Modified Capabilities

- `package-testing` defines isolated builds across a verified dependency transfer and exact reference checks for both TS7 endpoints.
- `performance-review` defines the evidence needed to audit input compatibility and replay the recorded work.

## Impact

Only the shared test and measurement tooling, its private workspace metadata where needed, and related guidance change. Product APIs and packaging remain unchanged. Preserve the existing workflows, independent base verifier, workload selection, correctness checks and statistical policy. The optional historical Lit comparison stays outside CI and automatic selection.
