## ADDED Requirements

### Requirement: Diagnostics for rejected explicit unknown writes

The property rule SHALL report a checker-rejected direct explicit unknown write as one `no-incompatible-type-binding` diagnostic under the ordinary rule policy. The proven write MUST NOT add incomplete evidence. Independently established placement violations MUST retain their own rule and location.

#### Scenario: Property gate and child control

- **WHEN** a template writes a directly declared unknown to a writable number property
- **THEN** the default and strict CLI report one error on the property name with the source and target types and exit 1 with or without fail-on-incomplete
- **AND** for a template containing only the same unknown as child content the CLI reports incomplete coverage with no error and exits 0 unless fail-on-incomplete is set

#### Scenario: Policy and directive independence

- **WHEN** the incompatibility rule is downgraded or disabled for the proven rejected write
- **THEN** the write produces only the configured warning or no diagnostic respectively without becoming incomplete
- **AND** a separately proven misplaced directive still reports its placement violation
