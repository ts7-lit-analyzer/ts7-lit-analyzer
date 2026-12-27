# Spec Delta

## ADDED Requirements

### Requirement: Reproducible release assessment

The parity report SHALL identify the candidate and distinguish verified examples, intentional differences, open gaps and pending checks. It MUST make the supporting evidence reproducible, preserve the difference between historical and current behavior and reserve the release decision for a human reviewer.

#### Scenario: Compare installed and historical tools

- **WHEN** a team checks a replacement against the rule and feature matrices
- **THEN** it can find the verified inputs, configuration, selected files and host coverage for the applicable rows, including the six manifest states
- **AND** the comparison separates changes in program scope, rule classification, severity and ranges from additional findings and incomplete checks
- **AND** differences have a semantic or policy explanation or remain explicitly unresolved

#### Scenario: Review readiness with incomplete evidence

- **WHEN** a maintainer evaluates a candidate
- **THEN** the record distinguishes standalone package and real editor checks, visible highlighting and suggestions, invalidation and paired resource evidence
- **AND** it identifies the prerequisites, unresolved cases and any missing or invalid observations that prevent a successful assessment
- **AND** an open gap in the target scope prevents a full parity claim even if the automated suites pass

### Requirement: Reversible adoption

A team evaluating the CLI or editor SHALL be able to identify a compatible setup, confirm which build it is using and restore its previous environment without discarding unrelated edits.

#### Scenario: Verify and reverse a trial

- **WHEN** a developer tries a local CLI build or a VSIX and decides to revert
- **THEN** the guidance describes the prerequisites, how to verify the active tool and an expected result, and how to restore the previous package selection or editor profile and SDK
- **AND** it covers both a first installation and replacement of another build, including builds that report the same version
- **AND** it distinguishes a local trial from the availability of published artifacts
