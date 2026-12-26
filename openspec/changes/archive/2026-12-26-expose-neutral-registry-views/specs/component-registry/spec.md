# Spec Delta

## ADDED Requirements

### Requirement: Compatible neutral registry exports in core

Core SHALL re-export the standalone view factory, view and query contracts and framework-neutral lookups from discovery. It SHALL retain session coordination, overlay handling, cancellation, disposal, Lit-specific ambiguity policy and provisional documentation joins. Shared lookup state MUST NOT introduce mutable access to discovery indexes.

#### Scenario: Existing imports after the move

- **WHEN** an installed consumer uses the existing core imports and another uses the discovery imports on the same records
- **THEN** both entry points expose compatible types, and with one shared installation of discovery the neutral functions are reference-identical and return the same results and records
- **AND** the standalone view cannot introduce provisional documentation or Lit diagnostics into verified component facts

#### Scenario: Lookup positions survive an equivalent layout

- **WHEN** a new registry generation changes a record without changing its project or ordered lookup keys
- **THEN** core reuses the verified positions for registration and template indexes and returns records and ranges from the requested view
- **AND** changing the project, record order, declaration identity or file, primary tag, registration order, name or scope prevents unsafe reuse

#### Scenario: Multiple registrations keep their evidence

- **WHEN** both installed factories index two declarations competing for a primary tag, an alternate tag, a scoped registration and an associated discovery issue
- **THEN** the neutral lookup preserves the existing deterministic first match together with access to all competing records, registration scopes and issues
- **AND** the core retains its ambiguity checks and cannot treat a contested registration as a proven binding target
