## ADDED Requirements

### Requirement: Static DOM registry calls with local tag constants

In supported project implementation files, discovery SHALL recognize both global `customElements.define` and DOM `window.customElements.define` with a supported class identifier and a literal tag or an identifier uniquely bound to a preceding same-file const directly initialized with a string literal. It MUST preserve class identity, global scope and call evidence in both discovery modes.

#### Scenario: Equivalent DOM calls

- **WHEN** a module registers one class through window with a literal and a second through the bare global with a local tag constant
- **THEN** eager and lazy discovery resolve both tags to their respective classes with original call ranges
- **AND** the same holds for the combination of window and a local tag constant

#### Scenario: Unsupported or shadowed registrations

- **WHEN** the registry or window is shadowed, another object provides define, or the tag identifier resolves to a mutable variable, import, alias or runtime-computed value
- **THEN** this call provides no global registration evidence
- **AND** an independently supported scoped registry retains its own scope

#### Scenario: Changed registration inputs

- **WHEN** the initializer changes to a different tag, then becomes dynamic
- **THEN** incremental discovery removes obsolete registrations and agrees with fresh discovery at each step
