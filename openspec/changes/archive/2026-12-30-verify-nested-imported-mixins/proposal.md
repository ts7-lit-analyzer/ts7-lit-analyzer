# Proposal

## Why

[Issue #100](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/100) This extends the local-helper case to imported factories. An installed component can lose its own Lit attributes when its implementation applies two imported mixins that declare no reactive fields. The outer factory can require the inner result, and the compiler can import the same base directly while its declaration names a barrel.

## What Changes

- Verify imported subclass factories in application order using TypeScript and the installed modules already selected for the component.
- Keep only the receiver’s independently verified public field and paired accessor decorators on this route. Never turn a helper’s plain members into attributes.
- Check rebuilt packages and ambiguous routes in both discovery modes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Recover a concrete component’s own decorators through verified imported mixin calls.

## Impact

Installed attribute recovery in cem-analyzer and consumer regression tests. No host configuration, new project, projection or public API.
