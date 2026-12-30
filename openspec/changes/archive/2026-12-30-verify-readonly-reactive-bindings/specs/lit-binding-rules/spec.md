# Spec Delta

## ADDED Requirements

### Requirement: Reactive attribute evidence without a writable member

For a confirmed reactive mapping, core SHALL require an independently verified writable member before treating conversion as evidence of assignment. It MUST NOT infer writability or substitute a getter result from the fact that a converter exists.

#### Scenario: Readonly field and getter-only accessor

- **WHEN** a readonly numeric field or a getter without a setter has a verified Number conversion and receives both a direct property binding and an ordinary attribute containing either `"2"` or `"bad"`
- **THEN** the direct write retains `binding-type-unavailable` and the ordinary attribute retains `attribute-conversion-unavailable`
- **AND** the confirmed name remains available for lookup without an invented incompatible write or a writable property suggestion

#### Scenario: Verified setter and independent controls

- **WHEN** a verified numeric setter reads as a string and the source or declaration-backed installation supplies Number conversion for an alias
- **THEN** the direct numeric write and numeric text succeed, and malformed numeric text and a direct string write fail independently
- **AND** a readonly array accepted by a writable field still passes the property check, a custom inbound converter stays incomplete and a disabled attribute supplies no mapping

#### Scenario: An unrelated error remains visible

- **WHEN** a consumer adds an incompatible write to an ordinary writable field alongside incomplete readonly bindings
- **THEN** that error remains visible on its binding name and determines a failing CLI exit status
- **AND** removing that write leaves incomplete coverage visible on request with exit zero by default and exit one under `--fail-on-incomplete`

#### Scenario: An inbound declaration check uses the setter

- **WHEN** a property decorator or a static map supplies Number or String conversion on an own accessor reading string and accepting number
- **THEN** `no-incompatible-property-type` accepts Number and flags String on its original token in either source order, with or without a same-name static member
- **AND** the decorated instance declaration supplies its own visibility and name location, and a missing public setter cannot establish an inbound mismatch from the getter

#### Scenario: Only declarations are installed

- **WHEN** a tag remains registered through `HTMLElementTagNameMap` in the installed `.d.ts` but its JavaScript and other framework metadata are absent
- **THEN** the analyzer preserves an independently provable incompatible direct write to the writable field without inventing an attribute alias or converter for the setter

#### Scenario: Saved readonly bindings in the editor

- **WHEN** an Extension Development Host opens the saved fixture with the two incomplete size bindings and an incompatible write to count
- **THEN** only the count error appears in Problems at the CLI location, and Output reports the two incomplete reasons
- **AND** deleting that error and saving clears Problems while the readonly bindings remain incomplete
