# Spec Delta

## ADDED Requirements

### Requirement: Median-only timing decisions

The shared paired runner SHALL classify timing independently for each operation using paired session medians alone. It SHALL retain the existing absolute and relative filters, dispersion checks, minimum pair count and direction agreement. Only a non-stable median decision or independent memory decision SHALL trigger automatic confirmation. Correctness checks and evidence validation remain mandatory.

#### Scenario: An isolated tail increase

- **WHEN** a pooled p95 rises above both filters and all median and memory decisions are stable
- **THEN** the scenario finishes after one series with stable timing even if all eligible session pairs show the tail increase
- **AND** the raw observations, p95 change and available support remain reviewable

#### Scenario: An independent repeat

- **WHEN** any median or memory decision requires confirmation
- **THEN** repeat the scenario once and evaluate the same operation independently in each series
- **AND** a directional timing verdict requires matching qualified median changes in both series, even if p95 disagrees
- **AND** noise, insufficient pair agreement, conflicting directions or a change in only one series leaves that operation inconclusive
- **AND** other operations with stable medians in both series remain stable regardless of their tails

#### Scenario: A rare stall and a broken reuse invariant

- **WHEN** an injected intermittent delay changes only p95 while a controlled fixture also observes unnecessary reindexing of unaffected files
- **THEN** the timing verdict stays stable and the independent work assertion fails
- **AND** a raw counter difference without a specified invariant is descriptive only

## MODIFIED Requirements

### Requirement: Event-driven editor performance controls

The repository SHALL exercise a realistic edited component and collect work counts separately from uninstrumented timings. Performance checks MUST verify results and measurement integrity. They MUST NOT impose fixed performance expectations on either revision. Single runs SHALL record observations. Comparisons SHALL show changes in timing, memory and work for human review.

#### Scenario: Warm typing and deletion

- **WHEN** the editor inserts and deletes characters in tag, event, attribute and property names after analyzing a configured class with its own reactive field and a packaged dependency
- **THEN** each result is current and the control records metadata queries, registration and framework scans, module resolution checks and dependency JS parses
- **AND** cold, edited and unchanged requests are measured separately with median, p95 and variability, with sustained deletion and cancellation checked independently

#### Scenario: An external change follows local reuse

- **WHEN** the consumer is unchanged and a dependency changes after a sequence of local edits
- **THEN** the real editor refreshes its observations and reaches the same applicable result as a fresh analysis with the changed dependency
- **AND** CLI tests run independently of editor events and preserve status, selection, diagnostics and coverage

#### Scenario: Regression budgets apply to useful results

- **WHEN** the default typing benchmark runs in the real Extension Development Host
- **THEN** it checks the delivered item and replacement range and fails if a result, timing sample or required work counter is missing or invalid
- **AND** time to a current completion is independent of the later verification of current diagnostics
- **AND** slow but valid cold, warm and deletion samples retain their medians and p95 for inspection without failing either side of a comparison

#### Scenario: Candidate editor recovery and reuse

- **WHEN** a candidate-only editor run holds the first discovery snapshot pending and types a tag prefix across successive document versions
- **THEN** after release the current prefix offers local, dependency and unopened tags without another edit
- **AND** opening the imported definition after closing and navigating back allows the first completion request to replace the current tag
- **AND** local tag edits, rapid event edits, closing after the import settles and querying its definition do not rebuild the registration index or parse dependency JavaScript again
- **AND** the candidate separates JS paths parsed in an earlier checkpoint from duplicate parses within an import transition, rejects duplicates within that transition and reports navigation work through idle
- **AND** these assertions run independently of paired timing decisions

#### Scenario: Another keystroke follows the response

- **WHEN** the benchmark sends the next edit immediately after the previous valid answer, without waiting for rule completion, and then erases a binding name in a burst
- **THEN** the benchmark tracks the entire sequence including cancelled work, validates the final diagnostic state and measures the latency of each edit and of the final response from the last submitted edit

#### Scenario: A local comparison has both analyzers available

- **WHEN** the same source, positions and edits are exercised against the legacy plugin and the candidate in alternating fresh editor profiles
- **THEN** compare time to correct tag, event and property names separately for insertion and deletion, with the current version and replacement checked
- **AND** require lower median and p95 edit latency for each common case and report cold and unchanged controls separately
- **AND** a missing, incorrect or unmeasured result cannot count as a win

#### Scenario: Delete a complete binding

- **WHEN** the driver erases a full binding including a property read interpolation at key repeat speed, crossing a maximum-wait boundary
- **THEN** the editor reaches a correct final state without rebuilding unchanged dependencies, consuming a stale checker handle or postponing the next eligible update indefinitely

#### Scenario: New component demand and stable membership

- **WHEN** an edit first requests properties of an indexed dependency, or a scoped package export switches between two existing declaration files behind a nested manifest
- **THEN** the host verifies the new name and range and measures newly demanded collection separately from repeated work
- **AND** the redirect test verifies identical program membership and observes both directions without saving or editing the consumer

#### Scenario: An automatic suggestion becomes available

- **WHEN** an active editor receives a binding prefix after whitespace, an event marker, a property marker or a toggle marker before earlier work finishes
- **THEN** measure the last character through the verified provider list requested by the extension's automatic continuation, including its delay
- **AND** a missing handoff, incorrect name, incorrect replacement or a missing measurement fails the typing check
- **AND** the measurement excludes rendering and physical keyboard input

#### Scenario: An edited literal with a second tab open

- **WHEN** the real host replaces a literal in A after A and B have both reported binding errors
- **THEN** the editor discovery control verifies the new Problems text in A, the unchanged error and range in B and records checked files, resolutions, dependency collections and registration scans

#### Scenario: The host and core share markup name syntax

- **WHEN** an isolated consumer loads the packaged core and its server entry point
- **THEN** the core entry provides the markup completion name predicate for complete names, initial characters and continuations
- **AND** the runtime server entry still exports only the connection factory and synchronization error

#### Scenario: An installed implementation is replaced by a link out of its package

- **WHEN** a regular JavaScript implementation becomes a link to the current editor document
- **THEN** the host withdraws the untrusted alias from completion, hover and navigation while preserving the property diagnostics
- **AND** restoring the original output restores the alias without reopening the consumer

## REMOVED Requirements

### Requirement: Independent confirmation of pooled p95 signals

**Reason**: Tail variation can trigger repeated scenarios even when the cost of the typical interaction is stable.
**Migration**: Use Median-only timing decisions for new comparisons. Keep p95 as verified diagnostic evidence and replay earlier reports with their original policy.
