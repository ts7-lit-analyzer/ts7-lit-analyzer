# Proposal

## Why

[Issue #100](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/100) shows that a second local mixin in the emitted heritage expression hides a verified Boolean decorator on the component itself. The declaration still supplies the direct property type.

## What Changes

- Recognize a bounded chain of installed local helpers that preserve the same declared base and introduce only independent plain fields.
- Retain the component's own verified decorators, effective aliases and disabled mappings.
- Preserve uncertainty for ambiguous routes, unverified inherited mappings and plain fields.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — verify concrete reactive members above nested local constructor calls.

## Impact

The change is confined to installed metadata recovery and regression fixtures. Existing checker ownership, public APIs and binding policies remain unchanged.
