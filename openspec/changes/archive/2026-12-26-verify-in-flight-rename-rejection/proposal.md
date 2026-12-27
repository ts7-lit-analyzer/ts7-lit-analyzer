# Proposal

## Why

The Linux editor run for [a260ec6](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/commit/a260ec6c44d80504fe9c33cd43dbd2cd93643cc6) observed edits for two files when the local tag rename test expected none. The failure occurred at the case that adds a consumer. The output cannot show whether the Lit provider reached the intended mutation or which files the editor returned. This leaves a gap in the release evidence for [#11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11) and the rename contract of [#10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10).

## What Changes

- Verify that each rejection case starts from the intended file state and the correct rename site. Establish when state from a previous case has been reconciled.
- Verify that each injected change really occurs during validation. Require an empty edit from the real command and a complete result after recovery. Include the case and returned participants in failures.

## Capabilities

### New Capabilities

### Modified Capabilities

- `package-testing` requires direct evidence for a claimed rename interrupted by changes to disk inputs.

## Impact

The real Extension Development Host test gains stronger controls. The rename provider, TypeScript fallback rules, production APIs and CLI stay unchanged. A demonstrated stale edit after a valid claim requires investigation against the existing product contract.
