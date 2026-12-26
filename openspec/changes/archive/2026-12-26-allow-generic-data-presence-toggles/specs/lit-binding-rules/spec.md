# Spec Delta

## ADDED Requirements

### Requirement: Boolean source checks for generic data presence

Core SHALL accept a resolved generic data presence target for an expression-only toggle in both profiles. It SHALL still check the source as for any valid boolean destination. The source rule and target rule MUST NOT exchange responsibility when one is disabled. Other string attributes and ordinary text bindings retain their existing policy.

#### Scenario: Boolean, nullable and text inputs

- **WHEN** native and custom elements receive `?data-loading` with boolean, null, undefined, nullable boolean or string expressions
- **THEN** the boolean and nullish inputs pass and the string produces exactly one `no-incompatible-type-binding` on the original attribute name excluding the question mark
- **AND** disabling that rule yields no substitute warning or error

#### Scenario: Stronger non-boolean destination

- **WHEN** a component explicitly declares a string alias named `data-label` and an input uses `?type` alongside `?disabled`
- **THEN** the string alias and `type` keep only `no-invalid-boolean-binding` even with invalid sources, and the boolean control still accepts boolean input
- **AND** disabling the target rule creates no source error on those invalid targets and preserves source errors on valid ones

#### Scenario: Ordinary data bindings and host parity

- **WHEN** the same generic attribute receives ordinary text, an ordinary boolean interpolation, and presence toggles
- **THEN** text is accepted, the ordinary boolean keeps `no-boolean-in-attribute-binding`, and presence follows the strict source policy
- **AND** eager and lazy analysis, CLI and the real editor agree on diagnostics and UTF-16 ranges for matching inputs
