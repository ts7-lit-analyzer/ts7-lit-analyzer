# Proposal

## Why

[Issue #56](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/56) This follow-up covers the distinction between an opaque wrapper and a proven directive result through an alias. Earlier changes addressed placeholder names, no-op directives and conditional references. A direct Lit classMap or styleMap binding checks its placement and its string write. Moving that same call into a local constant currently loses both checks even when the initializer is unambiguous and every use is a template interpolation.

## What Changes

- Follow a proven map directive initializer at a direct local constant use.
- Apply the existing placement and value checks at the receiving binding, including when a single constant is used more than once.
- Retain incomplete coverage for opaque, escaping or unverified values and preserve the direct-call boundary for code actions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — Preserve canonical map directive evidence across local constant storage.
- `lit-binding-rules` — Apply placement and string checks on the receiving part of each verified use.

## Impact

Core binding semantics and consumer tests. No new rule, configuration, quick fix, declaration lookup service or host behavior.
