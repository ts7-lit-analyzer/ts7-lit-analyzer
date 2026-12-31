# Spec Delta

## ADDED Requirements

### Requirement: Diagnose first use of a dependency tag

For HTML custom elements, the rules SHALL use the current consumer's dependency evidence alongside existing project evidence. Only a supported runtime registration SHALL let external evidence suppress `no-unknown-tag-name`. The enabled `no-missing-import` rule SHALL require a unique supported registration and confirmed absence of a static runtime path from the template file. Existing severity, suppression, SVG handling and source ranges MUST remain intact.

#### Scenario: An unimported button and a typo

- **WHEN** both rules are enabled, `ui-button` has a unique unconditional registration outside the program, no static path reaches it in a complete graph and `ui-buton` is absent from all applicable sources
- **THEN** the opening name of `ui-button` receives only the missing-import warning and that of `ui-buton` only the unknown-tag warning
- **AND** neither missing semantic information nor an unknown tag produces speculative unknown-member findings

#### Scenario: A known name has insufficient registration evidence

- **WHEN** an external name is supported only by a tag map, inferred route, CEM name or CEM definition without corroborating runtime registration evidence
- **THEN** the enabled unknown-tag rule still reports an otherwise unknown name, even if offered in completion, and the missing-import rule stays silent
- **AND** ordinary in-program and custom HTML data lookups remain authoritative and required unavailable semantic checks stay incomplete
- **AND** adding a unique unconditional registration with a proven missing path replaces the unknown-tag finding with the enabled missing-import finding

#### Scenario: A sibling entry might register the selected tag

- **WHEN** the template imports an icon whose runtime module imports or re-exports the button registration, even through a cycle
- **THEN** the button has no missing-import finding
- **AND** replacing that edge with an erased type-only reference restores the warning if all other relevant branches are closed
- **AND** if only the icon declaration is readable and the runtime edge is uncertain, the path is incomplete and no warning is issued

#### Scenario: Ambiguous or unresolved provider

- **WHEN** conflicting registrations or an unresolved or dynamic branch prevent a decision for a known tag
- **THEN** no definitive missing-import warning is issued and uncertainty remains distinguishable from a verified path
- **AND** an independently established path for another tag stays valid

#### Scenario: No public route for a verified registration

- **WHEN** the registration and absent static path remain independently established but the public registration export disappears
- **THEN** the enabled warning remains eligible even though no import route is available
