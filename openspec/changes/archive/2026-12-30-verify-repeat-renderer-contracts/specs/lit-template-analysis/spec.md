# Spec Delta

## ADDED Requirements

### Requirement: Resolved item templates for repeated children

Before using callback results from a direct Lit `repeat` call as child outcomes, core SHALL verify the resolved item template of the selected declaration using the captured project checker. It MUST NOT infer a supported renderer from names, printed types or callback assignability alone.

#### Scenario: An altered alias still accepts a value-returning function

- **WHEN** an installed declaration preserves the usual overloads but resolves `ItemTemplate<T>` to a callback returning `void` instead of `unknown`
- **THEN** a callback returning a direct Lit reference directive and one returning a string each produce one `binding-type-unavailable` on the full child expression with no inferred placement finding
- **AND** default CLI execution succeeds while the incomplete policy can fail the same selection

#### Scenario: Supported and uncertain signatures

- **WHEN** the selected overload uses the verified item and numeric index parameters and the supported result
- **THEN** two arguments, a definite third renderer and an explicit undefined third argument retain existing renderer selection and placement behavior
- **AND** a concrete item in place of its generic parameter, an incorrect index, competing signatures, callback unions and missing return evidence cannot prove rendered outcomes

#### Scenario: A declaration changes under an unchanged call

- **WHEN** the renderer contract changes between a supported and an unsupported form in an otherwise unchanged program
- **THEN** eager and lazy analysis agree with fresh results on the new snapshot and preserve independent diagnostics
- **AND** the analyzer emits no call signature errors
