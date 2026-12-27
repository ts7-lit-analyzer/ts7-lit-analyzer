# Proposal

## Why

[Issue #115](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/115) separates Lit placement and receiving-part checks from TypeScript call validation. The current analyzer rejects valid `ref()` calls, misses misplaced `cache` calls and skips what `repeat` renders.

## What Changes

- **BREAKING** Leave signature, argument count and argument type diagnostics to TypeScript. Keep independent template errors and strict DOM writes.
- Share export verification for HTML, SVG, CSS and directive calls, including namespace re-exports. Reject borrowed namespaces and copied declarations without package evidence. Preserve explicit template settings.
- Describe built-in placement constraints in one place. Require child position for `cache`. Keep `asyncReplace` eligible in attributes.
- Check the rendered result of proven `repeat` calls and preserve incomplete coverage for uncertain children.
- Record differences from the historical CLI for [#11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-binding-rules` — separate placement and target checks from call diagnostics.
- `lit-template-analysis` — verify Lit exports, recover nested and conditional item results and respect placement outside child parts.

## Impact

Core, its tests and the CLI and editor results change together. Keep the existing rule IDs and coverage policy. User configuration for custom directive placement, DOM coercion and analysis of asynchronous stream values are outside this change.
