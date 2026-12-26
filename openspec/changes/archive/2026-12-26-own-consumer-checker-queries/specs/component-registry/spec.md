# Spec Delta

## ADDED Requirements

### Requirement: Embedded consumer queries in analyzer core

Core SHALL select consumer nodes by UTF-16 position or exact range and perform registry assignability on the captured project's checker independently of the three standalone discovery queries. These operations MUST preserve lexical narrowing, cancellation and opaque reference validity without enriching unrelated members.

#### Scenario: Ready program before the first view

- **WHEN** an eager caller queries a relative file by position and range, displays the resulting types and compares the references before collection
- **THEN** it uses the active program without publishing a view, while a lazy session with no active scope rejects those queries

#### Scenario: Position and range before enrichment

- **WHEN** a scoped caller queries an identifier inside a compound call by position and the entire call by exact range before and after template extraction
- **THEN** the position selects the deepest containing node and the range selects the complete expression, even when their checker types differ
- **AND** repeated lookups preserve snapshot identity without requiring a target for child content

#### Scenario: Expression and target have separate roles

- **WHEN** a caller queries a typed array, inline literal, narrowed value, generic call or its local result and compares it with an asymmetric member's write reference
- **THEN** the comparison uses the captured expression and setter types independently of the getter
- **AND** the existing comparison against a collected member read reference retains its separate read semantics
- **AND** missing or erroneous evidence yields no expression reference while explicit `any` retains one

#### Scenario: An overlay overtakes a registry comparison

- **WHEN** a target changes during a pending comparison
- **THEN** the pending reader finishes on its original snapshot or rejects on cancellation, and a fresh comparison sees the new target
- **AND** stale expressions, invalidated members, wrong handle kinds and foreign references fail, while explicitly retained members resolve through the successor
