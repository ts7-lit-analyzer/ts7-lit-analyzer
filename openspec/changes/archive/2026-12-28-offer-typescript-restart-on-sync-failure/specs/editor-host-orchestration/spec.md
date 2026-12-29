## ADDED Requirements

### Requirement: Offer recovery after TypeScript project synchronization retries

The VS Code host SHALL offer one non-modal warning per active server connection when a current Lit project analysis exhausts all bounded source synchronization attempts. The warning SHALL explain the shared scope of restarting, offer **Restart TS Server** and a link to [TypeScript #66082](https://github.com/microsoft/TypeScript/issues/66082) as a related issue. The host MUST preserve existing failure logging, result validity and retry limits. Notifications MUST NOT hold analysis work open.

#### Scenario: An active project exhausts its retry budget

- **WHEN** a current initial acquisition or refresh exhausts source retries for editor buffers or external changes
- **THEN** the host reports the failed analysis and offers recovery without starting any action automatically
- **AND** repeated or simultaneous failures on that connection do not prompt again, including after dismissal
- **AND** a replacement connection is eligible for a fresh warning

#### Scenario: Other outcomes stay silent

- **WHEN** a retry succeeds, a run is cancelled or superseded, its owner is retired, or a failure concerns association, disconnection or another analysis error
- **THEN** the host does not offer a synchronization restart or consume the warning allowance

#### Scenario: A user chooses a recovery action

- **WHEN** the user chooses restart while the original failed analysis remains current
- **THEN** the host invokes `typescript.native-preview.restart` once and uses normal server recovery
- **AND** recovery, supersession, lost ownership, disposal or server replacement before selection prevents a stale restart

#### Scenario: A user follows the link or dismisses the warning

- **WHEN** the user chooses the related issue
- **THEN** the host opens only the fixed GitHub URL for microsoft/TypeScript#66082
- **WHEN** the user dismisses the warning
- **THEN** the host takes no action
- **AND** failures of either action cannot trigger an automatic restart or replace analysis results
