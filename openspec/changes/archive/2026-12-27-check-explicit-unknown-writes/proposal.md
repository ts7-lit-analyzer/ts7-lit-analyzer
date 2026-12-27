# Proposal

## Why

[Issue #85](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/85) shows a direct property write from an explicitly declared unknown value that TypeScript rejects. The analyzer drops this value before the checker can compare it, leaving the CLI successful with incomplete coverage.

## What Changes

- Preserve a directly referenced, explicitly annotated unknown value as a property write operand, including a named field and a simple destructured field.
- Let the existing checker and rule policy decide the write using the actual flow type and effective target.
- Keep unknown child content, unproven results and unavailable evidence incomplete. Verify CLI exit status and diagnostic locations.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` defines the proof for an explicit source in a direct property write.
- `lit-binding-rules` applies the configured incompatibility rule and preserves independent placement checks.

## Impact

Core binding analysis, rule regression tests and built CLI coverage. No new options, dependencies or changes to TypeScript project ownership.
