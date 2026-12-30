# Proposal

## Why

[Issue #100](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/100) requires preserving own reactive attributes independently of inherited contributions. An installed declaration may import the base through a barrel while emitted JavaScript imports the original file directly. With one imported subclass factory, the current ownership check stops on this difference before checking that both routes name the same class. The corresponding nested case already verifies both routes.

## What Changes

- Apply the existing imported subclass proof to a single plain relative helper when the implementation bypasses a declaration barrel without loading it.
- Retain the existing path for an executed barrel, matching imports and verified contributions.
- Cover rebuilds, alias changes, conflicting names and incomplete evidence in both discovery modes and in the built CLI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Verify the single imported subclass and flattened base before admitting independent own decorators.

## Impact

Installed dependency recovery and consumer tests. No new resolver, public types, dependencies, rule settings or host policy.
