# Spec Delta

## MODIFIED Requirements

### Requirement: Cross-package diagnostic parity

The repository SHALL own the comparison between the built CLI and the real VS Code Problems collection in a root `tests/` integration test. The extension package and its test suites MUST work without building, importing or executing the analyzer CLI or reading its output.

#### Scenario: Compare a single saved binding

- **WHEN** the root parity test runs both products against the same saved `src/incompatible-type-binding.ts` in the same configured project
- **THEN** it checks that the CLI exits with status 1 and both products report exactly one error for the same file, UTF-16 range, severity, rule ID and message
- **AND** it accounts for one-based CLI coordinates and zero-based VS Code positions
- **AND** the root editor suite includes this comparison

#### Scenario: Test the extension independently

- **WHEN** the provider or installed VSIX tests run with the extension prerequisites and no analyzer CLI build
- **THEN** they verify the expected diagnostic directly from Problems

#### Scenario: Exercise six saved dependency states

- **WHEN** a configured consumer loads a local dependency with no manifest, a complete mapping, a valid partial manifest omitting the mapping, a stale alias contradicted by installed JavaScript, malformed JSON or a manifest as the sole source of the mapping
- **THEN** the built CLI and real editor run on unchanged saved bytes with the same rule profile in each case
- **AND** the comparison checks all findings by file, UTF-16 range, severity, rule ID and message, the expected CLI status and the expected incomplete coverage separately from Problems
- **AND** each state has independent expected outcomes so a shared omission or an extra finding fails the comparison

#### Scenario: Confirm the installed alias after discovery

- **WHEN** the installed implementation proves the attribute and String conversion and the checker supplies a finite string union
- **THEN** the tests verify the invalid literal, valid control, current alias and value suggestions across the first five states
- **AND** a conflicting stale spelling supplies no verified alias or navigation target after publication

#### Scenario: Check a manifest without runtime proof

- **WHEN** only the manifest links the attribute to a declared property and no installed implementation supplies a conversion
- **THEN** the tests verify that the attribute is recognized, an unsupported conversion remains incomplete, and an incompatible property write still uses the declaration type
- **AND** no conversion-dependent values are offered and navigation for the verified binding selects the declared field
- **AND** a manifest member with no matching declaration supplies no verified property, type or definition after publication
