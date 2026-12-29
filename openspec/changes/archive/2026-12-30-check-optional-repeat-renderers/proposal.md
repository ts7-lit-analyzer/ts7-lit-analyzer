# Proposal

## Why

[Issue #79](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/79) shows that a child can lose a placement error when a third callback may be undefined. Lit renders the second callback's result whenever that happens.

## What Changes

- Use the captured checker to distinguish an omitted, undefined, definite or optional renderer on a verified `repeat` call.
- Preserve each independently established placement finding and coverage gap at the original child range.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — select reachable renderer outcomes without guessing erased nullability.
- `lit-binding-rules` — apply existing directive placement policy to the optional renderer fallback.

## Impact

Shared child analysis changes. The CLI and editor consume the same outcomes. No rule IDs, public interfaces, configuration or package dependencies change.
