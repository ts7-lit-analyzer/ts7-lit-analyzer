## Why

[Issue #52](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/52) covers fresh property literals. Moving an annotated field from a component to its base still turns a valid inline options object into a mismatch. TypeScript accepts the same assignment through the derived element. The current proof requires the member and receiver to share a class.

## What Changes

- Verify an inherited field or setter on the concrete receiver in both programs, including a declared class supplied through a mixin.
- Track the two source locations separately. Retain the original diagnostic whenever either proof fails or the checker rejects the assignment.
- Exercise both registry modes, cross-file projections, member changes and negative controls. Measure the effect of admitting additional files.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — verify inherited declaration identity across the contextual layer.
- `lit-binding-rules` — recover valid fresh writes through inherited properties.

## Impact

Core's contextual target selection and assignment checks serve both the CLI and the editor. No public API, discovery, dependency, rule configuration, child content or nullable attribute change.
