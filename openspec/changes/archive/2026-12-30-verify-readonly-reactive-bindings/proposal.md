# Proposal

## Why

[Issue #61](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/61) asks what a Lit converter proves about a readonly member. A runtime probe also exposed a difference between the source and compiled forms of the same decorated accessor. A writable setter can lose its verified attribute mapping in source and skip an independent error.

## What Changes

- Recognize verified Lit property and state decorators on named instance accessors in source under TypeScript legacy decorator emit. Preserve option provenance, visibility, invalidation and attribute suppression.
- Exercise source and compiled consumers against direct TypeScript assignments and actual Lit updates. Keep the existing unavailable-write policy when only a read type or runtime metadata is available.
- Check lazy and eager analysis, built CLI behavior and editor queries. Add a real Extension Development Host regression alongside the saved-file checks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Collect accessor configuration through the existing Lit strategy.
- `lit-template-analysis` — Preserve the public write boundary for both property completion APIs.
- `lit-binding-rules` — Check inbound accessor declarations against the setter. Use a verified inbound mapping only with a proven write target. Cover readonly, getter-only and asymmetric accessors independently.

## Impact

Discovery and existing binding consumers. No new rule, public type, application configuration, command flag, emitted-code recognition or browser dependency.
