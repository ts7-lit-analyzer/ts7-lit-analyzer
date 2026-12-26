# Spec Delta

## MODIFIED Requirements

### Requirement: End-to-end evidence for Lit editor features

Verification SHALL exercise actual provider results and coexistence in an isolated Extension Development Host using the pinned SDK. Shared saved-file diagnostics SHALL also be compared with the CLI from a root integration test.

#### Scenario: Commands, ranges and coexistence

- **WHEN** the suite exercises all supported completion families, typed hovers and definition links
- **THEN** it checks applied text, exact origin and target selections, literal sets independent of order, documentation safety and TypeScript expression results before and after restart
- **AND** it distinguishes Lit contributions from built-in answers and fails on duplicate results or a missing provider

#### Scenario: Accept literal choices in the real editor

- **WHEN** core and the isolated Extension Development Host exercise direct and aliased numeric and boolean unions, string and numeric enums, ordinary attributes, toggles, textual booleans and unknown inbound converters
- **THEN** the suite verifies exact offered and excluded sets and accepts the supported choices through the editor's suggestion commands
- **AND** the resulting source and converted values agree with the fixture expectations, including the distinction between presence and textual false

#### Scenario: Encoded values survive editor acceptance

- **WHEN** the suite accepts literals containing single and double quotes, backticks, `${x}`, backslashes, entity-like text and CRLF in both quote styles and a safe unquoted value containing whitespace
- **THEN** it compares the entire resulting file with independently expected source, checks cooked template segments and the HTML-decoded static value, and verifies unchanged element, attribute and expression structure
- **AND** it confirms unsafe candidates are absent, including an empty unquoted choice and a value containing NUL
- **AND** listing candidates or replaying a replacement manually cannot establish editor acceptance

#### Scenario: Equivalent diagnostics

- **WHEN** the core, CLI and Problems analyze the same saved fixture with a default warning, an error and a suppressed finding
- **THEN** normalized file, UTF-16 range, severity, rule, message and suppression agree, and an unsaved fix affects only the editor until saved
- **AND** the extension package remains independently testable without importing or invoking the CLI

#### Scenario: Exercise a claimed rename across disk changes

- **WHEN** an isolated editor requests a local tag rename on a verified global map key with a read-only participant, a participant changed during validation or a matching consumer added during validation
- **THEN** each case verifies the intended precondition and requires the actual command to return an empty edit
- **AND** the two in-flight checks independently confirm that the mutation occurred on a valid plan before normal watcher delivery
- **AND** after reconciliation a fresh request includes the full current set of occurrences, including the new consumer
