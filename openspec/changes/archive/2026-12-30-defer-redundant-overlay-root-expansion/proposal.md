# Proposal

## Why

[Issue #94](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/94) investigates resident update latency. A template-only edit can trigger a new TypeScript program for each level of an unselected import chain. Unresolved edges require fresh checks even when the current program already contains their importers. The existing cold membership check can avoid redundant intermediate builds during these retries.

## What Changes

- Apply current-program membership checks to owned incremental traversal where reachable files need fresh checks before finalizing roots.
- Keep resolution retries and the final ordered root set, including imports reachable only from another configured file.
- Exercise a resident chain with unresolved side effects, a newly provided module, a missing program input and an ordinary resolved control.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Limit intermediate root expansion while reconciling an owned successor.

## Impact

Only discovery graph construction and its tests change. The public API, editor-supplied programs, compiler options, diagnostic rules and project membership remain unchanged.
