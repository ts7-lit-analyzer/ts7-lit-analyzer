# Spec Delta

## ADDED Requirements

### Requirement: Checking documented HTML values

Core SHALL apply the existing ordinary serialization, presence, removal and boolean toggle policies to verified standalone HTML contracts. For a finite string target the checker MUST accept every possible serialized source alternative against at least one target literal. Unsupported conversions or unresolved sources SHALL retain incomplete coverage when required evidence is missing.

#### Scenario: Literal membership and constrained values

- **WHEN** `position` accepts `'top' | 'bottom'`
- **THEN** static `top`, a conditional choosing either allowed value, the full allowed union and a chained generic constraint restricted to those alternatives pass
- **AND** static `sideways`, a mixed union or constraint including it, and broad `string` each yield one `no-incompatible-type-binding`
- **AND** a single literal target accepts only that literal while a `string` contract accepts arbitrary text

#### Scenario: Presence, toggle and serialization

- **WHEN** `inline` is documented as boolean
- **THEN** bare presence, empty text and a nullable boolean toggle pass, `inline="false"` yields `no-boolean-in-attribute-binding` and a string expression in `?inline` yields `no-incompatible-type-binding`
- **AND** a toggle on a documented string yields only `no-invalid-boolean-binding`
- **AND** ordinary complex and nullable inputs retain their rule precedence and definite Lit removal supplies no value to compare

#### Scenario: Partially known input

- **WHEN** a documented finite attribute receives a union of a disallowed literal and an opaque directive result
- **THEN** the incompatible literal produces one incompatibility and the opaque outcome keeps its own incomplete issue
- **AND** disabling the incompatibility rule leaves the incomplete issue alone, while an entirely unresolved input supplies no speculative error

#### Scenario: Host and policy agreement

- **WHEN** CLI and editor check these bindings with the same settings
- **THEN** file, rule identifiers, severity, messages and original UTF-16 name ranges agree, excluding any toggle prefix, and fully checked bindings carry no incomplete issue
- **AND** disabling the responsible rule suppresses its diagnostic without relabeling the failure, producing incomplete coverage or removing independent findings
