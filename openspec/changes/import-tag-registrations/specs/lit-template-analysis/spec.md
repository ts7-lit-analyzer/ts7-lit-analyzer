# Spec Delta

## ADDED Requirements

### Requirement: Prepare a registration import from current tag evidence

Core SHALL use the same consumer-specific tag lookup for completion and Quick Fix. It MUST prepare at most one side-effect import for the requested tag, with a verified specifier, evidence kind, original UTF-16 insertion range, text and revalidatable identity. Preparing an edit MUST leave ordinary name results, diagnostics, coverage and program membership unchanged.

#### Scenario: An unopened local component has two kinds of evidence

- **WHEN** a global tag map and a supported unconditional decorator identify the same class in an unopened project file
- **THEN** completion can use that registration before member enrichment and without enabling import diagnostics
- **AND** the type declaration contributes no second executable site and supplies no local import by itself

#### Scenario: Local registration lives apart from its class

- **WHEN** `src/views/page.ts` needs a registration in `src/elements/register.ts` for a class in `src/elements/card.ts` and the project's ESM resolution confirms the emitted path
- **THEN** the proposed import is `../elements/register.js` relative to the consumer
- **AND** both actions decline a self-import, an unsafe initialization cycle, a route crossing package ownership or a path resolving to a different file

#### Scenario: Conflicting execution evidence

- **WHEN** two distinct registrations compete even within one file, or the only site is scoped, conditional, deferred, shadowed or unsupported
- **THEN** neither action proposes an import and weaker evidence cannot bypass the conflict
- **AND** repeated observations of the same executable site and class count once

#### Scenario: An installed component is already in the program

- **WHEN** a different project file imports a component from an installed dependency and the requesting consumer lacks a path to its registration
- **THEN** both actions use the same public route from the declaring package as before program admission
- **AND** a private relative path into the installation, a sibling package shortcut and a third-party re-export are ineligible
- **AND** an intermediary loading the component internally does not veto the owner's route

#### Scenario: A registration is already reachable

- **WHEN** the consumer reaches the registration through a local module or a runtime entry of the declaring package, including an equivalent spelling
- **THEN** no import is planned, even if an incidental entry would itself be ineligible for insertion
- **AND** an erased type-only import alone does not establish runtime presence

#### Scenario: Resolve one selected tag against current inputs

- **WHEN** the selected opening tag is still a prefix or the full name is already present at the verified anchor
- **THEN** core prepares the optional import using consistent current consumer text, resolution, reachability and UTF-16 insertion coordinates without requiring prior acceptance
- **AND** an equivalent runtime import, an uncertain boundary or overlap with the tag replacement suppresses the edit

#### Scenario: The registration is the first runtime import

- **WHEN** TypeScript already treats the consumer as a module and confirms an ESM route without an existing value import
- **THEN** completion and an otherwise eligible Quick Fix MUST support the first side-effect import for local and package registrations
- **AND** they MUST preserve type-only imports and headers and withhold the edit for global scripts, CommonJS targets or an unverified mode

#### Scenario: An existing loader can select the confirmed package

- **WHEN** a selected external registration has a verified route and a visited module uses `import()` or `require()` with a literal, constant alias or union containing the provider or its subpath
- **THEN** core MUST withhold the eager import and preserve the opening-tag suggestion
- **AND** it MUST use the current TS7 snapshot for nonliteral arguments without expanding the program or querying types during listing

#### Scenario: A loader provides no matching literal

- **WHEN** the only dynamic argument is an unconstrained string or a choice of unrelated string literals
- **THEN** that argument alone MUST NOT block an otherwise eligible confirmed package import
- **AND** diagnostic coverage, local registrations, inferred map routes and reverse cycle checks retain their existing behavior

### Requirement: Authorize a registration edit for the requested action

Core SHALL distinguish an eligible opening-tag completion from a correction for a current, enabled, unsuppressed `no-missing-import`. Only the latter requires a matching finding and confirmed runtime registration. Unavailable import edits MUST preserve independent suggestions and corrections.

#### Scenario: Completion-only evidence

- **WHEN** a unique public runtime route is supported only by an explicit CEM definition or by eligible package-owned global tag map inference
- **THEN** completion can prepare the import with its evidence kind even with both name rules off
- **AND** neither case authorizes a Quick Fix or changes diagnostic classification
- **AND** a descriptive tag name, an unrelated ambient map, conflicting candidates or a known class-only route cannot authorize an import

#### Scenario: An explicit correction for an existing tag

- **WHEN** a requested range intersects a current missing-import finding for a confirmed registration with a unique safe route
- **THEN** the action identifies that finding and inserts only the import
- **AND** a stale, suppressed, disabled or unrelated finding cannot authorize it
- **AND** losing a public route can remove the action while preserving the diagnostic

#### Scenario: A safe insertion boundary

- **WHEN** a supported module contains a BOM, a header, directives, comments, type-only imports, non-BMP characters or CRLF
- **THEN** the edit inserts one correctly quoted side-effect import at a source-file boundary preserving existing text, directive scope, comment attachment and line endings
- **AND** if the boundary or module spelling is unsafe the import is withheld, with no partial correction
