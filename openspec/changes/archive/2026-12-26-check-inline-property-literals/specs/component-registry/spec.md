# Spec Delta

## MODIFIED Requirements

### Requirement: Discovery-backed registry session

A registry session SHALL compose embedded discovery with a core-owned TS7 context without requiring a manifest. Core SHALL own API client creation, native snapshot lifetime, scope, overlays and disposal. Discovery, queries and template checks SHALL share one final program and checker per published snapshot. Only contextual property rechecks MAY use one unpublished layer of that program. The registry MUST NOT implement a parallel type model.

#### Scenario: Consumer project session

- **WHEN** a session is created for a TypeScript project that imports project and dependency components
- **THEN** collection produces a registry view containing both project and dependency components with their identities

#### Scenario: Overlay update through the session

- **WHEN** the session applies an unsaved source or dependency overlay
- **THEN** the registry receives the successor view and semantic operations use the successor snapshot

#### Scenario: Disposal

- **WHEN** the session is disposed
- **THEN** its owned native resources are released and further session operations are rejected

#### Scenario: Consistent publication after expansion

- **WHEN** a scope change or overlay requires a program rebuild
- **THEN** a reader can capture either the previous context and view or the fully prepared successor pair, never a partial combination
- **AND** simultaneous discovery and core queries use the same client and the checker corresponding to their captured view

#### Scenario: Owner shuts down during native operations

- **WHEN** the client owner closes with an active update and readers of current or evicted snapshots
- **THEN** it refuses new operations immediately, drains pending work, releases discovery and native resources exactly once and closes the shared client last
- **AND** repeated disposal waits for the same cleanup

#### Scenario: Standalone invocation

- **WHEN** the CLI or another existing consumer creates a registry without an editor connection
- **THEN** it retains its independent spawned client, overlay operations and disposal semantics without requiring VS Code

#### Scenario: Private checks on the current base

- **WHEN** a standalone or server-backed owner provides a layer to recheck a property assignment
- **THEN** the layer derives from the admitted final project including current unsaved changes and uses the existing client
- **AND** neither the published program, generation, overlays, import coverage, native reference stores nor another project's view is changed by the layer

#### Scenario: Replacement during private work

- **WHEN** an edit, project replacement, cancellation or shutdown overtakes a private check
- **THEN** the superseded operation cannot publish results, reuse its native objects or defer cleanup beyond the last participating reader
- **AND** other readers and the successor keep the existing snapshot retention and disposal guarantees

### Requirement: Transactional refresh of a server-backed registry

The core SHALL support a synchronized successor within one server-backed registry lifetime while preserving independent project opens. It SHALL make the new program context, discovery result and registry view current together after validation. A successful replacement SHALL advance the registry generation. Preparation MUST NOT expose partial state or transfer native handles between programs.

#### Scenario: An existing registry adopts a new program

- **WHEN** a caller refreshes the same live server project with a synchronized program and an updated consumer set
- **THEN** the registry keeps its logical project identity and exposes a newer generation with the successor snapshot and the verified reused records
- **AND** a reader can capture either complete context and view pair, and all checks for a pair use its own final program except the single private layer for contextual property rechecks derived from that program

#### Scenario: Preparation fails or loses ownership

- **WHEN** a candidate fails validation, is cancelled or is superseded before commit
- **THEN** it cannot update the committed view, generation, scope, member eligibility or current query results
- **AND** its resources are released exactly once and a subsequent live refresh can proceed from the last committed state

#### Scenario: A reader outlives replacement

- **WHEN** an earlier template check is waiting for a native response during replacement
- **THEN** the captured program stays leased until the operation settles and the old check cannot publish a current result
- **AND** retiring the predecessor releases it exactly once without revoking the successor or undoing a committed refresh on late cancellation

#### Scenario: Concurrent refresh and enrichment

- **WHEN** another mutation advances a registry while refresh or enrichment is pending
- **THEN** the operations serialize or reject superseded work without overwriting newer evidence or relabelling an old template result

#### Scenario: Independent opens and connection shutdown

- **WHEN** two independent sessions share a connection, even for the same native project, and one refreshes or closes
- **THEN** each session accepts only its own eligible references and the surviving session remains usable
- **AND** connection shutdown refuses new work, drains or interrupts pending work according to the pipe state and releases owned resources without terminating the server

#### Scenario: An outstanding private check during a server refresh

- **WHEN** a refresh replaces the final program while its contextual assignment check is waiting for the server
- **THEN** the old reader can settle on its leased layer without publishing, that layer retires before its base is released and a new check derives only from the successor
- **AND** an independent open cannot consume a layer or mapped evidence owned by another session
