# Spec Delta

## ADDED Requirements

### Requirement: Reuse completed element outcomes under the same source evidence

Core SHALL avoid repeating installed factory verification for a previously proven element expression with the same verified source inputs on the same project and snapshot. Only the exact original expression with a fully proved no-change outcome, optionally paired with a verified Lit sentinel, qualifies. Reuse MUST NOT establish compatibility in any other part or change how a rule or coverage issue is evaluated.

#### Scenario: An unchanged element is analyzed again

- **WHEN** a directly verified installed directive call, or a conditional with a verified sentinel alternative, is checked again at the same element expression under unchanged source evidence
- **THEN** the semantic pass can reuse the completed result without repeating factory resolution or module-mode queries
- **AND** current rules still run for independent expressions, including a different use of the same imported name

#### Scenario: A declaration, installation or consumer changes

- **WHEN** the program, resolved package evidence or installed sources change, or a different project uses the same source text
- **THEN** the earlier proof cannot be used even at the same file offset or through the same public name
- **AND** a modified guard, an unavailable implementation and a repaired dependency produce the same diagnostics and coverage as fresh analysis in both discovery modes

#### Scenario: An unchanged lazy scope produces a new generation

- **WHEN** lazy admission or enrichment changes the registry generation without changing the source evidence
- **THEN** a verified element outcome can be reused for the original node
- **AND** ordinary generation checks still apply to all pending work, results and feature queries

#### Scenario: A later failure discards staged evidence

- **WHEN** a file finishes checking its element expression and a sibling, contextual check or final operation fails, is cancelled or is superseded before batch publication
- **THEN** the batch publishes no element proofs alongside its discarded results
- **AND** an independent retry on the same source evidence verifies the call again before any successful reuse

#### Scenario: A check is uncertain or interrupted

- **WHEN** either branch lacks complete evidence, an alternative requires a native type, or verification fails or is interrupted
- **THEN** no such result is shared across checks
- **AND** cancellation and supersession still reject the affected batch without sharing its pending work, checker objects or diagnostics
