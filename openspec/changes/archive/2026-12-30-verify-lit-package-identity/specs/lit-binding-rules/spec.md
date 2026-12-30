# Spec Delta

## ADDED Requirements

### Requirement: Package ownership of built-in directive calls

Core SHALL withhold built-in placement and helper behavior when the owning declaration has a conflicting package identity in the captured TypeScript program. It MUST preserve the unrelated call's ordinary checked result and other independent findings.

#### Scenario: A string function is named cache

- **WHEN** the installed module resolves `cache` to an unrelated package and the function returns a string in a title attribute
- **THEN** both direct and re-exported calls have no Lit placement error or incomplete issue, and the CLI exits successfully for that file
- **AND** a genuine Lit cache in the same part keeps its placement diagnostic and a same-named unrelated helper such as `live` contributes its ordinary result without unwrapping its arguments
- **AND** an independently incompatible ordinary result remains subject to type checking
