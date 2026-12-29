# Spec Delta

## ADDED Requirements

### Requirement: Component-specific mixin attribute evidence

Registry views SHALL expose verified mixin contributions only on the affected components. Eager and lazy results MUST agree on mapping, provenance, coverage and current declaration identity regardless of query order. Refresh SHALL reconsider affected successful and failed proofs and preserve earlier views.

#### Scenario: Multiple components share a factory

- **WHEN** one component retains the verified `label` mapping, a second has an independently confirmed replacement `caption` and a third disables the attribute
- **THEN** each view resolves only the corresponding effective names, including when the superseded name is queried first
- **AND** neither the shared declaration nor an unrelated component acquires configuration from any use of that factory

#### Scenario: Configuration owner and member declaration

- **WHEN** a mixin contributes `a-label` and the component declares `z-own`
- **THEN** the writer provenance identifies `a-label` as inherited so local `z-own` ranks first
- **AND** an independently proved subclass replacement is local and the field retains its canonical declaring surface

#### Scenario: Changes outside the consumer

- **WHEN** a source decorator changes, a paired implementation is removed or rebuilt with a different alias, or a declaration conflict appears and is removed
- **THEN** an unchanged consumer sees the same evidence as fresh analysis after each change and restoration
- **AND** the previous view retains its prior facts and an unrelated template-only change reuses verified artifact reads and parses
