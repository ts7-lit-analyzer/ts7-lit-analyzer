## Why

[Issue #133](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/133) requires core to resolve mapped definitions while the editor authorizes local reads. The first implementation in this branch exposed a third runtime name on the server entry point and changed its packaging check. The accepted package test requires exactly the connection factory and synchronization error. A direct load at `47af072` reproduced the mismatch.

## What Changes

- Make mapped point resolution an operation of the server project that owns the current template session.
- Restore the accepted runtime export list, preserve type-only navigation imports and update the extension, documented example and consumer tests together.
- Retain all verified mapping, fallback, cancellation, host authorization and bounded reuse behavior from [the earlier change](../2026-12-26-resolve-declaration-map-targets/design.md).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `component-registry` — bind navigation to the owning server project behind the existing runtime entry point.

## Impact

Only clients of the unreleased intermediate implementation change their call site. Base commit `e0e8dcd` did not export the standalone resolver. No new package entry, dependency, access permission or editor feature is needed. The existing `package-testing` requirement and active CI proposal remain unchanged.
