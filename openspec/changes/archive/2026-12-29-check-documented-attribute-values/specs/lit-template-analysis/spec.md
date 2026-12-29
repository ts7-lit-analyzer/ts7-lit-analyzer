# Spec Delta

## ADDED Requirements

### Requirement: Standalone documented HTML attribute contracts

For a known standalone component attribute, core SHALL recognize an unambiguous original class-level `@attr` or `@attribute` type of `boolean`, `string`, a string literal or a finite union of string literals. This contract SHALL constrain only HTML input. It MUST NOT supply a member, a property type or a runtime converter, displace verified configuration, or derive type evidence from presentation text.

#### Scenario: Proven source and declaration owners

- **WHEN** a component in source or an installed declaration documents `@attr {'top' | 'bottom'} position` and `@attribute {boolean} inline` without corresponding fields
- **THEN** eager and lazy diagnostics use those contracts for the exact effective attribute names, whether discovery retains or omits a same-name field placeholder
- **AND** property writes, hover, completion and definition retain their independent eligibility and provenance

#### Scenario: Unavailable or conflicting evidence

- **WHEN** only a manifest, an ignored or unrelated owner, duplicate tags, malformed syntax, an alias, an import type or an unsupported type could supply the contract
- **THEN** that evidence cannot authorize a value check and a binding lacking required evidence remains incomplete
- **AND** a verified field mapping keeps its own conversion and type, an unknown converter stays unresolved and a displaced or disabled alias stays inactive

#### Scenario: One checker and no additional snapshot

- **WHEN** the analyzer checks documented inputs alone or alongside fresh contextual property writes
- **THEN** every assignment comparison uses types from the current project checker and snapshot
- **AND** the documented checks create zero child snapshots and leave the contextual batch size, snapshot count and diagnostics unchanged

#### Scenario: Current answers after edits

- **WHEN** the consumer changes, or a supported declaration changes its literal choices, becomes ambiguous or is restored while the consumer stays unchanged
- **THEN** the next analysis matches fresh diagnostics and coverage in both discovery modes without reusing stale checker types
