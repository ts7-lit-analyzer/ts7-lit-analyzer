# Spec Delta

## ADDED Requirements

### Requirement: Packed markup index client

An offline consumer SHALL be able to typecheck and run the documented TS7 replacement for the legacy `indexFile` iterator through the installed core root export. The migration guide SHALL show the change in input, result shape, ownership and coverage without claiming binary compatibility with an old TypeScript program.

#### Scenario: Store an installed client's references

- **WHEN** an isolated client indexes a template from a consumer of a dependency using only the public packages and disposes its registry
- **THEN** the saved JSON references still identify the verified tag and a supported binding and their canonical declaration spans
- **AND** an aborted request through the exported `DiscoveryOperationOptions` rejects and a later uncancelled request can succeed before disposal
- **AND** consuming the result needs no workspace imports, document objects, compiler nodes, live registry, checker handles or VS Code APIs
