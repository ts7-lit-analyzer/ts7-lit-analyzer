# Spec Delta

## MODIFIED Requirements

### Requirement: Direct expression analysis on the shared snapshot

Core SHALL use TypeScript 7 directly for expression lookup, inspection and binding checks on the final snapshot shared with embedded discovery. Both operands MUST use one checker. Only a contextual recheck of a failed fresh property write MAY use a private layer of that same final project. Core MUST NOT start an independent program, use a discovery binding adapter or request a general type graph through the registry.

#### Scenario: Property binding after program expansion

- **WHEN** a caller creates template analysis from a registry session and a dependency supplying the target setter requires additional program roots
- **THEN** the expression and setter parameter resolve against the final program after expansion and the core performs the comparison on that checker
- **AND** the caller supplies no TypeScript context and template analysis starts no additional TS7 client

#### Scenario: An expression spans multiple tokens

- **WHEN** a property binding contains a call or conditional whose complete expression has a different type from its first token
- **THEN** the core checks the complete expression at the original source range in the captured program and reports the corresponding type and binding range

#### Scenario: Expression before lazy enrichment

- **WHEN** the core resolves an expression before the target component has been enriched
- **THEN** the expression lookup requires no unrelated member collection and the eventual check uses the same final program and checker as the enriched target

#### Scenario: Invalid target identity

- **WHEN** a target belongs to another project, has the wrong handle kind or has no valid resolution in the captured snapshot
- **THEN** no checker comparison uses that target and no verdict is inferred from documentation or matching display text

#### Scenario: One contextual batch spans multiple groups

- **WHEN** more consumers than the file concurrency limit contain eligible writes, some in the same file
- **THEN** the current request collects all eligible sites before checking them in at most one layer of the current project, without a second rule pass, waiting for later groups inside an earlier group or analyzing unrequested files
- **AND** single-file, combined and reversed input orders agree for independent expressions, including a request limited by CLI early stopping

#### Scenario: Exact original and projected locations

- **WHEN** a file includes repeated expressions, CRLF, non-BMP text or a target declared after earlier edits
- **THEN** each assignment maps uniquely to the complete original expression, class, write declaration and property name using current file identities and UTF-16 ranges
- **AND** ambiguous, overlapping or mismatched mappings never authorize a write or publish generated ranges

### Requirement: Core binding decisions from checker evidence

Core SHALL select the correct target and apply configured property, boolean and listener rules, distinguishing incompatible, unavailable and unsupported values. For writes the captured checker SHALL compare the expression type to the write type first. Eligible fresh writes MAY recover only through a verified contextual assignment. Listeners and `handleEvent` members SHALL also pass if their type matches the captured snapshot's global `Function` by identity.

#### Scenario: Property assignment uses the setter and hover uses the getter

- **WHEN** a setter accepts a string that its numeric getter cannot return
- **THEN** the property binding accepts that string using the setter type, hover shows the numeric read type and a missing write target remains unavailable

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
