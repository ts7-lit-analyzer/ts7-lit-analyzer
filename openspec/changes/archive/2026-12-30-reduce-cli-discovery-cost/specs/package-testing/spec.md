# Spec Delta

## ADDED Requirements

### Requirement: CLI startup on a fixed consumer graph

The workspace SHALL offer an explicitly named workload for the built CLI on disk with a fixed configuration, 500 local components, a dashboard, 300 consumers and a shared installed package exposing declarations and compiled Lit metadata. It SHALL vary only the requested source paths and stopping policy between cases. The standard selections, trusted CI inventory and earlier single-consumer controls MUST remain available without historical dependencies.

#### Scenario: Exercise normal and early termination

- **WHEN** one, 100 or 300 explicit consumers are selected
- **THEN** each timed trial runs a fresh process with captured output and checks the requested paths, expected file count, ordered diagnostic identities and ranges, absence of unintended coverage gaps and exit status
- **AND** a valid binding and an invalid numeric binding exercise the same configured project while the unselected sources contribute discovery evidence without adding reported files
- **AND** the early-stop case preflights the full selection and checks only through the first failing file, with explicit counts when stopped early

#### Scenario: Explain the measured work

- **WHEN** a single or paired run measures the workload
- **THEN** project setup, instrumentation and output assertions stay outside the measured process interval
- **AND** separate trials report startup, project and file selection, snapshot construction, registration indexing, enrichment, analysis, rendering and disposal along with available native request, transfer and memory evidence
- **AND** the report identifies the versions, counts, operation medians and dispersion, distinguishes overlapping observations and rejects missing work, incorrect output, child leaks and malformed measurements

#### Scenario: Verify a startup optimization

- **WHEN** a contributor compares the pre-runtime revision to a candidate
- **THEN** the same frozen workload reports per-size and per-stopping-mode process medians, median absolute deviations and confirmation evidence under the existing comparison policy
- **AND** full membership scans, native program creation and reloads, graph visits and source transfers are available separately from latency
- **AND** an optimization claim requires a repeatable reduction on affected selections without a confirmed regression on small selections, even if the largest case improves

#### Scenario: An independent configured root supplies a registration

- **WHEN** a TS7-only regression selects consumers of a component registered in an unimported project root containing another invalid template
- **THEN** both stopping policies retain the component and report the invalid numeric write in the selected file without counting or reporting the independent template
- **AND** this regression does not change the fixed graph shared with the historical CLI

#### Scenario: Compare a historical implementation

- **WHEN** a contributor explicitly requests the historical study
- **THEN** the built CLI and the pinned historical CLI receive the same explicit paths under the same working directory, strict rule profile and equivalent stopping policy in at least five alternating pairs of fresh processes
- **AND** the study records versions, medians and variability with each implementation's actual reporting conventions and coverage limits
- **AND** a missing historical installation fails that study alone and the historical data does not influence paired revision verdicts
