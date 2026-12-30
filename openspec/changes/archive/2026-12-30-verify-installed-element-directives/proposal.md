# Proposal

## Why

[Issue #56](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/56) separates unavailable types from verified directive behavior. A published directive can lose only its result wrapper through an unresolved transitive import. The selected factory signature, implementation, element guard and effective update can still be checked independently.

## What Changes

- Recognize verified, element-only no-change factories from installed ES modules, including named import aliases and a conditional alternative that is a verified Lit sentinel.
- Use bounded project-owned evidence for the installed export and the current checker for the declaration, Lit symbols and update result.
- Keep unresolved effective updates, ordinary opaque directives and writes through other kinds of parts conservative. Do not repair project dependencies, add settings or change diagnostic IDs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Expose bounded, verified installed factory sources only to a captured embedded reader.
- `lit-template-analysis` — Distinguish a missing generic wrapper from a missing effective result when the element contract has independent evidence.
- `lit-binding-rules` — Limit the new evidence to the element part while preserving independent diagnostics.

## Impact

The discovery engine owns installed inputs. Core owns directive interpretation. Both hosts consume the same results. No public registry fields, compiler options, project-specific configuration, additional programs or runtime execution are needed.
