# Proposal

## Why

[Issue #11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11) asks whether a team can adopt the CLI and editor together. Individual tests cannot tell the team which differences from the previous tools are intentional, how to reverse a trial or which release checks remain open. The rule inventory and six manifest states now provide a shared basis for an answer.

## What Changes

- Tie each feature and rule to observed behavior, including the scope of the historical tests. Compare both CLIs on the same saved examples and explain discrepancies using TypeScript, Lit or the applicable policy.
- Provide installation checks, supported versions, known limits and a recovery path for both tools. Identify the packaged, visual, invalidation and performance evidence a maintainer needs for a decision.
- Record unresolved cases explicitly. An open target gap or invalid required result prevents a claim of full parity.

## Capabilities

### New Capabilities

### Modified Capabilities

- `parity-reporting` gains a reproducible release assessment and a documented way to restore a previous setup.

## Impact

The project guides, parity report and a self-contained comparison study change. Package APIs, product behavior, performance policy, workflows and dependency versions stay unchanged. Local measurements stay outside version control. The change neither publishes artifacts nor authorizes a release.
