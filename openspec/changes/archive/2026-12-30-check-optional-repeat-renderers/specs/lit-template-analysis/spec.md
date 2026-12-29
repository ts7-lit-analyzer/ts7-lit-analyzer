# Spec Delta

## ADDED Requirements

### Requirement: Reachable optional repeat renderers

For a supported Lit `repeat` call in child position, core SHALL use the checker in the captured project and snapshot to determine which callbacks can supply rendered results. It MUST NOT report TypeScript call errors or infer a fallback solely from a callback name or syntax resembling Lit.

#### Scenario: An optional third callback with preserved nullability

- **WHEN** a verified repeat call receives an assignable third argument that may be a supported callback or `undefined`
- **THEN** the second callback contributes its result for the absent branch and the third callback contributes its result for the present branch
- **AND** two verified renderable results need no coverage issue, while an uncertain result in either branch leaves one incomplete check per distinct issue code on the full child expression

#### Scenario: A union contains multiple possible third callbacks

- **WHEN** strict null checks preserve nullability and the third argument of a verified repeat call is assignable to the selected overload and contains several possible function types
- **THEN** each supported function contributes its own result, preserving distinct issue codes from uncertain alternatives
- **AND** a union of callbacks returning text and numbers is renderable, and the second callback contributes only if the third argument also includes `undefined`
- **AND** a single ambiguous or generic callback retains incomplete coverage

#### Scenario: The key is or is not rendered

- **WHEN** a supported renderer is omitted or definitely undefined in the third position
- **THEN** only the second callback supplies child content
- **AND** a definite third renderer excludes the key, including after an edit from optional to definite and back
- **AND** an ambiguous callback with erased nullability retains incomplete coverage without inventing a reachable placement violation
