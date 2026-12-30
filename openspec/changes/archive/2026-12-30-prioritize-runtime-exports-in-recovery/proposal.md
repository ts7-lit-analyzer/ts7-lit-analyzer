# Proposal

## Why

[Issue #30](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/30) requires discovery to recover verified installed component metadata. A declaration barrel can export several hundred erased types before a runtime class. Following each absent type as a blocked implementation immediately can spend the entire declaration budget before discovery reaches the installed value.

## What Changes

- Visit real value routes and existing runtime side effects before named declaration-only re-exports with no corresponding JavaScript export.
- Keep the existing traversal, read and byte limits, including on deferred paths. Preserve evidence from independent imports and explicit uncertainty for unresolved owners.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Give value-bearing paths precedence over erased named re-exports during bounded supplemental discovery.

## Impact

Changes cover installed metadata scheduling, incomplete attribute coverage for inherited declarations, bounded refresh of displaced declarations and regression tests. The consumer graph, declaration semantics, checker, compiler options and host APIs stay unchanged.
