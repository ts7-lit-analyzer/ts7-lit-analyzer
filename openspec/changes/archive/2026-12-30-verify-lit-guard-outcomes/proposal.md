# Proposal

## Why

This follow-up extends the built-in helper coverage recorded in [issue #62](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/62). A direct `guard` currently leaves both a valid child template and a numeric write to an input value opaque. The latter hides an actionable error.

## What Changes

- Resolve the proven outcome of a direct Lit `guard` in its receiving part for the generic and earlier non-generic declarations.
- Avoid loading unrelated declaration bodies when inspecting a returned call for directive provenance.
- Preserve incomplete evidence and the existing rules for nested directives, sentinels, range mapping and independent findings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — recognize the checked generic guard contract and its effective callback result.
- `lit-binding-rules` — apply established part semantics and rule precedence to that result.

## Impact

Shared template semantics and tests for the core session and built CLI. No new rule, configuration, file access or checker project.
