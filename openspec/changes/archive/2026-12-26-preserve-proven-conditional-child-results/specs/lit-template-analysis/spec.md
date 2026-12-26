# Spec Delta

## ADDED Requirements

### Requirement: Evidence for conditional child values

Core SHALL use the actual checker result for generic calls. When an inline two-argument Lit conditional loses its result to contextual `unknown`, core SHALL use its verified exported value, selected declaration and checked callback result to assess the child outcomes of that callback and the omitted branch's `undefined`. This recovery MUST NOT change the expression's type, infer arbitrary generic defaults or run user code.

#### Scenario: An omitted false branch does not hide a proven child

- **WHEN** a canonical Lit `when` with a boolean or optional object condition and a single, unambiguous inline callback returning a template or primitive appears in a child
- **THEN** the inline and extracted forms have complete coverage, including aliases, re-exports and nested templates
- **AND** supplying a second renderable callback preserves complete coverage in eager and lazy analysis

#### Scenario: Other functions and uncertain outcomes

- **WHEN** a custom generic conditional has a verified renderable result or a local function has the same spelling as a Lit export
- **THEN** core classifies that function's own result, leaving `unknown` incomplete even if the function borrows the Lit signature or has a declared default of `undefined`
- **AND** an uncertain callback on a reachable branch, unresolved evidence or a possible non-renderable result leaves the child incomplete at its original UTF-16 range

#### Scenario: Editing a branch changes only its own evidence

- **WHEN** an uncertain fallback is inserted into a verified child and later removed
- **THEN** the current check acquires then clears the coverage issue while preserving independent diagnostics, their original ranges and enabled rule ownership
- **AND** non-child bindings and supplied fallback calls continue to use their ordinary checker results
