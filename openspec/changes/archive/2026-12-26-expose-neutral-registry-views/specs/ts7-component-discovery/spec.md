# Spec Delta

## ADDED Requirements

### Requirement: Standalone registry views over discovery results

The discovery package root SHALL export `RegistryView`, `createRegistryView`, and the framework-neutral member, property, attribute, event, slot, superclass, declaration and coverage queries. The read-only view MUST adopt the supplied discovery records and snapshot metadata and remain independent of core, live checker objects and mutable session indexes.

#### Scenario: An installed library is indexed without an analyzer host

- **WHEN** a caller imports the packed discovery root with core absent and indexes the results of eager collection or lazy enrichment
- **THEN** the view resolves primary and alternate registrations and declaration identities, exposes iteration in record order, and returns explicit misses for absent keys
- **AND** an inherited alias resolves to its property with the base declaration evidence, an instantiated generic member retains its collected type, and event, slot and superclass lookups preserve their recorded evidence
- **AND** the lookup helpers preserve not-collected, incomplete and undocumented coverage independently

#### Scenario: An input container outlives its original use

- **WHEN** a caller reorders a result's component array or replaces its issue and overlay lists after constructing a view
- **THEN** the view retains its original iteration, lookup results, issues and overlays while sharing the original `ProjectIdentity` and record objects by reference
- **AND** disposing the session leaves the view readable but rejects further reference resolution on that session

#### Scenario: A rebuilt dependency changes an alias

- **WHEN** a verified installed base's alias changes and discovery refreshes the dependent component
- **THEN** the new view resolves only the new mapping and agrees with fresh discovery, while the retained view still resolves the previous mapping
- **AND** each view preserves its project, snapshot, generation, overlays, issues, observed importers and resolution counts when supplied

#### Scenario: An edit changes only one of two equal member types

- **WHEN** two components expose numeric members and a template supplies a numeric expression in either lookup order in eager and lazy mode
- **AND** only one component changes type
- **THEN** a fresh lookup observes the changed type, while only eligible reused members resolve through the successor with current read, write and signature handles of the requested kind
- **AND** the session rejects the old expression, invalidated member, wrong reference kind and foreign reference, even if a retained view still exposes the old records
