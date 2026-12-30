# Spec Delta

## MODIFIED Requirements

### Requirement: Conditional reference directives in element position

Core SHALL preserve direct Lit reference directive evidence in an element expression that chooses between a verified `ref` call and a Lit sentinel. It MUST verify the original alternatives using the captured project and snapshot. A sentinel alternative MUST identify the corresponding export of the same Lit installation. Matching a symbol name and declaration file alone is insufficient. It MUST NOT identify a call from its spelling or return type alone.

#### Scenario: Either arm can install the reference

- **WHEN** a conditional element binding selects between a direct non-spread Lit `ref` call with a verified declaration, wrapper and backing class and `nothing` or `noChange` in either order, including imported aliases and parentheses
- **THEN** both alternatives are supported without a placement finding or incomplete coverage in either discovery mode

#### Scenario: The proof cannot explain the entire conditional

- **WHEN** a call of unrelated origin returns the same wrapper, the second value is itself opaque, the checker loses a type or an incompatible value falls outside the verified forms
- **THEN** the existing type and coverage checks remain in effect on the original expression range
- **AND** unrelated diagnostics and their rule settings remain independent

#### Scenario: Alternatives must have individual evidence

- **WHEN** the other arm can produce either the same wrapper or a sentinel, a spread supplies the arguments, or a call only borrows the wrapper type
- **THEN** the opaque alternative retains its unsupported coverage issue
- **AND** a widened symbol or copied sentinel cannot prove a reference and sentinel pair
- **AND** an unknown result retains missing type coverage, while a changed declaration returning a number retains the type error on the conditional

#### Scenario: An empty wrapper absorbs the other type

- **WHEN** a boolean of unknown truth value selects a verified reference or a single non-union numeric value and TypeScript reduces the expression to the reference wrapper
- **THEN** the original conditional receives one incompatible element diagnostic and no unsupported issue
- **AND** a narrowed condition cannot introduce a new failure on an unreachable value

#### Scenario: Another unique symbol has the same name in the same file

- **WHEN** an element expression chooses between a verified Lit `ref` and a distinct unique symbol named `nothing` or `noChange` from a nested namespace in the same Lit declaration file and the wrapper absorbs the alternative
- **THEN** the conditional retains one `unsupported-lit-binding-value` on its full expression range in both discovery modes, without a new incompatibility finding
- **AND** an alias of the actual module export remains supported in either arm
- **AND** changing which symbol an alias denotes and restoring it produces the same results as a fresh analysis

#### Scenario: An export alias and a type annotation carry different evidence

- **WHEN** a named import, a genuine namespace (including a string literal key), a re-export or an immutable value alias supplies the original sentinel, including a local declaration with a separate export list
- **THEN** the conditional supports the original value
- **AND** a type-only export, a borrowed module type, a type assertion or a declaration with only a `typeof` annotation for the genuine or nested symbol cannot establish that value

#### Scenario: The syntax imports only a type

- **WHEN** a conditional reference alternative reads a type-only named or namespace import, or a name made available only by a type-only re-export, including a star re-export
- **THEN** the checker may expose the genuine unique symbol but the reference proof cannot treat the import as a runtime value
- **AND** an absorbed alternative retains unsupported coverage, while a missing type retains unavailable coverage and TypeScript diagnostics remain independent
- **AND** a real value import of the same symbol through the same module remains supported

#### Scenario: Two declaration modules participate in the same installation

- **WHEN** the current program contains both `lit-html.d.ts` and `index.d.ts` beside the verified reference directive
- **THEN** the public `lit-html.d.ts` export identifies the sentinel even if it is re-exported from the sibling module
- **AND** a different unique symbol independently exported by the sibling cannot supply the same evidence
- **AND** if the installation supplies only `index.d.ts` in the program, its verified export remains eligible

#### Scenario: An element conditional is checked through a helper

- **WHEN** a verified `guard` callback or a supported `ifDefined` argument supplies the same conditional to the element part
- **THEN** genuine sentinel alternatives retain their semantics
- **AND** a lookalike absorbed by the wrapper leaves unsupported coverage on the original outer expression
- **AND** independent outcomes of an explicit union remain subject to ordinary analysis
