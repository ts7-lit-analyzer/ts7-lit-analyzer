# Spec Delta

## ADDED Requirements

### Requirement: Renamed discovery package and preserved history

The discovery directory SHALL be `packages/cem-analyzer` and its public package name SHALL be `@ts7-lit-analyzer/cem-analyzer`. Current code, tests, CI and documentation SHALL use that identity. Archived changes and historical research SHALL remain unchanged.

#### Scenario: Consume the renamed package

- **WHEN** a user installs discovery or imports its root or `./embedded` export
- **THEN** the package resolves as `@ts7-lit-analyzer/cem-analyzer` and preserves its existing API and behavior

#### Scenario: Preserve historical records

- **WHEN** the rename is applied
- **THEN** `openspec/changes/archive/` and `docs/research/` retain their original contents while current sources and documentation use the new identity

### Requirement: Revision-specific discovery identity in comparisons

Each performance comparison endpoint SHALL use its own discovery directory, package name, manifest and workspace links. A comparison MUST NOT apply the new discovery path or package name to the older revision.

#### Scenario: Compare across the rename in either direction

- **WHEN** one revision uses `cem-analyzer-ts7` and the other uses `cem-analyzer`
- **THEN** each build reads its own discovery manifest and workspace links, and the runner maps only that intended identity change for comparison in either direction

#### Scenario: Materialize an older revision

- **WHEN** a comparison uses a pre-rename commit as its base or head
- **THEN** the runner locates `packages/cem-analyzer-ts7` in that revision without requiring `packages/cem-analyzer` to exist

### Requirement: Equivalent graph evidence across the rename

A cross-revision discovery rename MAY be compared only with equivalent external resolutions, compiler inputs and workspace links. Any unrelated dependency or graph change MUST fail verification and prevent a relative performance verdict.

#### Scenario: Reject an actual dependency change

- **WHEN** a revision also changes a third-party resolution, integrity, peer context, build tool, transitive edge or unrelated workspace resolution
- **THEN** the comparison fails with the offending input and no relative verdict

#### Scenario: Prove the installed graph

- **WHEN** the comparison prepares isolated products in either direction
- **THEN** the installed graph matches the checkout's revision-specific declarations, and no test-only or alternate-path package substitutes for the intended discovery input
