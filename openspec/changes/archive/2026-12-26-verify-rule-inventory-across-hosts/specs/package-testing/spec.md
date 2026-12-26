# Spec Delta

## ADDED Requirements

### Requirement: Complete rule inventory across products

The workspace SHALL verify the complete built-in rule inventory on saved fixtures using the public core API, the built CLI and the real VS Code Problems collection. Each product MUST match explicit expectations for all 23 legacy rule IDs and the TS7 generic registration rule. Current evidence SHALL remain independent of the historical installation.

#### Scenario: Exercise every rule in one shared selection

- **WHEN** a configured project uses strict checks and explicit levels for the rules that remain disabled in strict mode
- **THEN** the selected sources elicit at least one expected diagnostic from every built-in ID including stylesheet and declaration rules
- **AND** all products match the complete expected multiset of files, rule IDs, messages, severities and original half-open UTF-16 ranges, including an astral character and CRLF before a finding
- **AND** both warning and error levels are exercised and the CLI reports the expected totals and exits with status 1
- **AND** a missing ID, extra diagnostic, duplicate or wrong source attribution fails verification, even if all products agree with each other

#### Scenario: Distinguish diagnostic evidence from other inputs

- **WHEN** a registration is present in the TypeScript project but lacks a static import from the selected consumer
- **THEN** the comparison includes the expected missing-import finding in that consumer and leaves the unselected dependency out of the selected results
- **AND** analysis coverage remains separate from the diagnostic vector and cannot count towards rule coverage

#### Scenario: Preserve whole and mixed nullable behavior

- **WHEN** a nullable string is bound to an ordinary attribute both alone and after literal text, with an explicit non-nullish fallback as a control
- **THEN** the whole and mixed forms produce the current nullable diagnostic on the attribute name
- **AND** the fallback control produces no nullable diagnostic

### Requirement: Independent historical installation

Preparing the optional legacy comparison SHALL leave the installation of the current products untouched. It MUST preserve the pinned historical analyzer, compiler and fixture expectations. Historical diagnostic helpers SHALL typecheck against the actual legacy diagnostic contract.

#### Scenario: Install comparison tools before or after products

- **WHEN** a developer installs the historical fixture with its frozen lockfile before the main workspace
- **THEN** the fixture does not install dependencies into the core or discovery package directories
- **AND** after the normal root setup and build, historical and current tests can both run
- **WHEN** the developer installs the historical fixture after preparing the main workspace
- **THEN** the existing SDK resolutions of core and discovery are unchanged and the current snapshot observations continue to exercise the active checker

#### Scenario: Keep the historical sample reproducible

- **WHEN** the optional fixture is typechecked and its historical CLI and upstream cases run
- **THEN** the helpers describe the original diagnostic representation and the registered historical failures and skips retain their documented meaning
- **AND** the local core package remains resolvable for the historical type imports and scope measurement
- **AND** the normal workspace suite remains usable without the historical directory
