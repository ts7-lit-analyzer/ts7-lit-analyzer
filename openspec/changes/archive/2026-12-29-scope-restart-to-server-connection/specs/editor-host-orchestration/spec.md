## MODIFIED Requirements

### Requirement: Offer recovery after TypeScript project synchronization retries

For a current analysis that exhausts source synchronization retries, the VS Code host SHALL show one non-modal warning per connection with **Restart TS Server**, its shared scope and a link to [TypeScript #66082](https://github.com/microsoft/TypeScript/issues/66082). The host MUST preserve failure logging, result validity and retry limits without blocking analysis. Only the identity of the active connection SHALL determine whether a requested restart proceeds.

#### Scenario: An active project exhausts its retry budget

- **WHEN** a current initial acquisition or refresh exhausts source retries for editor buffers or external changes
- **THEN** the host reports the failed analysis and offers recovery without starting any action automatically
- **AND** repeated or simultaneous failures on that connection do not prompt again, including after dismissal
- **AND** a replacement connection is eligible for a fresh warning

#### Scenario: Other outcomes stay silent

- **WHEN** a retry succeeds, a run is cancelled or superseded before the warning, its owner is retired before the warning, or a failure concerns association, disconnection or another analysis error
- **THEN** the host does not offer a synchronization restart or consume the warning allowance

#### Scenario: A user chooses a recovery action

- **WHEN** the user chooses restart and the original connection is still active
- **THEN** the host invokes `typescript.native-preview.restart` once and uses normal server recovery
- **AND** edits, saves, closed tabs, lost project ownership, later analysis runs and successful recovery after the warning do not cancel the user's request

#### Scenario: The original connection is no longer active

- **WHEN** the user chooses restart after the original connection has disconnected, been replaced or been disposed
- **THEN** the host does not restart any server and explains that the original connection is no longer active
- **AND** a replacement using the same SDK is still a different connection

#### Scenario: A user follows the link or dismisses the warning

- **WHEN** the user chooses the related issue
- **THEN** the host opens only the fixed GitHub URL for microsoft/TypeScript#66082
- **WHEN** the user dismisses the warning
- **THEN** the host takes no action
- **AND** failures of either action cannot trigger an automatic restart or replace analysis results
