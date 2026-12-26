# Spec Delta

## MODIFIED Requirements

### Requirement: Relevant interactive work

The editor SHALL avoid starting or advancing project work for a position known to be outside supported templates, except for an explicit custom-element rename at a potential registration literal or tag-map key. It MUST preserve automatic names, immediate eligible requests and current version checks, including during pending analysis.

#### Scenario: A method follows a template

- **WHEN** the caret is in ordinary method code after a previously accepted template and the editor requests hover, definition or completion at a known non-template position
- **THEN** that request neither promotes pending analysis nor acquires a snapshot or runs template rules
- **AND** a valid request in current markup, including a new or nested template, still works

#### Scenario: An observed change has a shared semantic impact

- **WHEN** a caller is waiting for binding names in current markup, the canonical successor has validated the changed inputs and every contributor is current
- **THEN** available binding names from that generation can be delivered before unrelated enrichment or rules even when several consumers need checking
- **AND** a missing receiver, a need to enrich that receiver, deferred edits, stale input and uncertain observation can never use this permission
- **AND** diagnostics, value completion, hover and navigation retain their publication requirements

#### Scenario: Explicit request on a declaration

- **WHEN** a caller requests Rename Symbol on a possible direct custom-element registration or global tag-map key outside a template
- **THEN** the host can ask core to verify that exact site on the owning project without admitting unrelated ordinary code, opening editors or starting analysis in other projects
- **AND** this permission does not apply to automatic features or bypass deferred work, project ownership, cancellation or synchronization

#### Scenario: A multi-file plan loses an input

- **WHEN** a contributing tab is replaced, becomes dirty or closes, a local disk source changes before watcher delivery, or the host loses its current project while a rename is pending
- **THEN** the host withholds the entire stale edit through the final delivery step
- **AND** an independent project keeps its current results, pending deadlines and eligibility

#### Scenario: The project gains an unobserved consumer

- **WHEN** a new source matching a configuration include contains a use of the old tag or a conflict with the new tag before the watcher delivers it
- **THEN** the original project cannot supply the rename, even when every previously present file is unchanged
- **AND** a later request uses current TypeScript membership after reconciliation and includes the new occurrences or rejects the conflict
