# Spec Delta

## MODIFIED Requirements

### Requirement: Local checker-backed binding diagnostics

Property and boolean checks SHALL use real types in one project and snapshot. Events SHALL check callability or a callable `handleEvent`. Core rules SHALL preserve `no-incompatible-type-binding` for property and boolean source mismatches and ordinary incompatible element values and `no-noncallable-event-binding` for non-callable listeners. Invalid toggle targets SHALL use `no-invalid-boolean-binding`. Display text, synthetic nodes and approximations MUST NOT replace checker types.

#### Scenario: Incompatible property expression

- **WHEN** `counter-element.count` has type `number` and a template binds `.count=${'bad'}`
- **THEN** the result contains `no-incompatible-type-binding` with source and target type text and the exact `count` source range excluding the dot

#### Scenario: Compatible property expression

- **WHEN** the same member is bound to an expression of type `number`
- **THEN** no incompatible-type diagnostic is emitted

#### Scenario: Asymmetric accessor write type

- **WHEN** a property has different getter and setter types
- **THEN** property assignability and hover over the property binding use the verified setter parameter type from the current checker snapshot

#### Scenario: Generic or readonly write target is unavailable

- **WHEN** a setter requires instance-generic substitution that the public TS7 API cannot provide, or a property is getter-only or `readonly`
- **THEN** analysis reports an unavailable write target instead of approximate substitution or a successful assignment check

#### Scenario: Unsupported Lit runtime value

- **WHEN** a binding receives a canonical `DirectiveResult` with unknown behavior, including a union or type-parameter constraint containing one
- **THEN** the core checks each proven part outcome and reports unresolved outcomes as incomplete, without comparing directive wrappers or sentinels as ordinary values

#### Scenario: Erroneous event member type

- **WHEN** an event listener object has an erroneous `handleEvent` type
- **THEN** analysis reports incomplete semantics rather than treating the error type as explicit `any`

#### Scenario: Shared constraints are not cycles

- **WHEN** sibling union or intersection branches share a type-parameter constraint
- **THEN** each branch is classified independently without reporting a false cycle, while a genuine recursive constraint remains incomplete and directive outcomes are checked only where proven

#### Scenario: Unsaved member type change

- **WHEN** an overlay changes `count` from `number` to `string`
- **THEN** successor analysis accepts the string expression and previous-snapshot analysis retains its original result

#### Scenario: Boolean binding policy

- **WHEN** an expression-only `?active=${value}` binding is checked against a known component member
- **THEN** the local check preserves the legacy `boolean | null | undefined` source policy and boolean target requirement, while documentation identifies this as stricter than Lit's truthiness-based runtime

#### Scenario: Callable event listener

- **WHEN** an event expression is a function or an object with a callable `handleEvent`
- **THEN** no `no-noncallable-event-binding` diagnostic is emitted

#### Scenario: Non-callable event listener

- **WHEN** an expression-only event binding resolves to a number or another value without callability or a callable `handleEvent`
- **THEN** the result contains `no-noncallable-event-binding` at the exact event-name range excluding `@`

### Requirement: Host-neutral property feature DTOs

The analyzer SHALL provide serializable property completion, hover, and definition DTOs from registry metadata and current checker semantics, with UTF-16 source ranges and canonical member declaration evidence. Core MUST NOT import VS Code or LSP APIs, register providers, or publish results to a host.

#### Scenario: Property completion

- **WHEN** completion is requested after a dot within a known component's start tag, including an unfinished start tag
- **THEN** available component properties are returned with their names and documentation without duplicating an existing property binding on that same element

#### Scenario: Completion position and element isolation

- **WHEN** another element or template has the same tag and an existing property, or the requested position is inside an ordinary attribute value rather than a property-name suffix
- **THEN** the other element's binding does not hide candidates and no property completion is returned for the unrelated position

#### Scenario: Completion excluded by static uncertainty

- **WHEN** completion is requested in a document whose markup is uncertain because of a static substitution
- **THEN** that document is skipped without hiding completion in independently extracted nested or ordinary templates

#### Scenario: Feature on a diagnostic-ineligible property

- **WHEN** lazy hover or definition targets a collected property name on a mixed binding
- **THEN** the required component is enriched and the feature result uses current member semantics even though type diagnostics remain unsupported

#### Scenario: Property hover

- **WHEN** hover is requested on a collected property name
- **THEN** the result contains the current write type when available, otherwise the available read type, documentation when present, and the property-name source range
- **AND** the property-specific and markup APIs agree about the selected type and identify a confirmed read-only property independently of the displayed type

#### Scenario: Property definition

- **WHEN** definition is requested on a collected property name
- **THEN** the result links the original property-name range to the canonical member declaration evidence, including inherited declarations

#### Scenario: Unknown property feature target

- **WHEN** a feature is requested where no component member can be resolved, or its binding belongs to a markup region made unknown by static uncertainty
- **THEN** the corresponding result is absent rather than a fabricated target or type

#### Scenario: Host delivery remains separate

- **WHEN** core returns diagnostics or property feature DTOs
- **THEN** the caller receives host-neutral data without CLI formatting, VS Code provider registration, LSP messages, or native-preview transport claims

### Requirement: Core binding decisions from checker evidence

Core SHALL select the correct target and apply configured property, boolean and listener rules, distinguishing incompatible, unavailable and unsupported values. For writes the captured checker SHALL compare the expression type to the write type first. Eligible fresh writes MAY recover only through a verified contextual assignment. Listeners and `handleEvent` members SHALL also pass if their type matches the captured snapshot's global `Function` by identity.

#### Scenario: Property assignment uses the setter and hover uses the getter

- **WHEN** an ordinary attribute and a property binding refer to the same asymmetric accessor
- **THEN** the property assignment uses the verified setter type and hover over the ordinary attribute still presents the getter type
- **AND** attribute hover cannot supply write evidence for either form

#### Scenario: Property assignment and property hover use the setter

- **WHEN** a setter accepts a string that its numeric getter cannot return
- **THEN** the property binding accepts that string using the setter type and property hover presents the accepted input type including that string
- **AND** a missing write target stays unavailable for diagnostics even when hover can display a read type

#### Scenario: Boolean source and target are checked independently

- **WHEN** a boolean attribute maps to a property through an alias
- **THEN** a nullable boolean source is accepted for a boolean target, a string source fails the source check and a boolean source with a string target fails the target check with `no-invalid-boolean-binding`

#### Scenario: Boolean combinations and constraints

- **WHEN** the binding source or target uses a union, intersection or type parameter
- **THEN** all source union branches must qualify, one qualifying source intersection branch suffices and a boolean-compatible target branch suffices, with available constraints followed and an unconstrained source reported as incomplete

#### Scenario: Unconstrained boolean operands

- **WHEN** an unconstrained type parameter is the source of a boolean binding
- **THEN** the analysis reports incomplete evidence
- **AND** a valid boolean source paired with an unconstrained target fails the target check with `no-invalid-boolean-binding`

#### Scenario: Event object with a named method

- **WHEN** an event value has no call signatures but has a `handleEvent` member
- **THEN** a callable or explicit any member is accepted, a numeric member yields `no-noncallable-event-binding` and an erroneous or unknown member yields `binding-type-unavailable`

#### Scenario: Nullable, broad and erroneous inputs

- **WHEN** a boolean source with a boolean target or an event listener has type explicit any, never, null or undefined
- **THEN** it passes that local check, while unknown and erroneous expressions yield incomplete evidence even if the native error type also looks like any

#### Scenario: Event union

- **WHEN** a listener is a union of a function, a callable listener object and null
- **THEN** it is accepted and adding a number branch produces a non-callable listener diagnostic at the event name excluding the modifier

#### Scenario: Identity despite a missing signature

- **WHEN** a listener or its `handleEvent` member resolves to the global `Function` type directly or through an alias, even with no exposed call signature
- **THEN** the core accepts it without incomplete coverage
- **AND** an unrelated module-local `Function` with no call signature or callable method still fails as a listener
- **AND** a missing expression type, an unresolved type annotation or an unknown method type still produces `binding-type-unavailable` without a speculative error

#### Scenario: Contextual assignment evidence

- **WHEN** a supported literal fails the ordinary comparison and its receiver and member can be verified at the assignment site
- **THEN** TypeScript checks the entire expression in its original lexical and flow context with the effective write target, including an asymmetric setter
- **AND** acceptance requires positive native compatibility and no applicable compiler errors, without comparing printed types, manually walking target shapes or combining types from distinct snapshots

#### Scenario: Scope and target change

- **WHEN** a local string is narrowed to a valid literal inside one branch and the same expression is written outside it, or a target edit removes the previously accepted literal
- **THEN** eager and lazy diagnostics match fresh analysis of each version and no earlier result overrides the current scope or write type

#### Scenario: Assignment-local compiler evidence

- **WHEN** a valid projected write shares an otherwise verified file with an unrelated semantic error and a different literal with an unresolved identifier
- **THEN** the unrelated finding leaves the valid write eligible and the error in the other assignment prevents recovery for that site
- **AND** a compiler error on the generated receiver, target or right operand prevents acceptance of the affected assignment

### Requirement: Shared member write evidence

Binding rules and markup features SHALL resolve the same backing member and retain its available write type separately from read and display types. A missing or unavailable write target MUST NOT be replaced with a getter, type text or approximate generic substitution.

#### Scenario: An asymmetric accessor is reached through an alias

- **WHEN** an inherited attribute alias maps to a member whose getter and setter types differ
- **THEN** attribute and property checks use the available setter write type from the current checker snapshot
- **AND** ordinary attribute hover preserves the getter read type, property binding hover prefers the verified write type and definition still selects the same declaration

#### Scenario: Write evidence is unavailable

- **WHEN** the backing member is getter-only, readonly or has no usable setter type
- **THEN** the required write check is incomplete and no getter type is substituted
- **AND** an independently confirmed name, documentation or declaration remains eligible for the appropriate editor feature
- **AND** property hover can display a known read type and identifies a verified getter-only or readonly member as read-only
- **AND** an unresolved setter or generic receiver alone does not establish read-only access

#### Scenario: A generic member retains its existing boundary

- **WHEN** shared resolution reaches a generic member whose receiver instantiation is unavailable
- **THEN** the write result remains unavailable under the existing generic receiver contract
- **AND** sharing the target does not introduce new type argument inference or change independent read and navigation evidence

### Requirement: Typed template inspection

The core SHALL distinguish semantic type evidence, declared spelling and documentation. Hover SHALL preserve the binding modifier and name, applicable type and available documentation. Definition SHALL resolve the declaring symbol with its full range and identifier span. A feature MUST NOT confer write eligibility or alter diagnostics.

#### Scenario: Alias display is bounded

- **WHEN** a property is declared as a short string literal alias or an array of that alias
- **THEN** its signature preserves the declared alias including the array shape and an independent detail supplies the complete distinct literal set
- **AND** expansion stops for recursive, complex or over-budget aliases without displaying an incomplete set as exhaustive

#### Scenario: Target authority

- **WHEN** navigation or hover targets a tag, a property, a mapped attribute, an inherited method or an event
- **THEN** the result uses the current target's provenance and documentation and selects the available write type for property binding hover while keeping other uses of the getter type independent
- **AND** bounded alias display describes the selected type, and an unavailable type never gains evidence from documentation
- **AND** an explicit component event takes precedence over a similarly named platform event, documentation alone does not establish a checker type and a target without verifiable source evidence has no definition

### Requirement: Verified generic receivers for property writes

Core SHALL use the checker's instantiated field on an unambiguous global tag mapping to the same generic class, subject to registry write evidence. Without that mapping all property bindings to known members of the class SHALL be incomplete, even for independent members. Reads, member references and attribute conversion SHALL retain existing evidence. Ordinary classes and subclasses with fixed base arguments MUST NOT require a mapping for property checks.

#### Scenario: Scoped instance lookup

- **WHEN** source or declaration files provide a generic component and an unambiguous global mapping with explicit or defaulted arguments
- **THEN** eager and lazy analysis use the instantiated writable field in the same project and snapshot as the expression
- **AND** an edit to the component or mapping invalidates dependent writes even when the consumer text is unchanged, with the same results as a fresh analysis

#### Scenario: Unavailable substitution

- **WHEN** a generic component has a missing, module-local, ambiguous or wrong-owner mapping, or the selected field exposes a checker error within the supported forms
- **THEN** analysis reports incomplete coverage without comparing against an open parameter, inventing `any`, trusting a display string or inferring a type from the bound value
- **AND** an explicit checker `any` argument is distinct from an error type, a known property stays known and unrelated concrete mismatches remain reportable

#### Scenario: Checker reduction is authoritative

- **WHEN** TS7 has reduced the selected field to a usable type even though a type expression in the component has a separate TypeScript error
- **THEN** the binding receives the checker verdict for that field, including a mismatch if the source is incompatible
- **AND** analysis does not reconstruct the type's origin or discard the result because of an earlier reduction

#### Scenario: Write restrictions survive instantiation

- **WHEN** a mapped generic component exposes an inherited asymmetric accessor, a getter-only field, a readonly field or a setter whose required substitution cannot be resolved
- **THEN** the verified setter uses its parameter even when its getter is narrower, and unavailable writes remain incomplete without using a read type or falling back to a base
- **AND** property binding hover prefers the same verified write, including the instantiated field, and falls back to the available read type without marking an unresolved substitution as read-only
- **AND** independent reads and attribute conversion use their existing declaration evidence

#### Scenario: Setter parameter on the component

- **WHEN** on a verified receiver a public setter accepts `string | number` while the getter returns `number`
- **THEN** a string passes and a boolean fails against the setter parameter
- **AND** a setter exposing an unbound component parameter or `this` remains incomplete for either value

#### Scenario: Partially available receiver

- **WHEN** a tag maps to a class with a known first argument and an erroneous second argument
- **THEN** a write to a field with the first argument retains its direct checker verdict, while a field whose write type is the checker error is incomplete
