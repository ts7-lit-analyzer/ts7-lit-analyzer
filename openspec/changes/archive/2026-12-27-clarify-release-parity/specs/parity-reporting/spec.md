# Spec Delta

## ADDED Requirements

### Requirement: Human-oriented current guide

The parity guide SHALL lead with what users can rely on, intentional differences, required migration actions and current limits. It SHALL distinguish verified support from scoped or missing coverage and MUST NOT claim full parity.

#### Scenario: Assess adoption quickly

- **WHEN** a user reads the guide's opening and capability summary
- **THEN** they can identify supported workflows, practical differences and open limitations without reading historical research first

#### Scenario: Inspect current status

- **WHEN** any rule, feature, roadmap reference or package name is reviewed
- **THEN** it reflects the current implementation and linked follow-up issue, and stale or unverified claims are corrected or explicitly marked

### Requirement: Actionable intentional differences

Every significant intentional difference SHALL present example inputs, legacy and TS7 behavior, its semantic reason, practical consequence, recommended action and a concise TL;DR with regression evidence.

#### Scenario: Explain nullable mixed attributes

- **WHEN** a reader compares `id: string | undefined` in `href=${id}` and `href="/accounts/${id}"`
- **THEN** the guide states that both analyzers diagnose the whole-value form, only TS7 diagnoses the mixed form, Lit retains the static prefix with empty text, and the reader should use `id ?? ''` for an intentional empty segment or `nothing` to remove the entire attribute
- **AND** the TL;DR explains that TS7 checks nullable parts of mixed attributes while legacy checks only whole values

#### Scenario: Understand an editor difference

- **WHEN** a feature differs between the legacy extension and TS7
- **THEN** the guide explains the user-visible effect and any manual action, including when registration auto-import remains outside the current release

### Requirement: Evidence without research overload

The guide SHALL keep rule and feature matrices with direct evidence and reproducible historical instructions separate from the main user narrative. Historical comparisons SHALL remain optional, and claims MUST NOT outrun available evidence.

#### Scenario: Move from guidance to proof

- **WHEN** a reader wants to verify a statement
- **THEN** a direct link reaches the current fixture, accepted scenario, pinned historical input or explicit absence marker without requiring unrelated research reading

#### Scenario: Preserve honest limitations

- **WHEN** a capability is partial, untested or deferred
- **THEN** the main guide states the actual boundary and optional historical comparisons are not presented as required current validation
