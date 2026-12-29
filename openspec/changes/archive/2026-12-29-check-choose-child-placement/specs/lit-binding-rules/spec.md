# Spec Delta

## ADDED Requirements

### Requirement: Directive placement in selected child callbacks

Core SHALL apply existing directive placement policy to proven reachable Lit `choose` outcomes on the original child expression, respecting severity, suppression and independent findings.

#### Scenario: An element directive in a case or fallback

- **WHEN** a reachable inline case or fallback directly returns a verified element-only directive
- **THEN** the child receives one `no-invalid-directive-binding` on its original UTF-16 range and no opaque issue from the verified directive itself
- **AND** a later duplicate case or unreachable fallback contributes no finding and a clean template or omitted fallback remains valid

#### Scenario: Selection edits and policy

- **WHEN** a case edit changes the selected result or a placement diagnostic is disabled or suppressed
- **THEN** eager and lazy views agree with fresh analysis, retaining unrelated diagnostics and issues with their own ranges
