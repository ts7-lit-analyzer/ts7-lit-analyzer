# Proposal

## Why

[Issue #11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11) calls for CLI and editor verification across six Custom Elements Manifest (CEM) states. The dependency driver checks the CLI before mutating files in the editor. Its later observations and the separate startup probes do not establish parity on each saved input.

## What Changes

- Exercise the built CLI and the real Extension Development Host against the same saved consumer and dependency for each state. Cover absent, complete, partial, stale, malformed and manifest-only metadata.
- Check every diagnostic, CLI status, incomplete coverage and current editor features against independent expectations. Prove what a manifest can supply when the installed code or a corresponding declaration is missing.
- Keep the comparison in the workspace suite. Preserve the separate package, provisional documentation and dependency refresh tests.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `package-testing` gains a reproducible cross-host comparison for all six states and an explicit control for metadata without a matching member.

## Impact

Root test inputs, desktop drivers and test instructions only. No package runtime, public API, configuration, reference resolution, dependency or release policy changes. This covers one acceptance criterion of #11.
