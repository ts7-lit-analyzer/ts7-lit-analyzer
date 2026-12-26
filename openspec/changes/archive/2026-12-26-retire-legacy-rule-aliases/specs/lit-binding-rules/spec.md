# Spec Delta

## MODIFIED Requirements

### Requirement: Shared project rule levels

The core `./project-settings` export SHALL expose `ruleLevel(id, input)` without a host mode. It SHALL validate the same levels as `ruleProfile` for known rule IDs. The validator SHALL unwrap at most one single-element array and reject unsupported values. Profile selection and validation of rule IDs SHALL remain shared and independent of retired switches.

#### Scenario: Project vocabulary

- **WHEN** a caller supplies a supported scalar or an array containing just that scalar
- **THEN** `false`, `0` and `"off"` resolve to `off`, `true`, `1`, `"on"`, `"warn"` and `"warning"` to `warn`, and `2` and `"error"` to `error`

#### Scenario: Host input cannot enable extra spellings

- **WHEN** the value is `"0"`, `"1"`, `"2"`, `"true"`, `"false"`, an array containing one such string, an empty or nested array, or an array with additional options
- **THEN** validation fails with the offending rule identified even if a JavaScript caller supplies an extra third argument
- **AND** an invalid profile yields no partially applied settings

#### Scenario: Retired Boolean settings

- **WHEN** an analyzer profile contains an own key named `skipCssChecks`, `skipMissingImports`, `skipUnknownTags`, `skipUnknownAttributes`, `skipUnknownProperties`, `skipUnknownSlots`, `skipTypeChecking` or `checkUnknownEvents`
- **THEN** validation reports the retired key and guides the caller to `rules` without deriving a level, exposing the supplied value or returning a partial profile
- **AND** the typed and runtime exports omit `ruleAliases` while `ruleIds` lists each built-in exactly once and only registered IDs are accepted in `rules`, including for callers of the packed subpath

#### Scenario: Equivalent explicit profile

- **WHEN** a team migrates a true skip switch to an explicit off level, all seven affected off levels for type checking, or a true event switch to a warning
- **THEN** the corresponding levels apply over the chosen profile without changing other rules
- **AND** omitting previously false keys and preserving existing explicit values leaves those decisions intact
