# Proposal

## Why

[Issue #34](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/34) requires an unchanged consumer to follow external registration changes. A real server snapshot can drop the deleted source before updating the configured roots. An empty source lookup then passes preflight and discovery tries to read the missing root. This bypasses the existing synchronization retry path.

## What Changes

- Reject contradictory evidence about a reported deletion before discovery starts.
- Exercise partial and completed removals, stale retries and distinct replacements using the existing server acquisition boundary.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `component-registry` — Require consistent absence across the candidate’s source lookup, input membership and configured roots.

## Impact

The change is limited to core server validation. The editor keeps its existing bounded retry policy, ownership and recovery UI. Discovery and standalone CLI behavior stay unchanged.
