# Proposal

## Why

[Issue #95](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/95) requires standalone documentation to preserve verified reactive metadata. Reconciliation can strip the field from a source decorator if the class also documents the same attribute and one of its installed bases has incomplete metadata.

## What Changes

- Preserve independent effective source mappings while reconciling same-name class documentation.
- Keep documentation-only placeholders, disabled or displaced fields and conflicting bindings distinct.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — reconcile same-name documentation with verified source configuration.

## Impact

Discovery retains the original public field. Core keeps its existing write types, conversion and diagnostic rules. No new data sources or API changes are needed.
