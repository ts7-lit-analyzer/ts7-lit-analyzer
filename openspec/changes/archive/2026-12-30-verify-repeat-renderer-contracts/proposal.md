# Proposal

## Why

[Issue #80](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/80) shows that a callback declaration can keep its public name and change its return contract to `void`. Current child analysis still treats the result as rendered content.

## What Changes

- Resolve the item renderer of the selected Lit overload before analyzing callback results.
- Retain incomplete coverage for unsupported declarations and preserve ordinary TypeScript call checking.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — verify the resolved renderer contract in direct Lit repeat calls.

## Impact

Only shared child semantics changes. Rules, hosts, public types and compiler settings remain unchanged.
