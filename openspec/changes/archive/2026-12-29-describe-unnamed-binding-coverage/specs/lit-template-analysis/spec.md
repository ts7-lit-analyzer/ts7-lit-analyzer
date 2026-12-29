# Spec Delta

## ADDED Requirements

### Requirement: Coverage for unnamed template positions

Core SHALL describe incomplete element and child expressions by their original position and enclosing element when available, without exposing generated identifiers or empty quoted targets. It SHALL preserve the original expression range and distinguish missing type evidence from opaque behavior in the results shared with hosts.

#### Scenario: An unnamed expression

- **WHEN** an element expression inside a start tag or a top-level child expression has an unknown or erroneous type
- **THEN** the issue is `binding-type-unavailable` at the original UTF-16 expression range with a description of the element position or template root
- **AND** independent diagnostics and existing named binding messages remain unchanged

#### Scenario: Directive evidence

- **WHEN** an element expression uses a recognized directive with opaque behavior, a proven no-change output, or an incompatible ordinary value
- **THEN** the opaque outcome produces `unsupported-lit-binding-value`, the no-change outcome succeeds and the incompatible value receives its type diagnostic
- **AND** aliases and conditional alternatives with the same evidence retain these outcomes

#### Scenario: Missing declaration evidence

- **WHEN** a missing transitive declaration yields an error type for a verified directive's render with inherited update, or for an overridden update despite a valid render
- **THEN** both eager and lazy analysis report exactly one `binding-type-unavailable` per affected expression and no unsupported issue for those expressions
- **AND** restoring the missing type as `typeof noChange` and refreshing the project clears both issues in the unchanged consumer, in agreement with fresh analysis
- **AND** an independent number in element position and an opaque directive retain one type diagnostic and one unsupported issue respectively throughout
