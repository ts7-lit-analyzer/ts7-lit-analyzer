# Spec Delta

## ADDED Requirements

### Requirement: No-change evidence in an element part

Core SHALL scope independent no-change evidence for an installed element-only directive to an element part. It MUST NOT treat inherited `AsyncDirective.setValue` as a write to a particular property or infer that a later write through a different kind of part is safe.

#### Scenario: A verified asynchronous element directive

- **WHEN** an element expression has an independently verified element-only no-change outcome and the class inherits Lit's asynchronous update mechanism
- **THEN** the element binding needs no ordinary value assignment and has no incomplete issue
- **AND** a property, attribute, boolean, event or child binding does not gain a compatible value from that proof

#### Scenario: Adjacent and independent evidence

- **WHEN** the same template also contains an incompatible ordinary element expression, a misplaced built-in or a genuinely opaque expression
- **THEN** each independent diagnostic or coverage issue preserves its existing reason, precedence and range, including with either rule disabled
- **AND** a failed attempt to verify a conditional cannot hide an independently checkable incompatible alternative

#### Scenario: A number remains independent of an installed call

- **WHEN** the current checker establishes an unconstrained boolean condition and one branch of the element expression is an installed factory call with a missing result wrapper while the other is a number
- **THEN** the number retains its type diagnostic in either order on the original conditional range, even if the implementation does not prove a no-change outcome
- **AND** insufficient factory evidence still produces its coverage issue and a condition narrowed to the factory alone does not create an incompatible alternative
