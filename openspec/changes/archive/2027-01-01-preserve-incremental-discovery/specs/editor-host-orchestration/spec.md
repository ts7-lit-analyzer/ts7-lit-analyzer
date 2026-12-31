# Spec Delta

## ADDED Requirements

### Requirement: Preserve verified external change scope

A live editor project SHALL carry evidence of continuously observed external changes from the last committed program through synchronization. A verified local disk edit MUST NOT by itself require comparing every unchanged source and its metadata. A path notification alone MUST NOT establish that all other inputs are unchanged.

#### Scenario: An observed file changes on disk

- **WHEN** an external edit changes one known contributor under continuous observation with stable configuration, membership and resolution and the canonical successor confirms the complete change set
- **THEN** the host refreshes affected consumers without comparing source and metadata across all unchanged modules or restarting discovery for unrelated packages
- **AND** unrelated residents retain their accepted results, pending deadlines and running work

#### Scenario: A disk event overlaps unsaved edits

- **WHEN** an external change arrives while unsaved edits are pending and the first refresh is superseded
- **THEN** the next eligible attempt accounts for the complete outstanding set against its committed predecessor and preserves the current overlay for each open document
- **AND** deferred changes follow the configured trigger and obsolete results remain unavailable

#### Scenario: The host cannot prove continuity

- **WHEN** a watch gap, unverified alias, unresolved input, configuration event or conflicting source version prevents proving the change set
- **THEN** the host verifies every uncertain input against the canonical project before accepting results
- **AND** diagnostics, completion and definition agree with a fresh project under the same settings and overlays
