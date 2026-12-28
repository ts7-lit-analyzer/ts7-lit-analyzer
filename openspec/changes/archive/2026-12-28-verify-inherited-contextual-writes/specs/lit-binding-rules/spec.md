## ADDED Requirements

### Requirement: Fresh property writes on derived elements

For an otherwise eligible fresh literal on a non-generic derived element, core SHALL apply the existing contextual assignment check to a verified inherited field or setter. Only a proven successful assignment MAY clear the original mismatch.

#### Scenario: Inherited options and mixin declarations

- **WHEN** a base class provides an optional options field with events restricted to click or view
- **THEN** an inline object containing a click array passes while a typo and a stored widened object each report one incompatibility on the original property name
- **AND** the same distinction holds for a class in a declaration file

#### Scenario: Generic factory with a concrete write surface

- **WHEN** a mapped component extends the result of a generic factory returning `T & (new (...args: any[]) => OptionsSurface)` and the non-generic declared class `OptionsSurface` supplies the annotated options field
- **THEN** eager and lazy analysis agree with direct strict TS7 assignments through the mapped component for a fresh valid object, a typo and a stored widened object
- **AND** only the valid object passes, with either setting of exactOptionalPropertyTypes

#### Scenario: Effective write type

- **WHEN** an inherited setter accepts an array of literal names and its getter returns a different type
- **THEN** the setter parameter determines contextual acceptance and a rejected literal retains its mismatch
- **AND** a derived override cannot borrow a broader base annotation

#### Scenario: Preserve the fast path

- **WHEN** inherited writes succeed ordinarily, use named values, or have disabled or suppressed diagnostics
- **THEN** those writes do not request contextual projection
