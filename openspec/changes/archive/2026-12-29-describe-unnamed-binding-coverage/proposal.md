# Proposal

## Why

[Issue #56](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/56) shows internal parser names and empty quoted targets in incomplete coverage. A directive with missing declaration information also needs a different explanation from a directive with opaque behavior.

## What Changes

- Describe unnamed positions in the shared analysis result and retain the original range.
- Preserve the distinction between unavailable checker evidence, unsupported behavior and proven outputs. Test loss and repair of a transitive declaration dependency.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — report source positions for unnamed bindings and classify missing directive types.

## Impact

Shared core issues and detailed CLI output change. Hosts keep their existing presentation and rule identifiers. No API additions or new diagnostics are required.
