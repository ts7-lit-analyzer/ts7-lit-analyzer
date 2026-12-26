# Spec Delta

## ADDED Requirements

### Requirement: Isolated product builds across workspace ownership changes

The shared comparison runner SHALL verify the installed graph against the checkout and prepare each endpoint from its own declared product graph. A transfer of a uniquely owned, pinned external runtime leaf between directly connected workspace packages MAY be compared only with proof of identical external resolutions, compiler inputs and workspace links across both endpoints and the installation.

#### Scenario: An installed library changes owner

- **WHEN** a single directly declared external runtime leaf moves between two connected product packages without changing the exact pin, resolved key, integrity or dependency graph
- **THEN** each build exposes that runtime input to its declared owner using the same proven installed package in either comparison direction
- **AND** this holds when the other owner is outside the selected products and when a test helper still uses that library
- **AND** the frozen test tools cannot supply an undeclared package to a product build

#### Scenario: Insufficient evidence for a transfer

- **WHEN** the installed graph is stale, the owner or installed origin is ambiguous, the declaration disagrees with the lock, or the requested graph changes a version, integrity, peer, transitive edge, optional dependency, build tool or workspace resolution
- **THEN** the comparison fails with the offending input and no relative verdict
- **AND** a package available only through a test or transitive dependency cannot substitute for a direct runtime input

### Requirement: Exact reference application results across TS7 revisions

The shared TS7 workload SHALL use the same frozen reference project, operations and command sequence for both endpoints. Each endpoint MUST have exactly one independently established set of expected results before the workload runs. Recorded answers MUST NOT determine the expected result.

#### Scenario: Intentional change to a reference diagnostic

- **WHEN** two supported TS7 revisions have different reviewed results on the same saved applications
- **THEN** the runner checks all six invocations against the expected status, stderr and complete output for the corresponding endpoint before and after the same declaration edit
- **AND** reversing the endpoints reverses the assigned expectations, and identical contracts require identical results
- **AND** a single current run and the current application tests continue to require the current contract

#### Scenario: Refuse an incorrect output or an unknown contract

- **WHEN** a measurement returns the other endpoint's valid output, omits a coverage issue, alters a location or otherwise violates its assigned expectation
- **THEN** the scenario fails without a fallback attempt under a different expectation
- **AND** unknown or invalid contract evidence prevents measurement of that workload without creating a dependency on historical tools for unrelated scenarios
