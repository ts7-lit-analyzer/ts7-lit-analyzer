# Spec Delta

## ADDED Requirements

### Requirement: A declaration star with one named runtime export

Discovery SHALL associate one installed class with a barrel consisting solely of one relative declaration value star and a matching JavaScript barrel containing only one named value re-export or its exact import and export pair. The association MUST be limited to the proven name and require the consumer's declaration edge, package identity and installed files. It MUST NOT infer an attribute from the export alone.

#### Scenario: An installed entry forwards the declared component

- **WHEN** both barrels use the same explicit `./` or `../` specifier without import attributes and the leaf declares and implements a single named exported class with a verifiable Lit mapping
- **AND** the same non-default identifier is used without renaming in the JavaScript barrel, both class declarations and any restricted lookup
- **AND** each requested path below the resolved package root agrees with the corresponding declaration edge and physical file identity without further redirection
- **THEN** eager and lazy discovery retain the verified reactive attribute alias and converter, preserving the original member declaration and checker references
- **AND** for a writable field with proven Number conversion a valid value passes and an incompatible value reports at the original name
- **AND** disabled attributes stay disabled while a readonly field or unknown inbound converter retains incomplete coverage

#### Scenario: A flattened base import retains its loaded barrel

- **WHEN** a subclass declaration names such a base through a barrel, the installed subclass explicitly imports the barrel for side effects and imports the same named class directly from its leaf
- **THEN** the base's verified metadata can be used after the ordinary inheritance and override checks
- **AND** the proof cannot introduce metadata from a skipped barrel, another public name or a different installed owner

#### Scenario: Forwarding cannot be proven

- **WHEN** the declaration star is type-only or ambiguous, either barrel has extra statements or import attributes, the JavaScript forwards another binding or uses a renamed import, a second exported class is present in the leaf, a value is shadowed, a route is missing, denied, redirected or outside the package, or the budget is exhausted
- **THEN** that route supplies no supplemental evidence, preserves unrelated verified facts and leaves any unresolved binding incomplete
- **AND** the existing proofs for matching named exports, matching stars and intentionally skipped named barrels keep their own requirements

#### Scenario: Another import reaches a candidate leaf

- **WHEN** a rejected route references a module with a registration or a valid exported class
- **THEN** the rejected route alone cannot register the class or supplement its metadata
- **AND** an independently verified import can still establish its own evidence in either import order

#### Scenario: Only installed artifacts change

- **WHEN** a loaded barrel or leaf changes, disappears, is replaced by a file or directory link or is restored while a template stays unchanged
- **THEN** incremental results match fresh analysis, without stale aliases, diagnostics or registration evidence
- **AND** repeated unchanged reads do not reload or reparse the installed JavaScript

### Requirement: Refreshing installed declaration inputs

An owned discovery session SHALL check previously reached installed declaration inputs on both an explicit empty update and an overlay update. It MUST NOT authorize resolution or type reuse from an uncertain, denied or unobservable revision. Unavailable inputs SHALL remain observable for restoration. Cancelling or failing a rebuild MUST preserve the prior published observations and results.

#### Scenario: An installed declaration is replaced without an overlay

- **WHEN** an owned session receives an explicit empty update after a previously reached installed barrel or class declaration changes, disappears or returns on disk
- **THEN** the current registration, property types and inherited metadata agree with a newly opened session with the same overlays, for matching named exports and for supported declaration stars
- **AND** when all input revisions are proven unchanged the update retains existing resolution reuse and reads no extra implementation text
- **AND** this refresh uses only bounded, permitted package inputs and cannot replace or mutate a supplied program

#### Scenario: An overlay arrives while a declaration is being updated

- **WHEN** a caller supplies a new template overlay after a reached declaration changed on disk
- **THEN** the update checks the overlay with the current declaration and matches fresh analysis with the same inputs
- **AND** if observed declaration revisions change while preparing a candidate it cannot publish stale results or replace the last valid observations
