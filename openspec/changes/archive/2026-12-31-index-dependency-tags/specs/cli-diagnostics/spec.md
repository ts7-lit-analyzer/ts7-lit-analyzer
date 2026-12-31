# Spec Delta

## ADDED Requirements

### Requirement: Dependency index size notices

The CLI SHALL print a package size advisory on stderr once per affected package name in a selection, independent of report destination and diagnostic verbosity. It MUST preserve diagnostic totals, warning budgets and the existing incomplete coverage policy.

#### Scenario: Large dependency within budget

- **WHEN** a queried dependency reaches 1024 observed paths
- **THEN** the CLI prints a size warning, continues checking and does not count the notice as a rule warning or coverage issue

#### Scenario: Truncated dependency

- **WHEN** the 4096-path ceiling prevents a further lookup
- **THEN** the command keeps verified findings, reports incomplete coverage and exits 0 if no other failure applies
- **AND** the same result with --fail-on-incomplete exits 1
