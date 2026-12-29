# Spec Delta

## ADDED Requirements

### Requirement: Source attribute mappings alongside class documentation

Discovery SHALL retain an independently verified, effective source mapping when a class also documents the same name with `@attr` or `@attribute` and inherited installation evidence requires reconciliation. It MUST NOT promote a documentation placeholder to a field or use documentation as conversion evidence.

#### Scenario: An installed base lacks implementation metadata

- **WHEN** a source component extends a declaration-backed base, declares a public writable boolean field with a verified same-name reactive attribute and the built-in Boolean inbound conversion and documents that name on the class
- **THEN** the attribute resolves to the original field with its effective configuration and available description in both discovery modes
- **AND** ordinary presence and valid toggles receive complete checks, `?ready=${'oops'}` produces exactly `no-incompatible-type-binding` on `ready` when enabled, and independently incomplete inheritance remains visible
- **AND** muting the type rule creates no replacement issue and an unresolved custom converter keeps conversion coverage incomplete even for a proven name

#### Scenario: Documentation alone cannot restore a displaced field

- **WHEN** a field is plain, renamed, disabled, unresolved or disputed by another field for the same attribute
- **THEN** documentation cannot create, restore or disambiguate a field mapping
- **AND** an independently established alias retains its own field, while a genuine ownership collision between two verified fields remains unverified regardless of declaration order and whether the same-name field comes from installed metadata
- **AND** a stale member tag on a disabled or renamed source field cannot remove a separately confirmed mapping

#### Scenario: A source decorator changes independently of a consumer

- **WHEN** a source mapping is disabled, renamed or restored while the template stays unchanged
- **THEN** the next lookup, diagnostics and coverage agree with fresh analysis without transferring a stale field or type
