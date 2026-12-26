# Spec Delta

## ADDED Requirements

### Requirement: Apply a current Lit quick fix

The extension SHALL offer Lit Quick Fix actions only for matching published Lit diagnostics and current, verified core actions. Selecting an action SHALL apply its complete batch once to the originating editor document with current version and project evidence. The extension MUST NOT accept arbitrary file names, ranges or replacement text from command arguments.

#### Scenario: Correct and undo a diagnostic

- **WHEN** a user chooses a Lit name, modifier or directive fix in a supported file
- **THEN** VS Code associates it with the matching diagnostic and changes exactly the authorized text in one undoable operation
- **AND** subsequent analysis reflects the edit under the existing trigger policy, while independent problems and providers remain available

#### Scenario: Only applicable requests

- **WHEN** the supplied diagnostics are absent, foreign or mismatched, the requested action kinds exclude Quick Fix, the scope is unsupported or the publication is provisional, deferred or unavailable
- **THEN** the provider offers no Lit edit and starts no unrelated analysis
- **AND** no fix-all, automatic save-time rewrite or arbitrary command invocation can apply a Lit correction

#### Scenario: A result becomes obsolete

- **WHEN** the user edits or reopens the document, a contributing file changes, the project switches, the server reconnects or the provider is disposed between computing and executing an action
- **THEN** selecting the old action cannot apply even the first edit
- **AND** cancellation during provider work cannot publish stale actions, and a fresh request after recovery can succeed

#### Scenario: An edit or replay races application

- **WHEN** selection starts and the source version changes before the editor applies the batch
- **THEN** the intervening edit is preserved and the old correction cannot modify text at shifted offsets
- **AND** two overlapping invocations of the same handle can start at most one edit transaction, even if the first one fails
