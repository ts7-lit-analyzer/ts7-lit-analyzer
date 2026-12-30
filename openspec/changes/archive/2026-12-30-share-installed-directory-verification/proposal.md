# Proposal

## Why

[Issue #94](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/94) covers resident update latency. Rechecking installed declaration revisions before and after updates now repeats canonical path resolution for many files in the same directories. An isolated edit can spend more time traversing identical directory prefixes without transferring more source files or asking the checker for more types.

## What Changes

- Share verification of unchanged ordinary installed directories within one synchronous pass over observations. Always check individual files.
- Keep the full path and permission checks for uncertain evidence. Preserve separate checks across asynchronous work, updates and independent sessions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Bound duplicate directory verification during a refresh without weakening installed input validation.

## Impact

Only internal filesystem validation, its lazy publication call site, tests and local measurement change. No new watcher, persistent path cache, package access, public API, TypeScript request or editor dependency.
