# Spec Delta

## ADDED Requirements

### Requirement: Verified Lit guard results

Core SHALL use the current project checker to follow a direct, non-spread Lit `guard` call through named aliases, namespaces and re-exports when the selected call, directive wrapper and backing class establish its result. Unchanged dependencies produce no write. Only the callback result can supply a value. Dependencies MUST NOT be interpreted as rendered content.

#### Scenario: An installed guard renders a child

- **WHEN** an imported guard returns a string, a template or an array of templates and the public signature and directive behavior agree
- **THEN** a child binding is complete in eager and lazy analysis, including after a re-export
- **AND** an edit changing the return to an unknown value makes the unchanged use incomplete, with fresh analysis agreeing after the change and its reversal

#### Scenario: An earlier non-generic guard declaration

- **WHEN** a canonical non-generic guard has its established unknown callback, render and update signatures and a direct synchronous inline arrow callback
- **THEN** a verified callback result is checked in its original part, including a block returning a template and a nested Lit map
- **AND** an unknown actual return, an opaque callback or a changed, partial or hybrid declaration cannot obtain this proof

#### Scenario: A returned ordinary call

- **WHEN** a callback returns an ordinary standard library call without any candidate directive declaration
- **THEN** checking its result does not fetch the declaration source for directive identification

#### Scenario: The caller or declaration loses evidence

- **WHEN** a result is unknown, erroneous, erased to any or void, opaque, or the selected callback or directive contract cannot be established
- **THEN** an affected check stays incomplete and no ordinary write or call-argument error is invented
- **AND** a local same-name function, conflicting installation or borrowed namespace supplies no built-in evidence
- **AND** explicit generic arguments and widening cannot silently turn uncertain evidence into an accepted result

#### Scenario: An installed declaration changes but the concrete value coincides

- **WHEN** a generic callback, backing class argument, render result or update result loses the original type parameter, even if it is replaced by the current call's concrete number type
- **THEN** the unchanged numeric property write becomes incomplete and no longer supplies a binding error until the declaration is repaired
- **AND** the additional update outcome must be the canonical Lit `noChange` export, even when a nested namespace declares an identically named symbol in the same file

#### Scenario: A symbol loses its origin

- **WHEN** an unannotated synchronous arrow directly returns a genuine parenthesized or aliased sentinel widened by inference
- **THEN** the original checked unique symbol establishes the sentinel
- **AND** an ordinary foreign symbol is never a sentinel and an erased or explicitly broad symbol alone cannot prove one
