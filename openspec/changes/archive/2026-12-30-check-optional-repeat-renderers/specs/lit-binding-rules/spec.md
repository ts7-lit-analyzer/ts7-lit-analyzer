# Spec Delta

## ADDED Requirements

### Requirement: Placement on the fallback of an optional repeated child

Core SHALL preserve proven directive placement errors in a reachable fallback of a verified Lit `repeat` call, independently of other child outcomes.

#### Scenario: A reference is rendered only when the third callback is absent

- **WHEN** an inline second callback returns a verified element-only reference directive and an optional third renderer can return text or an unknown value
- **THEN** eager and lazy checks report one `no-invalid-directive-binding` on the original UTF-16 child expression and the built CLI fails on the error
- **AND** a text result adds no issue and an unknown result adds one `binding-type-unavailable` at that range
- **AND** muting placement removes only its diagnostics, preserving independent issues and avoiding a substitute error
- **AND** the CLI for these two calls reports two errors and one issue by default, then zero errors and one issue with placement muted, exiting 0 in the muted case unless `--fail-on-incomplete` applies
