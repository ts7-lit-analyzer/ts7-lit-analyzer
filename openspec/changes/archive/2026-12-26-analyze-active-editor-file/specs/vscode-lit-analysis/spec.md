# Spec Delta

## ADDED Requirements

### Requirement: Analyze the active file on request

The installed extension SHALL expose `ts7LitAnalyzer.analyzeActiveFile` as **TypeScript 7 Lit Analyzer: Analyze Active File**. It SHALL show a brief summary of the accepted Lit errors and warnings in the active supported file, distinguish incomplete file analysis and project discovery, and separate missing results from a successful zero count. The command SHALL leave code, settings and other extensions' diagnostics unchanged.

#### Scenario: Explicit request on a current file

- **WHEN** a user runs the command with a local TypeScript, JavaScript, TSX or JSX file active
- **THEN** the summary uses the accepted project profile and the same findings, after rule levels and suppression, as Lit Problems for that file
- **AND** an incomplete file check or incomplete project discovery remains visible separately even with zero diagnostics, with guidance to consult Output
- **AND** another open file's findings and the TypeScript service's own errors do not enter the counts

#### Scenario: The extension cannot provide a result

- **WHEN** the server is unavailable, the active document is unsupported, the project cannot be used or the current publication failed
- **THEN** the command offers no diagnostic counts, no success claim and no fallback to another document, and gives actionable feedback when still applicable
- **WHEN** a contributing edit awaits a save under `onSave`
- **THEN** the user receives save guidance and no stale counts

#### Scenario: Installed command and recovery

- **WHEN** the built VSIX is installed with Native Preview and the command runs before and after a repair of an active binding
- **THEN** its contribution and execution agree, a single command sees the repaired count and repeated requests create no duplicate Problems or registrations
