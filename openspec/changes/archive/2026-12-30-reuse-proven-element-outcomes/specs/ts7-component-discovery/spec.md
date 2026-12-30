# Spec Delta

## ADDED Requirements

### Requirement: Opaque identity for embedded source evidence

The project context SHALL supply a detached opaque identity to current embedded readers of the same project, snapshot, resolved package graph and installed source evidence. The identity MUST NOT expose a program, graph, sources, reader, native handles or semantic references. It MUST NOT authorize access to any of them.

#### Scenario: Registry generation changes alone

- **WHEN** repeated scope admission or enrichment publishes a later generation with the same active source evidence
- **THEN** the source evidence identity remains stable
- **AND** registry publications, snapshot retention and the eligibility of references follow their existing contracts

#### Scenario: Inputs or ownership differ

- **WHEN** a program, snapshot, resolved package evidence or installed sources are replaced, or independent contexts read identical files
- **THEN** their source evidence identities are distinct
- **AND** attempting to obtain an identity on an expired or superseded read fails without issuing a native query
