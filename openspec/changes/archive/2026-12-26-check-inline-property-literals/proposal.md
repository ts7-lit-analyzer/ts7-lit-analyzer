## Why

[Issue #105](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/105) shows how a Lit substitution can widen a valid inline icon list to `string[]`. The current rule flags six of eight writes where TypeScript rejects three. The [checker study](../../../../docs/research/2026-12-26-contextual-property-checks.md) reproduced the assignment context for all nineteen examples in one in-memory update.

## What Changes

- After a failed ordinary comparison, recheck eligible fresh array and object writes in place, including inline const assertions. TypeScript checks both operands together. Keep the original result whenever evidence is insufficient.
- Allow a narrow exception to the shared-program rule. One project owner may hold one unpublished layer derived from its current snapshot for a batch of contextual assignments. Reuse an identical batch, retire it on change and never mix native handles.
- Keep all Lit decisions, source mappings and diagnostics in core. Introduce a neutral, lease-bound file layer operation for the embedded owner. Measure repeated requests and edits, including the cost of changing more than one file.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-binding-rules` — contextual recovery for eligible property writes and preservation of diagnostics on unsupported cases.
- `lit-template-analysis` — batch exact assignments within one derived checker and publish only original source results.
- `component-registry` — scope the exception to the owner of the current final program.
- `ts7-component-discovery` — provide isolated, bounded native layer access to the embedded owner.

## Impact

Core rule execution, embedded project lifetime, regression fixtures, CLI and real editor checks. Standalone discovery, public registry references, host APIs, document text, original checker semantics for other features and user settings remain unchanged.
