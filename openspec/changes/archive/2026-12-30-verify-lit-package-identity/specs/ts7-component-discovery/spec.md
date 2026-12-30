# Spec Delta

## ADDED Requirements

### Requirement: Resolved package evidence in embedded reads

An embedded reader SHALL be able to query the package identity supplied by current incoming module resolutions for an exact declaration file. The result MUST distinguish agreement, conflict and missing evidence. The operation MUST stay framework-neutral, require a live lease and reuse current graph evidence without new module resolution. It MUST NOT expose the graph or confuse a supplemental implementation with a resolved declaration.

#### Scenario: An installed declaration remains at the same path

- **WHEN** a manifest edit changes the resolved package name at a stable declaration path
- **THEN** a reader of the new snapshot sees the new resolution even if a module record retains an earlier package hint
- **AND** an ordinary local module has no inferred package name and an expired read lease cannot query evidence

#### Scenario: Conflicting or partial incoming evidence

- **WHEN** several incoming resolutions target the same declaration
- **THEN** a missing ID cannot override a verified name and conflicting verified names cannot establish one owner
- **AND** checking this evidence does not request the module paths used by optional registration diagnostics
