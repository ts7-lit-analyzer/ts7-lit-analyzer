# Spec Delta

## ADDED Requirements

### Requirement: Embedded snapshot storage for expression queries

The embedded context SHALL let its owner reuse registered expression nodes and intern opaque references for types obtained in that read lease. It MUST keep expression origins separate from member origins and reject access after the lease expires. Standalone queries and declaration checks MUST remain independently available.

#### Scenario: Extraction already registered the node

- **WHEN** an embedded caller resolves an expression at its registered range
- **THEN** it receives the registered node without another traversal or source fetch, and repeated storage of its type returns the same snapshot reference
- **AND** the reference never gains member successor eligibility through type equality

#### Scenario: Concurrent sessions share source text

- **WHEN** two readers have identical source text in different projects or a reader retains a replaced program
- **THEN** the reference operation can only intern the type obtained from the selected node in its own captured program
- **AND** a foreign type, foreign node or previous program's changed source cannot supply evidence for the current handle store even when numeric type IDs match

#### Scenario: An expired reader attempts to store evidence

- **WHEN** a caller attempts to use the embedded reference operation after the read completes
- **THEN** it fails without changing the current handle store

#### Scenario: Independent installed consumer

- **WHEN** a standalone consumer loads the packed discovery API and queries expressions by position and range, compares references or checks installed mixin constraints
- **THEN** these operations remain available without core, including rejection of an incompatible mixin base
