# Proposal

## Why

[Issue #101](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/101) shows that adding a fallback to Lit's `when` hides a placement violation. The returned directive wrapper alone cannot identify its placement.

## What Changes

- Recover direct directive calls from reachable, checked callbacks of a verified three-argument conditional in a child.
- Preserve the checker result for ordinary values and independent uncertainties.
- Exercise changes to the fallback and rule settings in both discovery modes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — associate verified callback evidence with supplied-fallback child results.
- `lit-binding-rules` — retain placement findings on either reachable branch.

## Impact

Shared core semantics and integration coverage. Existing rules, host interfaces and checker ownership remain unchanged.
