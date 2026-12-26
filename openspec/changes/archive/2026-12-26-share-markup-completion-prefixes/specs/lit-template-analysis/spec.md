# Spec Delta

## ADDED Requirements

### Requirement: Synchronous markup completion prefix recognition

Core SHALL expose synchronous recognition of binding name starts, supported continuation characters and ordinary static value starts using source text and UTF-16 offsets. These operations SHALL run without a project, server, registry or editor. Their answers are scheduling hints only. The current markup query remains responsible for confirming the template, binding, candidates and exact replacement range.

#### Scenario: An event continues through punctuation

- **WHEN** a caller supplies a line with a growing `@item.ch` prefix after indentation or a space, including after non-BMP text
- **THEN** the event prefix can start after the modifier and the internal dot continues the name without starting a new property
- **AND** ordinary, property and toggle names remain distinguishable after whitespace, `.` and `?`, including a lone toggle modifier

#### Scenario: A static value starts or continues

- **WHEN** text includes an ordinary assignment after `=`, between paired quotes or after one opening single or double quote at line end
- **THEN** core identifies the supported empty position and continuation text, including numeric prefixes
- **AND** it declines a modified property, toggle or event assignment as an ordinary static value and rejects an empty-position probe immediately before or inside populated text such as `size=|small` or `size="|small"`
- **AND** whitespace after `=` can precede another attribute as in `trigger=| modeless`, so the hint remains provisional until the current markup query verifies the assignment and range

#### Scenario: Text alone cannot authorize an edit

- **WHEN** a caller probes an invalid offset, unrelated position or a continuation containing a delimiter or newline
- **THEN** core declines the unsupported input without scheduling work
- **AND** a possible prefix inside unrelated text supplies no completion, semantic target or range on its own
