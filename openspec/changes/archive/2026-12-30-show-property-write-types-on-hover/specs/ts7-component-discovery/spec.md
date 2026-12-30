# Spec Delta

## ADDED Requirements

### Requirement: Repeated default type display in one snapshot

After resolving an opaque reference to its eligible current native type, discovery SHALL reuse a successful default display for a subsequent query of the identical native type in that snapshot. Display reuse MUST NOT authorize a reference, determine assignability or substitute for a different formatting context.

#### Scenario: Sequential queries for the same type

- **WHEN** a caller requests default text repeatedly for a resolved type, including a write reference used by a property hover
- **THEN** the checker formats that native type once after a successful call and subsequent queries still validate their references
- **AND** a signature, stale or foreign reference remains ineligible even if matching text was previously returned

#### Scenario: A query fails or its snapshot changes

- **WHEN** a checker display request fails or another project or snapshot serves a subsequent query
- **THEN** the previous failure or text cannot supply the subsequent answer
- **AND** the current operation retains its normal cancellation and snapshot lifetime checks
