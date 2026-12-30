# Spec Delta

## ADDED Requirements

### Requirement: Own decorators above nested imported subclasses

Discovery SHALL retain effective compiled Lit decorators on a concrete installed component's own public property or paired public getter and setter above a verified chain of imported subclass factories. It SHALL keep the consumer declaration authoritative and MUST NOT use this evidence to infer helper attributes, inherited options or complete coverage.

#### Scenario: An outer factory requires the inner addition

- **WHEN** a component extends two or more nested relative imports, each factory returns a direct subclass of its input, and only the inner return satisfies the outer constraint
- **THEN** the current consumer checker verifies each application from the base outward against its corresponding emitted constructor surface
- **AND** either position of the preserved constructor parameter is supported when the emitted intersection matches the signature order
- **AND** an independently decorated Boolean property accepts a valid toggle and diagnoses an invalid toggle at the original name while direct property checks still use the declaration

#### Scenario: Distinct accessor read and write types

- **WHEN** a verified own `count` getter reads numbers, its paired setter accepts numbers and strings, and its attribute is named `quantity`
- **THEN** discovery exposes `quantity`, preserves both distinct checker references and allows a string property write while rejecting an object
- **AND** an unpaired or competing accessor cannot supply the mapping

#### Scenario: The base import bypasses a barrel

- **WHEN** a declaration names a relative barrel and the implementation reaches the same exported base directly
- **THEN** recovery requires the paired modules and the same unique named value within the selected installed package
- **AND** an unexecuted barrel supplies no side effects or extra registration evidence

#### Scenario: Unproven route or ownership

- **WHEN** a required module is missing, a binding changes, a factory does not preserve its argument, the intermediate constraint fails, or an added constructor surface differs
- **THEN** the new route supplies no mappings and independent declaration checks survive
- **AND** a contribution competing with a concrete member, a non-public or ambiguous declaration, or an unsupported effective configuration cannot authorize that mapping

#### Scenario: Stable class identity and instance initialization

- **WHEN** a returned subclass forwards the constructor arguments and initializes a field with an unshadowed platform `attachInternals()` call
- **THEN** its assignment competes only with that field, including when a global augmentation repeats the platform signature
- **AND** an unproven initializer call, replaced base class or prototype cannot authorize the new route

#### Scenario: Missing outer implementation with a permissive constraint

- **WHEN** the outer factory also accepts the original base but its installed implementation disappears
- **THEN** the nested proof cannot authorize an own decorator or a static map through a missing-helper fallback
- **AND** independently verified replacement or disablement of a decorated field still takes precedence, while a known plain helper cannot establish an override

#### Scenario: Rebuild without a consumer edit

- **WHEN** an installed helper, base route or decorator changes, including alias replacement, disablement and restoration
- **THEN** eager and lazy analysis agree with a fresh consumer on the effective mappings and missing evidence after the change
- **AND** unrelated consumer edits do not reread unchanged installed artifacts
