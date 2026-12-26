# Spec Delta

## ADDED Requirements

### Requirement: Child helper evidence preserves rule ownership

Core SHALL apply existing child renderability, directive placement and incompatible-value checks to proven child outcomes of built-in rendering helpers. It SHALL preserve the original part's UTF-16 range and keep independent findings and uncertain alternatives visible. Resolving a helper MUST NOT turn an unproven placement or an opaque value into a type violation.

#### Scenario: Helper results and independent errors

- **WHEN** the four renderable examples appear beside a valid array and an incompatible numeric write to an input's string property
- **THEN** the property retains one `no-incompatible-type-binding` on its original name and the supported children contribute no issue
- **AND** disabling the type rule leaves no substitute diagnostic

#### Scenario: Nested evidence preserves precedence

- **WHEN** a verified helper passes an element-only directive into a child or carries a known incompatible directive payload
- **THEN** the existing placement or type rule owns its finding on the original child range, with placement taking precedence for the same invalid directive
- **AND** disabling the responsible rule cannot relabel its error, and an independent uncertain alternative cannot erase a proven failure

#### Scenario: A changed helper input loses then recovers evidence

- **WHEN** the original direct calls are checked and a callback, wrapped value or fulfillment changes from a proven child to an unknown value and back
- **THEN** the current coverage appears and clears on the correct original range in the editor and analyzer
- **AND** for equivalent saved files the CLI reports the same coverage count and applies the configured incomplete exit policy
