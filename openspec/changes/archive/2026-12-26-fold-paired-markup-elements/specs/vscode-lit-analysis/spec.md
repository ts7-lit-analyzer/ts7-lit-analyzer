# Spec Delta

## ADDED Requirements

### Requirement: Fold current Lit markup in the editor

VS Code SHALL contribute folds from current accepted markup, leaving the opening delimiter line and the closing tag line visible. It SHALL refresh folding as eligible results arrive or become invalid. Folding requests MUST NOT advance analysis, activate another project, bypass deferral or require a new TypeScript query. The extension MUST preserve compatible native folding and decline unavailable, stale or cancelled results.

#### Scenario: Compatible nested ranges

- **WHEN** a supported document has a multiline function and nested markup bodies with at least one full intervening line
- **THEN** the markup ranges start on the opening delimiter lines and end before the closing tag lines, alongside native folds
- **AND** the extension supplies no duplicate, crossing, conflicting same-start or empty markup ranges
- **AND** when native and markup folds share a start line, the editor can select one without losing independent native folds

#### Scenario: Publication and loss of ownership

- **WHEN** delayed initial analysis succeeds, a dependent input changes, or an edit is deferred until save
- **THEN** only folds for a current accepted result are available, with a refresh after publication or withdrawal
- **AND** a cancelled request, close, eviction or connection change cannot return previously accepted ranges for obsolete content

#### Scenario: Background requests and retained siblings

- **WHEN** folding is requested before analysis, during a scheduled edit, or after a selective update with unchanged eligible consumers
- **THEN** requests never trigger extra analysis or expand the resident set
- **AND** current retained consumers keep their valid folds without rechecking merely to answer a folding request

#### Scenario: An unobserved contributor version

- **WHEN** a live contributor is ahead of its tracked version while another file still has accepted folding evidence
- **THEN** repeated folding requests for that file return no Lit ranges and leave the tracker, pending deadlines and project revision untouched
- **AND** ordinary triggers can still recover the missed version
