# Spec Delta

## ADDED Requirements

### Requirement: Installed source evidence for declared class factories

Embedded analysis SHALL be able to associate a public named ES module export with a bounded installed implementation when the selected declaration describes a callable returning a generic result over a local class constructor. Discovery SHALL supply only framework-neutral evidence under the current project lease. It MUST NOT interpret a binding, infer a type from JavaScript or add an implementation to the consumer program.

#### Scenario: Explicit public entry with a named implementation

- **WHEN** a package's verified public entry pairs declarations and JavaScript and the implementation exports the factory locally or forwards a named export directly to its paired leaf
- **THEN** a reader can identify the exact public entry, export and installed leaf for the matching declaration, including a declaration barrel flattened in the installed output
- **AND** a different public entry, an ambiguous export, an unpaired file, a different package instance or a second link inside the package supplies no such evidence

#### Scenario: Input ownership and resource limits

- **WHEN** an implementation is denied, unobserved, malformed, missing, outside the verified package or beyond the remaining recovery budget
- **THEN** no positive evidence can be derived from it and existing component and metadata collection retains priority
- **AND** neither an unrelated entry nor an authoring source reached by a declaration map can supply a replacement

#### Scenario: Refresh and lease lifetime

- **WHEN** a participating entry, declaration, export map or implementation changes or is restored
- **THEN** a refreshed eager or lazy consumer agrees with fresh analysis, including supported overlays
- **AND** an expired reader cannot obtain evidence and a superseded or cancelled result cannot publish it
- **AND** an unchanged verified recovery does not reread implementation text on repeated analysis
