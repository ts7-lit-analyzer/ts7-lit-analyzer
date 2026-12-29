# Proposal

## Why

[Issue #93](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/93) covers recovery after TypeScript synchronization failures. A routine edit or a successful analysis currently cancels an explicit restart even when the same shared server is still connected.

## What Changes

- Keep warning eligibility tied to a current failed analysis.
- Honor a restart request whenever the original server connection is still active. Explain why a disconnected or replaced connection cannot be restarted from its old warning.
- Remove tracking of project changes while the warning is open.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `editor-host-orchestration` — use connection identity alone to authorize a restart after the warning appears.

## Impact

Only the VS Code host, editor tests and Marketplace guidance change. CLI behavior, analyzer contracts, retry limits and SDK requirements stay the same.
