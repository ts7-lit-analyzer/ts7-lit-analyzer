# Spec Delta

## ADDED Requirements

### Requirement: Format structural HTML indentation

Core SHALL supply non-overlapping original UTF-16 edits for indentation on existing structural lines of current recognized HTML templates. It SHALL use the requested indentation unit and the enclosing source indentation. Only leading spaces and tabs after physical line breaks may change. It MUST preserve template syntax, interpolation contents, bindings and line endings, respect the requested source range and reject unsafe projections.

#### Scenario: Multiline HTML and binding layout

- **WHEN** a template starts after an indented script prefix and contains nested elements, a void element, multiline opening tags with static and bound attributes, an opening delimiter on its own line and explicit closing tags
- **THEN** a root tag on the next line uses one indentation unit beyond the script prefix, children and attribute continuations add one level and closing tags and separate opening delimiters align with their opening tag
- **AND** a closing backtick on its own line aligns with the script prefix, and applying the edits and formatting again produces no additional changes

#### Scenario: Exact selection around an expression

- **WHEN** the requested source range includes some tag lines beside a multiline interpolation, CRLF, escaped text and astral characters
- **THEN** only indentation wholly in the selection and belonging to selected structural tokens changes, using the full template to calculate depth
- **AND** the surrounding expressions including templates nested in them, escape sequences, untouched bytes and all line endings survive, and reanalysis maps subsequent bindings to their new source positions

#### Scenario: Physical and decoded lines

- **WHEN** an escaped line continuation precedes spaces before a tag or the closing backtick, or a source escape decodes into a line break without a physical line break
- **THEN** formatting preserves the affected prefixes even if the horizontal spaces themselves have an exact mapping
- **AND** after a real CRLF immediately before the final backtick a zero-length prefix can receive indentation at the exact end of the line break without replacing either character or losing sibling edits

#### Scenario: Protected content and unsafe evidence

- **WHEN** a file includes prose, inline spaces, comments, multiline attribute values, raw or whitespace-sensitive content, foreign markup, unrelated strings and a separate valid HTML template
- **THEN** no edit is made in those protected regions, including inside preformatted descendants, embedded styles, scripts, SVG and MathML
- **AND** the valid template can be formatted independently of an ineligible template, including with all diagnostic rules off

#### Scenario: Current and bounded formatting

- **WHEN** a requested template is unfinished, has ambiguous markup or uncertain mapping, or the batch would cross a protected segment
- **THEN** no partial edits escape that template
- **AND** invalid settings or ranges, cancellation or a superseded project or generation produce no Lit edits for the operation
