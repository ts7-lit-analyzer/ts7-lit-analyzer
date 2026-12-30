# Spec Delta

## ADDED Requirements

### Requirement: Placement of stored Lit map results

Core SHALL apply the existing map placement and string compatibility rules at every verified use of a local map result. It MUST preserve unrelated diagnostics and respect rule suppression.

#### Scenario: Distinct uses of the same stored result

- **WHEN** a verified stored class map appears on a native class attribute, a class attribute backed by an incompatible numeric target and a title attribute
- **THEN** the first use passes, the second reports one `no-incompatible-type-binding` and the third reports one `no-invalid-directive-binding`, each at the original name
- **AND** muting placement removes only that finding, no stored use creates a direct-call correction and the CLI retains its normal incomplete and exit policies
