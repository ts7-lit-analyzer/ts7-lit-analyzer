# Spec Delta

## ADDED Requirements

### Requirement: Directive placement in conditional child alternatives

Core SHALL apply existing placement policy on the original child range to either proven reachable callback of a three-argument Lit `when`. It MUST preserve unrelated diagnostics and coverage gaps.

#### Scenario: Adding or removing a fallback

- **WHEN** a child selects a misplaced element directive on a reachable branch and the fallback is added, changed or removed
- **THEN** eager and lazy analysis report one `no-invalid-directive-binding` on the original UTF-16 child expression for the same violation while it remains reachable
- **AND** disabling or suppressing placement leaves independent errors and opaque outcomes intact without relabeling the placement failure
