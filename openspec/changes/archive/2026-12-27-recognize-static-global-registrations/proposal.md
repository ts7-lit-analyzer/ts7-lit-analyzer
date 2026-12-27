# Proposal

## Why

[Issue #84](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/84) demonstrates two ordinary global registrations that escape the enabled missing-type rule. A consumer can miss both a component and its map diagnostic.

## What Changes

- Recognize the DOM window registry and a same-file constant initialized directly from a literal at a global define call.
- Share recognition between discovery and the registration rules, preserving local source ranges and existing defaults.
- Verify shadowing, runtime-computed names, scoped registries and edits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery`: Identify static global registrations through both DOM receiver spellings and simple local constants.
- `lit-binding-rules`: Diagnose proven registrations at their original call argument.

## Impact

Vanilla discovery, embedded registration helpers, core declaration diagnostics and built CLI coverage. No new dependencies, configuration or rename forms.
