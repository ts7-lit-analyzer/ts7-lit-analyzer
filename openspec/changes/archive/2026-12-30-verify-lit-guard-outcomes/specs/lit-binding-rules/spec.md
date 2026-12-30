# Spec Delta

## ADDED Requirements

### Requirement: Guard outcomes retain their receiving part

Core SHALL check a proven Lit guard callback result under the same compatibility and placement rules as the value received directly by the original part. It MUST use one checker and snapshot for all type decisions and preserve the original source ranges and independent rule controls.

#### Scenario: A property receives a guarded value

- **WHEN** an input's `.value` binding receives a guarded string, number or a direct Lit `noChange` sentinel
- **THEN** only the number produces `no-incompatible-type-binding` on the property name
- **AND** a directly returned `nothing` retains the project's nullability rules for a property write

#### Scenario: Guarded alternatives, listeners and attributes

- **WHEN** a callback returns a number or a canonical `noChange` to an input value property
- **THEN** the numeric alternative still produces the incompatible write
- **AND** a guarded callable is valid for a listener while a number fails the listener rule
- **AND** guarded Boolean toggles and ordinary text attributes retain normal binding semantics

#### Scenario: A directive is returned by a callback

- **WHEN** a guard directly returns a genuine `ref` in a child or element part
- **THEN** only the child receives `no-invalid-directive-binding` on the original child expression
- **AND** disabling placement never substitutes a wrapper mismatch and another independent invalid write remains visible
- **AND** an unproven nested directive stays incomplete, including in the CLI with coverage reporting enabled
