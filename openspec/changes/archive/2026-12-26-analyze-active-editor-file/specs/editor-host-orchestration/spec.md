# Spec Delta

## ADDED Requirements

### Requirement: Manual analysis shares the active project's accepted work

An explicit analysis command SHALL use the active tracked document's current owner, work queue and accepted publication. It SHALL bring eligible pending analysis forward for that project and reuse results that are already current. It MUST NOT bypass a save deferral, start a separate analyzer, load dormant documents or force unrelated residents to run.

#### Scenario: A pending or current file

- **WHEN** the user requests analysis before debounce expires for an eligible edit
- **THEN** the command joins or promotes that check and presents the latest accepted result without waiting for an unrelated project to become idle
- **AND** repeated requests for the same current revision reuse the accepted evidence without another rule traversal or publication

#### Scenario: Startup and stale commands

- **WHEN** a request arrives during normal startup of an eligible template file
- **THEN** it can join the existing bounded startup wait without reading provisional markup or metadata as a result
- **WHEN** an edit, document switch, close and reopen, ownership change, invalidated dependency, connection reset or disposal supersedes a pending command
- **THEN** the old request cannot display obsolete counts, replace a newer summary, release a deferral or cancel shared analysis

#### Scenario: Admission joins the latest eligible run

- **WHEN** another visible tab joins the same project during initial acquisition with the original editor still active
- **THEN** a waiting command can report the accepted successor for that file without an extra acquisition
- **WHEN** a background contributor had invalidated a publication before the command began and the normal feature queue reconciles it on demand
- **THEN** the first command can report the reconciled result and a warm repeat reuses that publication
- **AND** a later invalidation of the admitted result still prevents delivery

#### Scenario: First connection fails

- **WHEN** Native Preview reports that the first connection is unavailable while an active editor command waits
- **THEN** that editor receives unavailable guidance without counts
- **AND** a replacement connection or a newer command cannot receive the earlier request's message

#### Scenario: Save mode with independent projects

- **WHEN** an unsaved change defers one resident under `onSave`
- **THEN** a command for that resident preserves the deferral, a command for an independent current resident can still report results and a normal save allows the first resident's next command to report current results
