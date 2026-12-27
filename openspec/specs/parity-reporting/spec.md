# parity-reporting Specification

## Purpose

Defines an auditable record of legacy fixtures, coverage gaps, and known accuracy limitations without implying TS7 parity.

## Requirements

### Requirement: Traceable matrix entries

Every rule and feature row SHALL reference an existing local fixture, a pinned upstream file, or `no upstream fixture`, and SHALL have an explicit legacy and TS7 status. Placeholder paths MUST NOT be used.

#### Scenario: Audit all matrix rows

- **WHEN** all 24 rule rows and every feature row are checked
- **THEN** each reference resolves to a real source or an explicit absence marker and each status reflects available evidence

### Requirement: Explicit rule coverage gaps

The matrix SHALL explain why `no-invalid-attribute-name`, `no-invalid-tag-name`, `no-expressionless-property-binding` and `no-invalid-css` lack local legacy baseline tests and why all three legacy `no-invalid-boolean-binding` scenarios are skipped.

#### Scenario: Missing upstream rule tests

- **WHEN** a reader inspects any of the four IDs without an upstream rule test
- **THEN** the legacy columns state `no upstream fixture` and `pending` rather than linking to a nonexistent local test

#### Scenario: Unimplemented boolean rule

- **WHEN** a reader inspects `no-invalid-boolean-binding`
- **THEN** the record states that the rule ID and scenarios exist but the legacy implementation is absent and all three legacy scenarios are skipped

### Requirement: Scoped legacy accuracy audit

The document SHALL list evidenced false positives and false negatives found in the existing baseline scenarios and pinned upstream tests, or state that none were identified within that audit scope. It MUST NOT claim that none exist.

#### Scenario: Record an accuracy discrepancy

- **WHEN** the audit identifies a false positive or false negative
- **THEN** the document links its fixture, expected behavior, actual legacy behavior, and supporting TypeScript or Lit semantics

#### Scenario: No discrepancy identified

- **WHEN** the audit finds no evidenced discrepancy in its defined scope
- **THEN** the document records that result together with the audit scope and remaining uncertainty

### Requirement: Rule ownership and independent TS7 evidence

The parity matrix SHALL account for each of the 23 legacy IDs and the TS7 generic registration rule exactly once, naming its owner, default and strict levels, legacy evidence, TS7 verification status and limitations. A legacy pass, skip or missing test SHALL NOT substitute for an independent TS7 result. An intentional difference SHALL identify its semantic reason and regression fixture.

#### Scenario: Coverage by owner

- **WHEN** auditing the matrix against the built-in rule definitions
- **THEN** 22 legacy IDs and `no-missing-generic-element-type-definition` belong to the core binding, markup, import or declaration checks with positive and negative TS7 fixtures and configuration coverage
- **AND** the generic registration row identifies the rule as TS7-only and links to an example explaining why property checks need a global mapping, with a reference to the regression fixture
- **AND** `no-invalid-css` records separate TS7 stylesheet fixtures and the absence of an upstream diagnostics fixture

#### Scenario: Corrected legacy behavior

- **WHEN** TS7 tests the independent boolean target rule, sentinel removal, nullable serialization and built-in directive behavior
- **THEN** the matrix links the separate expectations and evidence for any corrections, preserving the original fixture outcomes including all three legacy skips
- **AND** the record distinguishes verified listener callability from unverified contextual inference and lists limitations for unresolved converters, directives and native targets

### Requirement: Reproducible CLI migration guidance

The project SHALL publish a migration guide from the pinned legacy command to the standalone TS7 CLI. Each compatibility claim SHALL link to executable evidence or an explicit limitation. Intentional differences SHALL state the reason and the observable consequence for the user.

#### Scenario: Migrate a project and CI invocation

- **WHEN** a team migrates a legacy `ts-lit-plugin` project using strict mode, rule overrides, HTML data and a CI warning limit
- **THEN** the guide shows an equivalent `ts7-lit-analyzer` entry in the selected tsconfig, inheritance and override examples, and runnable commands without an installed plugin
- **AND** it maps legacy flags and aliases, records unsupported editor, import-depth and Closure settings, and distinguishes HTML data from dependency manifests
- **AND** it explains working-directory selection, glob and project eligibility, template identity, one-based exclusive ranges, all formats, output replacement, logging, disablement, quiet counting, file-boundary stopping and statuses 0, 1 and 2

#### Scenario: Separate observed legacy behavior from TS7 policy

- **WHEN** auditing migration claims against the pinned legacy fixture
- **THEN** comparable runs cover project settings, CLI overrides, suppression, warnings, quiet mode, limits and output options on the same saved inputs
- **AND** the guide records the difference for nested relative inheritance and the independent TS7 coverage policy with and without `--fail-on-incomplete`
- **AND** it shows how global and tag-local HTML choices merge, including an unconstrained definition and an unrelated element
- **AND** it explains that legacy folds event names to lowercase while DOM event names are case-sensitive. With only `ready` configured on a target with otherwise complete evidence, the TS7 unknown-event rule accepts `@ready` and reports `@Ready`
- **AND** an unavailable legacy case is labeled explicitly and never counted as a passing TS7 regression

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
