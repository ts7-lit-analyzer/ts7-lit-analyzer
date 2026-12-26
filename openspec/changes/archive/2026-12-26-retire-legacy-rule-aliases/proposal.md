## Why

[Issue #10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) retires eight deprecated switches before the new editor and indexing work. The [pre-implementation audit](audit.md) documents the behavior in all three packages, including the previous `ruleLevel` change. Explicit rule levels give both hosts the same configuration.

## What Changes

- **BREAKING** Remove the eight Boolean settings and the public `ruleAliases` export. Reject retired settings in the effective analyzer entry with migration guidance. Keep the validated ID list independent of those names.
- Preserve the level vocabulary, host precedence and unrelated compatibility paths. Add a scoped settings schema, verify packed consumers and update the CLI and editor migration documentation.
- Scope this change to configuration. Separate changes under #10 will cover the indexing and editor operations. No CI or release automation changes belong here.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-binding-rules` will define explicit project levels, the public settings export and supported rule IDs.
- `cli-diagnostics` will reject retired settings before processing valid overrides.
- `vscode-lit-analysis` will handle retired settings as invalid profiles and provide schema guidance for migrated projects.

## Impact

The shared core validator, CLI options, server profile, extension schema, reference projects, package and host tests and migration guides are affected. Historical fixtures continue to exercise the old tools unchanged.
