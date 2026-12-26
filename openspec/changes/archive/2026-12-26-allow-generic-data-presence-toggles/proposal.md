## Why

[Issue #108](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/108) identifies an intentional use of `?data-loading` for CSS presence. Lit changes both attribute presence and selector matching. The current analyzer treats the generic text fallback as an explicitly non-boolean destination even when the input is boolean.

## What Changes

- Allow generic `data-*` attributes to express presence through a toggle. Keep text conversion for ordinary bindings and use the same strict boolean source policy as for other valid toggles.
- Preserve explicit component aliases, custom HTML data, namespace checks, uncertainty and diagnostic ownership.
- Capture the DOM, legacy and TS7 comparison and update the playground and both hosts' expectations.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-binding-rules` — define the generic data attribute as a presence-capable target with independent source and text diagnostics.
- `lit-template-analysis` — carry distinct evidence for a generic presence name and its text conversion.

## Impact

Core target and binding semantics, rule and host tests, reference scenarios and the parity matrix. No new public setting, discovery changes or host-specific decisions.
