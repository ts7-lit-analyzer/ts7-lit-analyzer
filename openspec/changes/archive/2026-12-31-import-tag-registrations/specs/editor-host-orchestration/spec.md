# Spec Delta

## ADDED Requirements

### Requirement: Validate registration imports at the action boundary

The host SHALL validate a selected completion import after native acceptance and immediately before insertion and a Quick Fix again immediately before application. Both require the original document lifetime, project ownership, current registration evidence, consumer reachability and a safe insertion boundary. The host MUST preserve existing freshness checks for completion lists and unrelated requests.

#### Scenario: The consumer version advances during resolution

- **WHEN** the current text at the same opening-tag anchor still identifies the complete accepted name and the user may have typed attributes
- **THEN** a change of document version or program snapshot alone does not disqualify the completion import
- **AND** the host verifies current context, route and edit before application, omitting the import if it cannot establish compatibility

#### Scenario: The context becomes unsafe

- **WHEN** the anchor shifts ambiguously, the name becomes incompatible, the editor loses ownership, the document closes or reopens, or the project or connection changes before application
- **THEN** the old request contributes no import and cannot transfer to another matching tag

#### Scenario: A provider changes before resolution finishes

- **WHEN** a provider, class, evidence kind, installation or contributing export changes incompatibly before application, even with unchanged specifier spelling
- **THEN** the old item receives no import and a new request can use the current route

#### Scenario: An export changes after a resolved item was returned

- **WHEN** a package redirects or removes an export after the editor receives preview details
- **THEN** a fresh request after synchronization agrees with clean analysis and the host sends no independent corrective write
- **AND** the old command cannot apply the obsolete route

#### Scenario: Cancellation, deferral and recovery

- **WHEN** the command is invalidated before application, a consumer is deferred under the save policy or only provisional results are available
- **THEN** the request cannot supply an import or force deferred analysis
- **AND** a fresh eligible request can succeed after recovery

#### Scenario: A Quick Fix becomes stale

- **WHEN** the document version, project, registration, installation or route inputs change after action publication, or the single-use handle is replayed
- **THEN** the old fix cannot edit the document even if the specifier spelling is unchanged

#### Scenario: The diagnostic disappears

- **WHEN** the matching finding is withdrawn between Quick Fix publication and application
- **THEN** the fix cannot edit the document even if the same import remains eligible for completion
