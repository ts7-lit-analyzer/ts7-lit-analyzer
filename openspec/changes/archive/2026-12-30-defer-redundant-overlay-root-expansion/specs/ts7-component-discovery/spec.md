# Spec Delta

## ADDED Requirements

### Requirement: Reconcile owned roots without rebuilding for every retry

During an owned traversal that reuses a previous graph, discovery SHALL defer unnecessary intermediate program expansion when every proposed program root is already an exact member of the current native program and fresh sources can be read under the existing resolution contract. Membership MUST NOT replace module resolution or determine reachability. Discovery SHALL retain the final ordered program roots and all required retries.

#### Scenario: The initial index starts from a scoped graph

- **WHEN** a lazy session first extends the active graph into a project-wide index and the other roots reach dependencies already supplied by the initial program
- **THEN** the same membership check can defer redundant program expansion during this second pass
- **AND** out-of-scope registrations and their provenance remain available without enlarging the active scope

#### Scenario: An unresolved dependency belongs to another configured root

- **WHEN** a resident edit leaves a chain of imports under another configured root and the current native program already contains the sources with unresolved dependencies
- **THEN** discovery retries the unresolved edges without building a new intermediate program for each level of that chain
- **AND** the complete project index, scoped graph, unresolved evidence, registrations and root membership agree with fresh discovery
- **AND** the final root order follows the same retention and insertion policy as ordinary incremental expansion

#### Scenario: A retry needs an unavailable source

- **WHEN** a source requiring fresh analysis is absent from the current program, including a project where automatic dependency inclusion is disabled
- **THEN** discovery expands the program before reading it and discards any earlier membership evidence on replacement
- **AND** files reachable solely through an old edge do not stay in the published graph

#### Scenario: Promotion may change automatic dependency inclusion

- **WHEN** root promotion can change the JavaScript dependency depth budget or automatic inclusion is disabled
- **THEN** discovery uses ordinary expansion before fresh reads
- **AND** an ambient module introduced through a newly admitted JavaScript dependency remains visible to the checker

#### Scenario: A replayed sibling contributes an ambient declaration

- **WHEN** a fresh importer requires a checker fallback and a previously resolved edge identifies a missing program input that can provide ambient declarations
- **THEN** discovery expands the current program before checking the importer, even when only the sibling is missing
- **AND** the dependency's ambient or unresolved status agrees with the ordinary expansion path

#### Scenario: Resolution changes during an overlay sequence

- **WHEN** an overlay supplies a missing target, removes it or changes the reachability of the chain
- **THEN** each published result reflects the current declarations, registrations, unresolved edges and source ranges as in fresh analysis
- **AND** only the final project and snapshot can provide new semantic evidence, with prior views and active readers isolated
