# Spec Delta

## ADDED Requirements

### Requirement: Local constant Lit property options

For a verified Lit property decorator, discovery SHALL read a directly referenced earlier same-file `const` object with proven identity and safe uses as it reads inline options. It SHALL preserve option locations, declaration authority and write order. If identity or stability is uncertain, it MUST keep the affected mapping incomplete without evaluating code or inferring the alias from a type.

#### Scenario: Equivalent source and inline options

- **WHEN** a component passes `const options = {attribute: 'aka'}` to `@property` on a string field named `label`
- **THEN** eager and enriched views resolve `aka` to `label`, identify the decorator and the literal in the initializer separately, and agree with the inline form
- **AND** strict consumers accept `aka`, warn about `typo` and reject a number written to `.label` without incomplete coverage for either attribute

#### Scenario: Overrides and shared options

- **WHEN** a subclass replaces one inherited alias with a local constant alias and disables another with `{attribute: false} as const`
- **THEN** only the replacement alias is effective for those fields, both properties remain available and the base record is unchanged
- **AND** using the same stable object in verified decorators on separate components preserves each component's own member and evidence

#### Scenario: Verified compiled property

- **WHEN** a supported decorator helper applies the imported Lit property decorator with a stable local object specifying `type: Boolean` and `attribute: 'action-disabled'` to a declared base field
- **THEN** the installed subclass exposes the inherited alias and conversion alongside its inline alias, and a real editor completion includes both
- **AND** public types and member identity still come from the corresponding declaration and an unverified helper cannot supply the mapping
- **AND** a local lookalike named `__decorate` neither proves a compiled argument nor counts as a safe second use of an otherwise verified object's binding

#### Scenario: Unsafe or unresolved references

- **WHEN** the binding is unresolved, ambiguous, mutable, imported, initialized by a call, used before initialization, mutated through another use or passed to unknown code
- **THEN** the mapping remains incomplete at the decorator argument, any superseded alias stays hidden, and the property type and unrelated verified mappings survive
- **AND** a shadowing declaration cannot borrow an outer constant's evidence and unknown writes within a proven object follow the same uncertainty rules as inline options

#### Scenario: Changes to a shared initializer

- **WHEN** an overlay changes only the constant's alias, makes it unsafe, or restores the original file
- **THEN** eager and lazy results for affected components agree with fresh discovery in each snapshot and a retained view keeps its original evidence

#### Scenario: An edit outside the initializer changes stability

- **WHEN** a refresh adds or removes a write to `options.attribute` inside a previously empty function called before the class, or replaces an unrelated simple template substitution with `options` passed to an unknown tag and then restores it
- **THEN** supplied programs with and without continuous edit observation invalidate positive and negative stability evidence as needed and agree with fresh discovery in both directions
- **AND** earlier views retain their own facts, unrelated records stay reusable, and ordinary static template edits preserve established incremental behavior
