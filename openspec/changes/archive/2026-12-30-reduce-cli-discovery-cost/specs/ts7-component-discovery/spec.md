# Spec Delta

## ADDED Requirements

### Requirement: Bounded cold project validation

An owned lazy session SHALL share the complete source membership scan for concurrent or successive validations of one immutable initial program. It MUST still verify each requested path against the canonical project and enforce the existing source, dependency, default library and external library checks. It MUST NOT reuse tentative evidence across projects or program replacements.

#### Scenario: Several paths share a project

- **WHEN** valid, missing, imported, external and ineligible paths are requested before the first scope
- **THEN** one successful full membership scan serves that initial program and the individual results agree with independent validation
- **AND** synchronous membership inquiries retain the established contract and file validation alone does not construct the registration index

#### Scenario: Interrupted validation

- **WHEN** a reader cancels, a shared scan rejects or an edit replaces the program during validation
- **THEN** cancellation affects only that reader, failed work can be retried, and a retired scan cannot publish membership into the current session
- **AND** initial program resources stay live for active readers and a successful scope transfer keeps its existing lifetime

#### Scenario: A dependency is already present in the owned program

- **WHEN** discovery encounters a new group of reachable modules during cold initialization
- **THEN** it may defer intermediate root promotion only for sources already supplied by the current program with sufficient identity and resolution evidence
- **AND** missing inputs trigger ordinary expansion, the final ordered roots and registration closure match full discovery, and all published types and checking use the final project and snapshot
- **AND** unselected registrations, failed resolutions, package metadata, project references and supplied-program semantics remain intact
