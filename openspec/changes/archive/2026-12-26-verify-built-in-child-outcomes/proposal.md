## Why

[Issue #115](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/115) demonstrates four incomplete checks for ordinary child content. The public generator type of Lit’s `map` loses the callback result. The directive wrappers for `cache`, `keyed` and `until` do not by themselves establish all values rendered into a child. The original calls still carry useful checker evidence.

## What Changes

- Document the pinned declarations, observable Lit behavior and legacy comparison with public reproductions.
- Resolve child alternatives from proven built-in calls, using the existing TypeScript project, callback signatures, direct arguments and awaited types. Keep genuinely uncertain outcomes visible.
- Exercise matching eager, lazy, saved CLI and real editor behavior, including the incomplete exit policy, unsaved edits and an independent incompatible property write.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` recognizes the child outcomes of four verified rendering helpers.
- `lit-binding-rules` preserves placement, incompatible payload and incomplete evidence while checking those outcomes.

## Impact

The change belongs in core's existing Lit value classification and rule path. No new public setting, discovery contract, CLI switch, host inference or TypeScript program is needed. No general evaluation of JavaScript, unrelated functions, arbitrary iterators, unknown directives, `repeat` callbacks or custom directives is introduced.
