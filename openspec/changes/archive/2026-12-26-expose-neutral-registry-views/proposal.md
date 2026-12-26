# Proposal

## Why

[BD-6, issue #128](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/128) asks for a standalone way to query discovery results. Tools that need only Web Component facts currently either load the Lit analysis package or build their own indexes. The existing views and neutral queries already operate on discovery records.

## What Changes

- Expose the snapshot-scoped view, factory, neutral record lookups and coverage through the public discovery entry point. Keep existing core exports compatible.
- Share the index implementation and reuse positions only while the project and ordered registration and declaration keys still match.
- Keep project and overlay coordination and provisional documentation joins in core. Preserve the checker and opaque reference ownership verified in [#125](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/125).
- Verify both package entry points on installed, rebuilt and unchanged components. Document the indexing surface for [#10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` gains standalone read-only registry views over discovery results.
- `component-registry` retains compatible core imports and reuses the neutral implementation across generations.

## Impact

Public discovery exports expand without a dependency on core. No new framework policy, mutable index, overlay operation, TypeScript API object or provisional documentation enters the public view. Existing core session and host APIs remain compatible. This addresses one part of [#91](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/91).
