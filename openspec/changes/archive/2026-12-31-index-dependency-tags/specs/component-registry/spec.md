# Spec Delta

## ADDED Requirements

### Requirement: Unified tag lookup with independent semantic authority

The registry SHALL offer a consistent consumer lookup across project registrations and current dependency candidates. It MUST preserve distinct providers, evidence kinds and coverage. Only canonical discovery records may participate in semantic component lookups.

#### Scenario: An external name becomes a project component

- **WHEN** a real import introduces the indexed dependency declaration into the current TS program
- **THEN** the same provider appears once and ordinary lazy enrichment can supply its supported members and events
- **AND** removing the final import restores the external candidate if still declared, without retaining its old semantic references

#### Scenario: A name has two providers

- **WHEN** two physical packages expose the same tag or an unrelated external candidate shares a project component's spelling
- **THEN** the lookup preserves both origins and declines to choose an import provider by order
- **AND** external records neither replace nor invalidate an independently verified project binding

#### Scenario: A dependency offers only metadata

- **WHEN** only a manifest or an out-of-program declaration supplies a name
- **THEN** the lookup can expose its origin without inventing a component record, declaration range, checker type, member target or rename target

#### Scenario: Inputs change while a lookup is pending

- **WHEN** the project, consumer overlay, configuration, package identity or observed artifact revision changes before publication
- **THEN** the old request cannot publish a mixture of generations and a fresh lookup agrees with a clean analysis

### Requirement: Revalidate a route independently of its spelling

The registry SHALL bind each route revision to the consumer, project, physical package, resolution conditions, public specifier, runtime target, applicable class and definition identities, evidence kind, known site execution context and all observed input revisions including negative lookups. Callers MUST be able to detect stale routes without retaining native handles.

#### Scenario: The same public name resolves differently

- **WHEN** a package redirects a previously returned export to a new runtime file or removes it without changing version or consumer text
- **THEN** the former revision fails validation and cannot be published as current
- **AND** fresh resolution agrees with clean analysis, including when a nearer installation appears
- **AND** route validation requires no dedicated observation of the Lit factory body
