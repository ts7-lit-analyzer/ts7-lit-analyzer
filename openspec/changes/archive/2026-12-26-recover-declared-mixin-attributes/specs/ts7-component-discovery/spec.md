# Spec Delta

## ADDED Requirements

### Requirement: Inherited attributes through a local constructor mixin

For a declaration-backed class whose constructor intersection preserves one public base, discovery SHALL retain that base's verified attribute aliases and conversions when the matching installed local helper demonstrably returns a subclass of the same base. It MUST preserve canonical declaration ownership and checker types, honor effective overrides and withhold unverified metadata without executing package code.

#### Scenario: An installed helper adds an unrelated field

- **WHEN** a linked or copied package has a constructor intersection of a constructor adding `active` and `typeof BaseField`, and the implementation returns its local class extending the single base parameter
- **THEN** the mixed and direct subclasses expose the verified inherited `name` and Boolean `is-ready` mapping for `ready` with the same declaring owner in eager and lazy discovery
- **AND** both invalid string writes to `.ready` still fail on their original property names and the additional field alone supplies no attribute

#### Scenario: Two classes use the same local helper

- **WHEN** the same helper wraps two different bases in one module
- **THEN** each class preserves only its own base's verified aliases, conversions and declaring owner regardless of discovery order

#### Scenario: Missing evidence and conflicting bases

- **WHEN** only the undecorated declarations exist, multiple constructors compete for the base, the helper is shadowed or replaced, it returns an unrelated class, or the artifacts disagree on the base
- **THEN** unsupported mappings remain incomplete and independent declaration types and verified mappings survive
- **AND** an ambiguous contribution or conflicting field cannot establish the base mapping by name alone

#### Scenario: A derived configuration replaces the inherited mapping

- **WHEN** a verified subclass overrides the alias or disables the inherited attribute
- **THEN** only the effective mapping remains and neither the old alias nor a guessed default is restored

#### Scenario: The installed base is rebuilt

- **WHEN** only the emitted JavaScript changes the verified alias and is then restored
- **THEN** refreshed eager and lazy results agree with fresh discovery at each step, the previous view retains its original evidence and the active consumer sees only the current alias

#### Scenario: A consumer augmentation changes the proof

- **WHEN** a module augmentation introduces a conflicting base member for an added field and then removes it without changing installed artifacts
- **THEN** both successful and failed local proofs are reconsidered and agree with fresh discovery in both modes while the direct subclass remains independently usable
- **AND** an unrelated template-only change leaves the verified artifact reads and parses reusable
