# Proposal

## Why

[Issue #96](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/96) shows a component whose mixin introduces a decorated field. Discovery preserves its property type but loses the HTML mapping, so even an unsafe object passed as text escapes validation.

## What Changes

- Recover reactive configuration on a field declared inside a verified returned subclass in source and installed packages.
- Connect that configuration to the effective public declaration of the concrete component. Preserve aliases, explicit disabling, independently verified overrides and declaration types.
- Recheck dependent records after edits or package rebuilds and keep ambiguous evidence incomplete.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — verify the returned class, base and added public field before accepting reactive metadata.
- `component-registry` — preserve per-component ownership, effective mappings and freshness across discovery modes.

## Impact

The implementation belongs to cem-analyzer. Existing Lit rules consume the recovered mapping. CLI and editor regression tests exercise those rules unchanged. No package code runs during discovery and no new dependency is required.
