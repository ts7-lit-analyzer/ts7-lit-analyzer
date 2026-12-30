# Spec Delta

## ADDED Requirements

### Requirement: Legacy Lit accessor decorators in source

In a TypeScript source project using legacy decorators, discovery SHALL collect the effective Lit property or state configuration of an unambiguous named instance accessor using the same decorator identity, options, evidence and publication policy as a field. It MUST NOT infer a writable public property from a reactive mapping.

#### Scenario: A getter has a restricted setter

- **WHEN** an instance member in source or a declaration file, with or without a decorator, has a public getter and a private or protected setter
- **THEN** the public manifest reports a readonly field in either declaration order, while preserving the getter and any independently supported alias
- **AND** an unavailable generic substitution alone does not make a public setter readonly

#### Scenario: An accessor supplies the mapping

- **WHEN** a canonical property decorator configures a public getter, a setter, or one side of a getter and setter pair with a different write type
- **THEN** eager and lazy views expose the proven attribute name and decorator provenance including aliases, and a getter alone supplies no write type
- **AND** a verified state decorator or disabled attribute contributes no public attribute for that configuration

#### Scenario: Local options and changed input

- **WHEN** a decorated accessor uses a stable local options object and the options, decorator or accessor change on the next snapshot
- **THEN** effective evidence on the unchanged consumer agrees with fresh discovery, including inherited aliases and removal of obsolete names

#### Scenario: Competing accessor decorators

- **WHEN** a recognized legacy Lit decorator occurs in a stack or on a pair with decorations on both declarations
- **THEN** the known member receives unresolved configuration, hiding a displaced inherited alias without losing independent sibling mappings
- **AND** an unrelated decorator alone cannot establish a Lit mapping

#### Scenario: Unsupported syntax or identity

- **WHEN** only a lookalike decorator, a static or ambient accessor, an unsupported computed key or an accessor without verified legacy decorator mode would provide the mapping
- **THEN** it cannot supply this source fact
- **AND** a declaration file remains authoritative for member types and requires independent metadata for Lit conversions
