# Spec Delta

## ADDED Requirements

### Requirement: Format Lit HTML with the TypeScript formatter

When Native Preview formats a supported document or selection, the extension SHALL add compatible indentation edits for current Lit HTML to the same response. It SHALL preserve native edits, settings, formatter choice, version and cancellation safeguards and save deferral. It MUST NOT write the buffer independently, start another project, register a competing formatter or promote analysis solely for a formatting response.

#### Scenario: Format document or selection

- **WHEN** document formatting produces TypeScript edits and the file has current HTML templates with misaligned nested lines
- **THEN** one operation includes both kinds of edits without overlap and uses the requested spaces or tabs, including when native formatting changes the indentation of the containing line
- **AND** range formatting can add Lit edits inside the selection even when the native edit list is empty, leaving unselected templates alone

#### Scenario: Native response takes precedence

- **WHEN** native edits conflict with proposed Lit edits, the request has invalid coordinates, evidence is unavailable or the extension cannot safely combine the results
- **THEN** the original native response is preserved without a partial conflicting Lit batch
- **AND** unsupported middleware leaves the remaining editor features operational

#### Scenario: Lifecycle during formatting

- **WHEN** analysis is deferred, a contributing version changes, a document closes or reopens, or the project or connection changes before delivery
- **THEN** formatting supplies no Lit edits from the obsolete or deferred evidence
- **AND** native cancellation remains effective and a live request can succeed after ordinary analysis recovers

#### Scenario: An earlier response is held before the Lit callback

- **WHEN** an earlier response transformer holds either command while the document changes and is reanalyzed, the cursor moves, or the same URI closes and reopens
- **THEN** the real client applies no edits from the cancelled operation, including when coordinates still fit or the reopened document has the same version
- **AND** if the server restarts during the hold, a callback captured on the old connection adds no Lit edits even if the native client still runs it, and a fresh request can format the template
