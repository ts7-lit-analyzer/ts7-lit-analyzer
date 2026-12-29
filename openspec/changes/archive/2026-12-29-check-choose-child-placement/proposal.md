# Proposal

## Why

[Issue #102](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/102) shows that a reachable misplaced directive in a Lit `choose` child loses its placement evidence. Treating every callback as reachable would diagnose dead code.

## What Changes

- Follow a verified Lit selection over a finite primitive input and an inline list of literal cases in order.
- Check reachable direct callback results, including the fallback. Preserve independent uncertainty, the ordinary undefined outcome and original child ranges.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — verify the selected helper, callback evidence and first-match reachability.
- `lit-binding-rules` — apply placement policy to proven selected results.

## Impact

Only shared core semantics and regression tests change. No new configuration, public API or host-specific decision.
