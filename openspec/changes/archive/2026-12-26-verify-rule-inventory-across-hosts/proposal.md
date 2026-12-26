# Proposal

## Why

[Issue #11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11) needs verifiable results for every supported rule across core, the command line and VS Code. Individual rule tests already verify the semantics. The current cross-host suite samples that inventory, so it cannot detect every dropped, renamed or incorrectly located finding as it crosses the host boundary.

## What Changes

- Give the workspace suite one saved, self-contained selection that exercises all 23 legacy rule IDs and the TS7 generic registration rule through the current core, built CLI and real editor.
- Check every result against explicit expected findings and the public inventory. Cover rules disabled by default, both severity levels and unambiguous original source locations.
- Include the difference between nullable whole and mixed attributes and non-nullable fallback text.
- Restore the optional historical fixture’s frozen installation after [#133](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/133). Keep its install from changing product package dependencies, preserve its original rule cases and check its adapter against the pinned legacy diagnostic type.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `package-testing` gains an exhaustive cross-host rule inventory check in addition to the independent rule cases and the existing saved-input comparisons. Its historical installation must be reproducible without altering the current SDK.

## Impact

Root integration tests, isolated test inputs, test guidance and the optional fixture's setup and test adapter. The optional historical runner remains separate. No runtime, public contract, default level, editor dependency, import action, project resolution or release policy changes.
