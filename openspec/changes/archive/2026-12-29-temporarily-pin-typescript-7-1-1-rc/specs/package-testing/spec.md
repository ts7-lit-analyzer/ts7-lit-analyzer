# Spec Delta

## MODIFIED Requirements

### Requirement: Reproducible editor integration

The project SHALL provide a local real Extension Development Host suite with pinned VS Code, native-preview and TypeScript `7.1.1-rc`. It SHALL verify the running combination and actual API pipe, using isolated user data and extension directories. A missing prerequisite, incompatible runtime or unproven synchronization MUST yield an explicit failed verification and a reproducible blocker.

#### Scenario: Explicit SDK selection

- **WHEN** the suite launches with native-preview bundling a different TypeScript version
- **THEN** it selects the pinned package in the isolated profile and asserts the exact active SDK version on initialization and after restart
- **AND** a test with an older selected SDK verifies rejection and recovery independently of the pinned success case

#### Scenario: End-to-end editor behavior

- **WHEN** the named editor suite runs with the pinned combination
- **THEN** it exercises the real Problems collection, property completion, hover, definition, cross-document unsaved edits, synchronization lag, cancellation, stale responses and server restart
- **AND** standalone LSP probes, spawned sessions, mock providers or a disabled native-preview extension cannot satisfy these checks
