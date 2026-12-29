# Proposal

## Why

[Issue #95](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/95) shows that both `position="top"` and `position="sideways"` escape checking when only a class-level `@attr {'top' | 'bottom'} position` declares the attribute. An explicitly documented HTML contract can constrain these values without a JavaScript property.

## What Changes

- Recognize an unambiguous original `@attr` or `@attribute` declaration of a boolean, string, string literal or finite string literal union.
- Check every possible serialized input with the current TypeScript checker. Keep unsupported contracts incomplete and preserve verified runtime behavior.
- Reuse the existing attribute and toggle rules in CLI and editor without an additional snapshot or changes to contextual property assignments.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — verify standalone attribute contracts on the current declaration and resolve checker operands within the existing snapshot.
- `lit-binding-rules` — apply serialization, presence and toggle rules to those contracts with the existing diagnostic ownership.

## Impact

The change affects analyzer-core template semantics and diagnostic tests. Discovery retains its existing documentation and member contracts. No configuration, public API or dependency changes are required.
