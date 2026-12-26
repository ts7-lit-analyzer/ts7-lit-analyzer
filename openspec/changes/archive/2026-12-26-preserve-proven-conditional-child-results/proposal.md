## Why

[Issue #111](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/111) reports that moving a conditional call into a local changes child coverage. On TS 7.1.0-beta the `unknown` context of an inline Lit substitution can enter the omitted fallback's type parameter. The call and its resolved signature both return `unknown`. The real callback still returns a checked template. A general replacement of missing type arguments with declaration defaults would hide other possible outcomes.

## What Changes

- Record the checker behavior and controls in a reproducible single-program study, including custom helpers, aliases and a borrowed signature.
- Preserve the original checker result. Recover child outcomes for the verified Lit conditional when the runtime contract and callback evidence account for the omitted branch. Keep uncertainty in unproven helpers and branches.
- Update the comparison with pinned legacy behavior, reference app, CLI and editor coverage checks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` recognizes proven child outcomes of a conditional with an omitted branch.

## Impact

Core's existing value classification supplies the evidence. The `lit-binding-rules` child renderability, placement and precedence contract stays intact. The saved CLI, VS Code, package testing and parity reporting keep their existing policies. No new public API, host inference, declaration edits, temporary program or property-write work is required.
