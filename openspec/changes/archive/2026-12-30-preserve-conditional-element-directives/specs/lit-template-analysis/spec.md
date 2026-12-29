# Spec Delta

## ADDED Requirements

### Requirement: Conditional reference directives in element position

Core SHALL preserve direct Lit reference directive evidence in an element expression that chooses between a verified `ref` call and a Lit sentinel. It MUST verify the original alternatives using the captured project and snapshot. It MUST NOT identify a call from its spelling or return type alone.

#### Scenario: Either arm can install the reference

- **WHEN** a conditional element binding selects between a direct non-spread Lit `ref` call with a verified declaration, wrapper and backing class and `nothing` or `noChange` in either order, including imported aliases and parentheses
- **THEN** both alternatives are supported without a placement finding or incomplete coverage in either discovery mode

#### Scenario: The proof cannot explain the entire conditional

- **WHEN** a call of unrelated origin returns the same wrapper, the second value is itself opaque, the checker loses a type or an incompatible value falls outside the verified forms
- **THEN** the existing type and coverage checks remain in effect on the original expression range
- **AND** unrelated diagnostics and their rule settings remain independent

#### Scenario: Alternatives must have individual evidence

- **WHEN** the other arm can produce either the same wrapper or a sentinel, a spread supplies the arguments, or a call only borrows the wrapper type
- **THEN** the opaque alternative retains its unsupported coverage issue
- **AND** a widened symbol or copied sentinel cannot prove a reference and sentinel pair
- **AND** an unknown result retains missing type coverage, while a changed declaration returning a number retains the type error on the conditional

#### Scenario: An empty wrapper absorbs the other type

- **WHEN** a boolean of unknown truth value selects a verified reference or a single non-union numeric value and TypeScript reduces the expression to the reference wrapper
- **THEN** the original conditional receives one incompatible element diagnostic and no unsupported issue
- **AND** a narrowed condition cannot introduce a new failure on an unreachable value
