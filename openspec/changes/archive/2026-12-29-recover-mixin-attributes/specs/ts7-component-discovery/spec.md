# Spec Delta

## ADDED Requirements

### Requirement: Reactive fields introduced by a returned mixin class

Discovery SHALL recover Lit metadata for a verified field introduced by a returned subclass. The current consumer checker SHALL establish the factory signature, supplied base, effective public member and all type comparisons. Source uses that same snapshot. Installed JS MUST supply only detached facts from the bounded isolated program through a verified package and export path. Declarations retain type authority. Discovery MUST never execute package code.

#### Scenario: Source factory with a declared public surface

- **WHEN** a single-argument generic factory returns its local class extending the supplied base as the intersection of that base constructor and a constructor for a public surface with `label?: string`
- **AND** the returned class declares `label` with a canonical Lit property decorator using String conversion
- **THEN** the concrete subclass exposes the `label` attribute with that conversion and the original checker-resolved property
- **AND** unrelated fields and classes sharing the same public surface gain no inferred attribute

#### Scenario: Installed decorator and declaration pair

- **WHEN** the installed component extends the imported factory applied to the declared base and the paired implementation decorates the same returned class field with neither JavaScript nor authoring files in the consumer program
- **THEN** matching package instance, export, base and added member identity allow the same mapping as source, retaining declaration read and write references and ranges after disposal of the isolated program
- **AND** a field with an explicit alias is exposed only under that alias and a disabled attribute or state field provides no mapping

#### Scenario: Missing evidence and mismatched artifacts

- **WHEN** only declarations exist, the mixin JavaScript is missing, the export or base differs, the return is ambiguous, a helper is shadowed, or a structurally identical field from another declaration is substituted for the required member
- **THEN** the uncertain contribution stays incomplete without inferring an attribute from the field's spelling or type
- **AND** independently verified mappings and direct property checks survive

#### Scenario: Composition and effective configuration

- **WHEN** two nested verified factories introduce distinct public fields with distinct aliases
- **THEN** both mappings are available, even when both local classes use the same name in separate scopes
- **AND** if two contributions instead compete for a field or alias, only the ambiguous bindings remain unresolved

#### Scenario: An installed subclass overrides the field

- **WHEN** a verified subclass independently replaces the alias with `caption` or disables the mapping
- **THEN** only the replacement or the explicit disablement takes effect even if the mixin JavaScript is unavailable
- **AND** an unverified replacement cannot restore a superseded name
