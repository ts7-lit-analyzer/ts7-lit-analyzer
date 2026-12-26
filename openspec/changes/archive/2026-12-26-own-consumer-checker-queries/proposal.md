# Proposal

## Why

[BD-3, issue #125](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/125) tracks three consumer operations still routed through standalone discovery. Moving their decisions to core lets registry callers and Lit analysis use the same captured checker while discovery remains usable independently.

## What Changes

- Resolve position and exact-range queries and compare opaque types in core using one embedded read lease.
- Preserve extraction's registered nodes, member successors, cancellation, standalone expression queries and installed mixin checks.
- Exercise the boundary with both public packages and delayed queries during replacement.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `component-registry` assigns embedded consumer query ownership to core.
- `ts7-component-discovery` provides lease-scoped expression reference storage and shared node access.

## Impact

The embedded context and core session change. Root imports, checker semantics, template extraction, contextual typing, framework decisions and host policy stay compatible. This contributes to [#91](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/91).
