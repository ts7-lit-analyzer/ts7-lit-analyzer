# Spec Delta

## MODIFIED Requirements

### Requirement: Source-aware markup feature results

Core SHALL return serializable completion, hover and definition data for supported HTML positions. It SHALL preserve property-only entry points, use the same current binding evidence as diagnostics, admit eligible documentation and exclude editor APIs. Only initial documentation may use provisional names. Opening tag completion MAY include indexed dependency names without a binding. Each result SHALL carry its original UTF-16 range and respect cancellation and final view validation.

#### Scenario: An unfinished name has surrounding markup

- **WHEN** completion is requested at a partial tag or binding in an unfinished start tag with CRLF, escaped text, astral characters and adjacent expressions
- **THEN** each item supplies its kind, label, insert text and exact replacement range, excluding the existing modifier and surrounding delimiters
- **AND** accepting the item preserves the original raw text outside that range, including any expression and closing quote

#### Scenario: Unsafe or unrelated position

- **WHEN** the cursor is in a comment, CSS, an interpolation, uncertain static markup or a token that cannot be mapped safely
- **THEN** the feature supplies no speculative replacement or target
- **AND** an independently recognized nested document still works and cancellation or supersession rejects even a cached or empty answer

#### Scenario: A retained description supplements a verified binding or tag

- **WHEN** a verified binding or tag has no description and the manifest supplies prose for the same uniquely identified declaration
- **THEN** the ordinary query can present that prose without changing the target, type, effective spelling or applicable rules
- **AND** a documented event has one choice for the component class selected for the element independently of the unknown-event rule level, and every eligible prepared query agrees with the settled list on that generation

#### Scenario: An accepted documentation response races with a manifest change

- **WHEN** a completion or hover includes manifest documentation and its artifact changes before delivery
- **THEN** the stale description and names are withheld whether the response comes from prepared or accepted results
- **AND** verified results can be delivered using the same semantic snapshot

#### Scenario: A barrel component has only been indexed

- **WHEN** a tag hover requests a documented component whose barrel association has yet to be verified
- **THEN** the query may obtain evidence for that component without enriching unrelated tags
- **AND** the first hover can show prose from the matching manifest class
- **AND** tag completion can list the indexed name while its optional description awaits that evidence

#### Scenario: An indexed name precedes its first import

- **WHEN** a user completes `<ui-` after an astral character and a CRLF in a recognized HTML template
- **THEN** the current list includes both the imported icon and the external button with the exact original replacement range
- **AND** disabling both name rules does not change the choices or trigger member enrichment
- **AND** dependency names cannot authorize markup edits in SVG, expressions or comments

## ADDED Requirements

### Requirement: Describe the source and eligibility of a tag suggestion

Core SHALL distinguish public routes supported by registration evidence, explicit CEM definitions and completion-only inference from a package-owned global `HTMLElementTagNameMap`. It MUST keep ordinary name suggestions available independently of route eligibility. Every actionable result MUST identify one eligible route across all providers and evidence kinds. These results MUST NOT include executable commands or apply import edits.

#### Scenario: Two public registration paths compete

- **WHEN** two eligible public component entries compete, even with different evidence strengths
- **THEN** the name stays available but no route is selected
- **AND** removing one path leaves the remaining eligible route available after refresh

#### Scenario: Only types describe a unique public entry

- **WHEN** a package without a manifest has a global map that links the tag to one class, all alternatives are accounted for and exactly one public runtime entry corresponds to that class from the consumer
- **THEN** without contrary evidence the result identifies the specifier as inferred from types even when the JS implementation is unrecognized
- **AND** the inference establishes neither registration nor eligibility for a diagnostic Quick Fix

#### Scenario: A stronger route or a conflict is known

- **WHEN** a public entry unconditionally registers the class separately from the module exporting it
- **THEN** the registration path takes precedence over inference from the class
- **AND** a private bootstrap, conditional or deferred site, known class-only path, unrelated ambient map, type-only target, two applicable subpaths or conflicting installation cannot be bypassed by inferring an import

#### Scenario: Explicit definition versus descriptive metadata

- **WHEN** an applicable CEM explicitly defines the element and a unique public runtime path reaches that definition without conflict
- **THEN** completion can identify that route as manifest-backed
- **AND** a plain CEM `tagName` alone supplies only the name and origin

#### Scenario: A proposed import may be redundant

- **WHEN** an equivalent runtime entry is already loaded in the consumer through the declaring package or the consumer has an unresolved import of that package
- **THEN** the result distinguishes presence from uncertainty and supplies no actionable import in either case
- **AND** a type-only import alone does not count as a loaded entry

#### Scenario: An incidental registration is reachable

- **WHEN** several entries load a registration but only one exports the registered class
- **THEN** the exporting entry qualifies alongside any direct registration or explicit CEM definition entry
- **AND** a side-effect-only barrel cannot qualify without its own explicit CEM definition
- **AND** incidental imports remain valid evidence of existing registration

#### Scenario: The consumer imports a utility from another dependency

- **WHEN** an unrelated dependency has an incomplete runtime graph and a unique component route has registration or explicit CEM evidence
- **THEN** the unrelated uncertainty alone does not prevent route selection
- **AND** diagnostic reachability and map-only inference retain their complete graph requirements

#### Scenario: Another package imports the component internally

- **WHEN** the consumer imports a different package whose implementation imports or re-exports the component
- **THEN** only the declaring package may supply a registration-backed or manifest-backed import
- **AND** the intermediary's internal imports do not veto the owner's route for completion or Quick Fix
- **AND** a consumer import from the owner that already loads the registration still blocks a duplicate
