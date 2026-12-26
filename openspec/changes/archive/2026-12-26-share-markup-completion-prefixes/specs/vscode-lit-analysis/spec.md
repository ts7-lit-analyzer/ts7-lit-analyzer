# Spec Delta

## ADDED Requirements

### Requirement: Editor ownership of completion retries

VS Code SHALL use core's synchronous prefix recognition for retry syntax. The host SHALL own caret tracking, timers, preferences, cancellation and list presentation. Before retrying it MUST verify a current result at the same document, version, editor, caret, kind and replacement range. A native or explicit request covering the same pending value MUST prevent a duplicate popup.

#### Scenario: A dotted event advances while a request is pending

- **WHEN** a focused editor advances from `@item` to `@item.ch` before the first result for the prefix is ready
- **THEN** the current event choice replaces exactly `item.ch` and accepting it inserts exactly `@item.change` with the rest of the document unchanged
- **AND** a late answer cannot restart a property list or open a list after caret movement or cancellation

#### Scenario: A lone quote precedes another attribute

- **WHEN** an opening single or double quote follows an ordinary assignment before another attribute on the next line, and the user types a matching prefix
- **THEN** accepting a current value closes the value once using that quote style and preserves the entire next line
- **AND** no duplicate list appears on acceptance and the user can still explicitly complete the value with automatic trigger suggestions disabled

#### Scenario: An explicit request overtakes an automatic value retry

- **WHEN** a fallback is awaiting a value for an empty quoted assignment with automatic suggestions enabled and an explicit provider request reaches the same document, version and caret before the fallback resolves
- **THEN** the explicit request receives the current choices once, with the exact replacement range
- **AND** releasing the previous response causes no fallback list attempt or second edit
