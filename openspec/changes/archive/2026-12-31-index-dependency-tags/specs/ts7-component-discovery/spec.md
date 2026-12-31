# Spec Delta

## ADDED Requirements

### Requirement: Discover public dependency tags outside the program

Discovery SHALL expose reliable custom element names from the consumer's direct installed dependencies, including development, optional and peer dependencies. It MUST preserve package identity, selected conditions, origin, observed revisions and coverage without changing program membership or executing dependency code.

#### Scenario: An unused entry in a linked package

- **WHEN** only the icon entry is imported and a linked direct dependency also exposes a button
- **THEN** discovery finds both tags without adding the button to the consumer program
- **AND** unrelated siblings and transitively installed packages contribute no additional external suggestions

#### Scenario: Missing or malformed manifest

- **WHEN** a package has no usable CEM but its public entries expose a global tag map or supported JS or TS registrations
- **THEN** independent evidence remains available with its source and uncertainty
- **AND** file access stays within authorized package inputs and existing resource limits

#### Scenario: Registration and class live in different modules

- **WHEN** a CEM module exports a `custom-element-definition` referencing a class in another module
- **THEN** the definition belongs to the exporting module and the class retains its own identity
- **AND** a runtime barrel reaching the definition can supply a public route while a class-only re-export cannot

#### Scenario: A supported registration has a lookalike

- **WHEN** discovery encounters a supported DOM call, Lit decorator or compiled helper alongside a shadowed or unsupported equivalent
- **THEN** it retains only recognized registration evidence and distinguishes unconditional module-level sites from conditional or deferred ones
- **AND** recognizing the Lit API does not require proving the behavior of the Lit decorator factory body

### Requirement: Consumer-specific public route evidence

Discovery SHALL distinguish a resolved public runtime path from a private file, an erased edge and an incomplete or ambiguous selection. It MUST resolve in the consumer's context and retain the identity of the selected runtime file separately from its declaration.

#### Scenario: Conditions and package copies differ

- **WHEN** consumers resolve the same public name to different installations or different active export branches
- **THEN** each result describes only its own installation and applicable branch even when package versions and declaration names match

#### Scenario: Enumeration cannot establish uniqueness

- **WHEN** a pattern may target the selected component, an input needed to select the route is inaccessible or the budget is exhausted
- **THEN** the affected result reports incomplete selection and cannot claim a unique route
- **AND** no path is invented from the package layout

### Requirement: Independent dependency index limits

The dependency tag index SHALL measure unique attempted paths separately per installed package, including absent files. It SHALL retain existing byte budgets and scope the new path limits to dependency tag discovery.

#### Scenario: Crossing a size threshold

- **WHEN** a dependency reaches 1024 distinct paths
- **THEN** indexing continues with a size notice and repeated reads consume no new slots
- **AND** an attempt beyond 4096 paths marks the package incomplete, preserves verified names and withholds uniqueness claims without consuming another package's allowance

#### Scenario: An unrelated pattern and a concrete export

- **WHEN** a package has an explicit component entry and an export pattern whose target cannot match the component path
- **THEN** discovery can report that concrete registration or CEM route without expanding the pattern
- **AND** map-only inference still requires complete enumeration

#### Scenario: Re-export identity survives artifact disposal

- **WHEN** an entry imports a class and exports an alias, forwards a named value or unambiguously re-exports the class through a star
- **THEN** discovery preserves the original runtime identity using existing artifact reads without retaining syntax trees
- **AND** erased bindings, conflicting stars and unsafe aliases cannot establish that identity
