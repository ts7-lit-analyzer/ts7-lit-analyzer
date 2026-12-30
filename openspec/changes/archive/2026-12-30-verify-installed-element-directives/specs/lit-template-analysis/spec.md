# Spec Delta

## ADDED Requirements

### Requirement: Independent proof of an installed element directive

Core SHALL use the actual import, checked call, installed factory, local class and canonical Lit identities in one project and snapshot to establish a no-change outcome for an explicitly element-only directive. It MUST NOT construct a replacement checker type, depend on a project-specific name, execute code or accept an unresolved wrapper on its own.

#### Scenario: Missing result wrapper with independent evidence

- **WHEN** a named import or its alias calls an installed `directive(C)` factory directly, the selected declaration refers to that same local class, and only its inline import of Lit's `DirectiveResult<typeof C>` is unresolved
- **AND** the factory and direct base resolve through genuine Lit, the constructor rejects other part kinds, and the overridden update has a verified `typeof noChange` result corroborated by the installed implementation
- **THEN** a single element expression has a known no-change outcome with or without the wrapper dependency
- **AND** TypeScript's own declaration diagnostics and the consumer's original program stay unchanged

#### Scenario: A conditional selects a sentinel

- **WHEN** either arm of an element conditional is such a verified direct call and the other is a verified `nothing` or `noChange` from the same Lit installation
- **THEN** both branches are supported even if the missing wrapper erases the type of the whole conditional
- **AND** a local symbol, unknown branch, unrelated helper or different installation cannot take the sentinel's place

#### Scenario: Insufficient proof

- **WHEN** the binding has a different factory, a shadowed import, a conflicting or absent guard, visible additional writes, an unknown or erroneous effective update, an unsupported signature, an optional call, a spread, or no matching installed export
- **THEN** the new route supplies no outcome and existing incomplete coverage or other diagnostics remain on the original UTF-16 range
- **AND** repairing an unresolved wrapper alone never proves an unknown update or an opaque directive

## MODIFIED Requirements

### Requirement: Coverage for unnamed template positions

Core SHALL describe incomplete element and child expressions by their original position and enclosing element when available, without exposing generated identifiers or empty quoted targets. It SHALL preserve the original expression range and distinguish missing type evidence from opaque behavior in the results shared with hosts.

#### Scenario: An unnamed expression

- **WHEN** an element expression inside a start tag or a top-level child expression has an unknown or erroneous type and lacks independent evidence of its effective outcome
- **THEN** the issue is `binding-type-unavailable` at the original UTF-16 expression range with a description of the element position or template root
- **AND** independent diagnostics and existing named binding messages remain unchanged

#### Scenario: Directive evidence

- **WHEN** an element expression uses a recognized directive with opaque behavior, a proven no-change output, or an incompatible ordinary value
- **THEN** the opaque outcome produces `unsupported-lit-binding-value`, the no-change outcome succeeds and the incompatible value receives its type diagnostic
- **AND** aliases and conditional alternatives with the same evidence retain these outcomes

#### Scenario: Missing declaration evidence

- **WHEN** a missing transitive declaration yields an error type for a verified directive's render with inherited update, or for an overridden update despite a valid render
- **THEN** both eager and lazy analysis report exactly one `binding-type-unavailable` per affected expression and no unsupported issue for those expressions
- **AND** restoring the missing type as `typeof noChange` and refreshing the project clears both issues in the unchanged consumer, in agreement with fresh analysis
- **AND** an independent number in element position and an opaque directive retain one type diagnostic and one unsupported issue respectively throughout

### Requirement: Explicit template-analysis incompleteness

Unknown targets after component and DOM resolution, unavailable expression types, incomplete member semantics, and unsupported binding shapes MUST NOT be presented as successful assignability checks. They SHALL produce explicit analysis issues or absent semantic results without fabricating incompatible-type diagnostics.

#### Scenario: Unknown component

- **WHEN** a property binding names a tag absent from both the current registry and the project's native HTML targets
- **THEN** analysis reports that semantic checking is unavailable and emits no incompatible-type diagnostic

#### Scenario: Unavailable expression type

- **WHEN** the checker cannot supply a usable expression type from the current snapshot and the binding lacks independent proof of a no-change element outcome
- **THEN** analysis records an issue and does not substitute `any` or a display-text type

#### Scenario: Independent element outcome without an assignability query

- **WHEN** only the inline import of an installed factory's result wrapper is unresolved and the initial no-change outcome for this element part has independent proof
- **THEN** analysis records that outcome without a successful assignability check or a replacement type
- **AND** an unresolved effective update, original TypeScript diagnostics and an independent incompatible alternative remain visible

#### Scenario: Explicit any

- **WHEN** the checker resolves an explicitly declared `any` source or target type
- **THEN** its checker-provided assignability result is preserved rather than misclassified as an extraction failure

#### Scenario: Unavailable eager member type

- **WHEN** an eager registry record contains a member whose checker type is an error or otherwise unusable
- **THEN** only bindings to that member report unavailable semantics, while valid sibling members remain checkable and hover does not display the erroneous type as verified
