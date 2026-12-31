# Spec Delta

## ADDED Requirements

### Requirement: Publish dependency names after ordinary discovery

The editor host SHALL keep document-scoped startup preload unchanged and schedule bounded dependency indexing after ordinary discovery for eligible active consumers. It MUST reject cancelled or obsolete results and bring affected consumers to the same settled diagnostics as shared analysis of the same inputs.

#### Scenario: An unused dependency is discovered after startup

- **WHEN** a restored document uses a tag from an unimported dependency and the first discovery commit is pending
- **THEN** startup preload remains limited to the accepted document scope and no extra project or hidden editor is opened
- **AND** while external evidence is pending, independently known suggestions remain available and no definitive absence is attributed to the pending lookup
- **AND** publication rechecks the affected document without requiring a keystroke

#### Scenario: The package changes under an unchanged consumer

- **WHEN** a manifest appears or disappears, an export redirects, a declaration or runtime registration changes, or an installation is replaced
- **THEN** affected names, routes and diagnostics are refreshed, including previously negative lookups
- **AND** a superseded request cannot restore old facts even if the package version and consumer text stayed the same

#### Scenario: Repeated requests and independent projects

- **WHEN** an unchanged consumer requests the same prefix repeatedly while another project changes
- **THEN** the host reuses valid results without repeating a package scan per request or resolving every possible import
- **AND** eviction or disconnection prevents publication from the retired project
