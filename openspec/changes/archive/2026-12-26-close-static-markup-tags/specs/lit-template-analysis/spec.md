# Spec Delta

## ADDED Requirements

### Requirement: Safe static tag closing in markup

Core SHALL use current source-backed markup to identify supported static HTML, custom and SVG tag closures. An automatic close SHALL be a zero-width source edit immediately after the verified opening delimiter, preserving original case and all adjacent text. Suppression and rule severity MUST NOT decide editing behavior. Core MUST NOT mutate source or expose virtual interpolation text.

#### Scenario: An opening tag in a verified template

- **WHEN** a caller queries immediately after the greater-than sign in an unclosed `<x-card .data=${value}>` in supported markup
- **THEN** the result inserts exactly `</x-card>` at the supplied original UTF-16 position
- **AND** ordinary HTML, nested templates, unregistered static custom tags, mixed case, inline SVG and tagged SVG fragments use the same source spelling contract

#### Scenario: An existing close or unsafe region

- **WHEN** an opening tag is already matched, even across interpolations or a nested template, or is an HTML void element or uses a self-closing delimiter
- **THEN** no automatic closing text is returned
- **AND** a dynamic, projected, escaped or uncertain name, an interrupted tag, a comment, attribute content, an expression, an unsupported raw-text region, a style body or an unverified template cannot authorize an edit
- **AND** cancellation, stale input and uncertain projection cannot yield stale or partial closing text

#### Scenario: Explicit closing name completion

- **WHEN** the caret follows an empty `</` in a supported markup text region and the closest still-open element can be established exactly
- **THEN** completion offers the matching source spelling first and accepting that item completes exactly one closing tag
- **AND** it preserves an existing greater-than sign and leaves the opening name, surrounding source and expressions intact
- **AND** uncertainty about the owner never invents a matching name or leaks a virtual marker, and other supported tag-name positions retain existing completion behavior
