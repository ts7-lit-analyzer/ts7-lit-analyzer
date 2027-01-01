# Spec Delta

## ADDED Requirements

### Requirement: Preserve independent evidence across reachability changes

Within a live project, discovery SHALL retain unaffected component records and reuse verified registration, implementation, documentation and enrichment evidence when import reachability changes. It MUST account for both prior and current contributors, including indirect consumers and previously missing inputs. It SHALL reconcile uncertain effects before publication.

#### Scenario: An independent package adds a global tag

- **WHEN** a warmed project adds a side-effect import of a second installed library and both libraries declare distinct global tag-map entries with no affected readers in the first library
- **THEN** the new tag becomes available with the same registration order, aliases, provenance, coverage and member types as fresh discovery
- **AND** unchanged records from the first library retain identity through the first enrichment of the new component
- **AND** the transition and that enrichment perform zero registration scans, implementation parses, class recollections or base documentation resolutions for unaffected inputs

#### Scenario: Two paths reach a registration

- **WHEN** a consumer adds another public entry of an existing package, removes one route, removes the final route and then undoes and redoes those edits
- **THEN** each successor reflects all remaining reachable sites, effective routes and consumer exports in their current order
- **AND** a tag offered solely by an external catalog does not acquire an in-program registration
- **AND** only changed or uncertain contributions and their dependents require renewed discovery

#### Scenario: An apparent addition affects earlier evidence

- **WHEN** a new route repairs an unresolved import, conflicts with a registration, changes declaration merging order or affects a mapped type through a reference directive
- **THEN** discovery revisits affected declarations and previous negative observations, including consumers without direct imports
- **AND** ambiguous or unbounded effects receive conservative reconciliation and the same issues and ordering as fresh discovery
- **AND** unchanged implementations remain reusable when their evidence is independently verified

#### Scenario: An existing installation changes during an import

- **WHEN** an earlier entry changes implementation, manifest, selected export condition or physical target during a consumer edit
- **THEN** equal names and versions alone cannot authorize reuse and the changed installation is revalidated within its permitted boundaries
- **AND** earlier views retain their original contents and only eligible references resolve on the successor checker

#### Scenario: A successor is cancelled before publication

- **WHEN** a refresh is cancelled or superseded after collecting new package evidence
- **THEN** no partial result or watch set replaces the committed one and the next refresh accounts for all outstanding changes

### Requirement: Retain verified work across owned discovery updates

Owned lazy and eager discovery SHALL preserve unaffected contributions across updates with verified stable inputs. Explicit refreshes MUST still detect replacement, disappearance and restoration of installed declarations and runtime evidence. Validation SHALL respect observation gaps, access policy and project ownership.

#### Scenario: An empty update checks unchanged declarations

- **WHEN** a populated session receives an empty update and confirms unchanged sources, resolution, declarations and artifact revisions
- **THEN** existing registrations and enriched records survive without repeating registration or framework scans or reparsing installed implementations
- **AND** replacing, removing or restoring a previously reached declaration before another empty update produces the same result as a fresh session

#### Scenario: A local overlay is restored

- **WHEN** a verified independent expression changes and its overlay is removed with unchanged underlying disk content
- **THEN** discovery preserves unrelated records and avoids querying source and metadata for every unrelated module solely to establish reuse
- **AND** a divergent disk version or lost observation requires validation before any dependent fact can be reused

#### Scenario: Scope expands into an independent module

- **WHEN** a lazy session admits an additional module with no effects on existing components
- **THEN** discovery collects the new contributions and keeps the existing index evidence and enriched records without rescanning unrelated framework inputs
- **AND** an eager update with the same independent change agrees on shared results while retaining unaffected contributions
