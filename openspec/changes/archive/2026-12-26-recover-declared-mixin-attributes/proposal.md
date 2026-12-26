# Proposal

## Why

In [#113](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/113) a compiled subclass retains a Boolean property type but loses its inherited attribute alias and conversion. TypeScript emits a constructor intersection while the installed implementation calls a module-local mixin with the verified base.

## What Changes

- Recover the unique inherited mapping when canonical declarations and a statically verifiable local helper agree on the base.
- Preserve the precedence of explicit declarations, disabled mappings, ambiguous evidence and artifact invalidation.
- Verify source, installed and declaration-only variants against a direct subclass control.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` recognizes a verified declaration intersection paired with an installed local base-preserving helper.

## Impact

Only discovery establishes the inherited facts. Core and both hosts consume their existing contracts. The standalone mixin declaration output in #33 and decorator options held in constants in #99 remain separate work.
