# Spec Delta

## MODIFIED Requirements

### Requirement: Minimum active TypeScript version

The extension SHALL verify the active server SDK before opening an analysis connection and after every initialization. The minimum supported TypeScript version SHALL be `7.1.1-rc` using semantic version precedence including prereleases. A sufficient version MUST also provide a compatible API and server connection. The extension MUST NOT change user settings or silently use a spawned fallback.

#### Scenario: Active SDK is too old

- **WHEN** native-preview selects `7.0.2`, `7.1.0-beta`, `7.1.0`, `7.1.1-alpha` or `7.1.1-beta` even though a newer package is installed in the workspace
- **THEN** the extension starts no analysis connection, clears obsolete results and explains the detected version, minimum version and how to select a compatible SDK

#### Scenario: Downgrade during a pending project lookup

- **WHEN** a 7.1.1-rc lookup is pending, the selected SDK changes to 7.1.0-beta and later returns to 7.1.1-rc
- **THEN** the host requests no beta pipe, ignores the superseded lookup and retires its connection
- **AND** only a fresh verified project can make analysis ready again

#### Scenario: Minimum and later releases

- **WHEN** the selected SDK reports `7.1.1-rc`, `7.1.1-rc+build`, `7.1.1-rc.1`, `7.1.1`, `7.1.2` or a newer release
- **THEN** it passes the minimum check without an exact-version restriction
- **AND** the extension verifies a default project for an open TypeScript or JavaScript file before reporting template analysis readiness
- **AND** a missing, failed or superseded lookup releases the candidate without making template analysis available

#### Scenario: Missing or incompatible provider

- **WHEN** native-preview cannot initialize, the SDK version is missing or malformed, or the selected client and server cannot communicate
- **THEN** analysis remains unavailable with an actionable dependency or compatibility diagnostic and no stale findings
- **AND** a later compatible initialization enables recovery without editing the user's settings

#### Scenario: Standalone stylesheet project demand

- **WHEN** no TypeScript editor is available and an eligible stylesheet selects a configured project
- **THEN** the connection verifies the SDK and the canonical configured project before publishing stylesheet analysis
- **AND** it makes no template analysis ready until a native default project has been verified for a TypeScript or JavaScript editor
