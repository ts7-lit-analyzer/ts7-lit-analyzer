# Spec Delta

## MODIFIED Requirements

### Requirement: Open project-file analysis boundary

The host SHALL request template analysis only for currently open project-owned source files. Closed project files MAY supply discovery and member semantics. Only an explicit local tag rename MAY inspect their template occurrences transiently. Closed files MUST NOT receive template results. Dependency sources, including `node_modules`, MUST NOT be analysis inputs even when open or explicitly requested. Dependency public APIs SHALL remain available to open consumers.

#### Scenario: Open project source

- **WHEN** a host requests analysis for a tracked open project source file
- **THEN** its Lit templates are extracted and analyzed in the current project and snapshot

#### Scenario: Closed project source

- **WHEN** a closed or never-opened project source would be inspected outside explicit local tag rename planning
- **THEN** no new template extraction or consumer template result is produced for that file, while its component and member semantics remain available to open consumers

#### Scenario: Opened dependency source

- **WHEN** a file in `node_modules` is opened or explicitly supplied for template analysis
- **THEN** the request is rejected without extracting its templates or producing diagnostics, completion, hover, or definition results inside the dependency

#### Scenario: Dependency semantics remain available

- **WHEN** an open project template binds a property declared by a closed project source or third-party dependency
- **THEN** the consumer template uses the current member semantics without analyzing the declaring file's render templates

#### Scenario: Imported non-root project source

- **WHEN** a host requests analysis for an open local source included in the project through an import but absent from the configured root-file list, including a source outside `currentDirectory` but inside the program's `rootDir`
- **THEN** its membership is established through the current TypeScript program before lazy scope expansion, while excluded, nonexistent, dependency, and unrelated external files are rejected

#### Scenario: Consistent full-project admission

- **WHEN** membership is checked before or after another lazy scope is analyzed
- **THEN** synchronous filtering, asynchronous validation, and direct extraction agree through the full current project, rejected requests leave scope unchanged, and the first lazy request reuses its validated snapshot

#### Scenario: Program-complete source admission

- **WHEN** membership is checked for an imported or triple-slash-referenced file before or after lazy initialization
- **THEN** an initialized program provides the same complete source set to synchronous and asynchronous queries, an uninitialized synchronous query reports unknown rather than false exclusion, and cold validation and extraction reuse one initial program without publishing rejected scope

#### Scenario: Cold lazy overlay invalidation

- **WHEN** an overlay is added, changed, or removed after cold lazy validation but before the first scope is published, including while asynchronous validation is still running
- **THEN** the committed change invalidates both the initial program and its source-file set, subsequent extraction and membership use the current overlay, a stale validation cannot republish its source-file set, and each unused initial snapshot is disposed once after its users finish

#### Scenario: Concurrent cold lazy scope ownership

- **WHEN** two requests race to publish the first lazy scope, or validation is still reading the initial program while scope construction begins
- **THEN** initial scope construction is serialized, an overlapping reader retains its own snapshot while the graph uses an independent snapshot when necessary, no request disposes another request's published snapshot, and subsequent extraction and update remain usable with each snapshot disposed once

#### Scenario: Cancelled cold lazy mutation

- **WHEN** a cold overlay addition, replacement, or removal is cancelled before commit, or asynchronous validation is cancelled before publishing its source-file set
- **THEN** the previous overlay and membership state remain observable, the operation rejects, and a later extraction uses the previous content without a stale cache publication

#### Scenario: Pending overlay before initial template extraction

- **WHEN** the first template extraction starts while a previously requested overlay change is pending
- **THEN** extraction and subsequent reads use the committed content and import membership, including configured virtual or filesystem content after removal

#### Scenario: Scope loses its only import

- **WHEN** replacing or removing an overlay makes a previously scoped file unreachable from the configured project
- **THEN** the session drops that file from scope, rejects analysis of the excluded file, and can analyze it again after an import restores membership

#### Scenario: Explicit discovery root remains excluded from template analysis

- **WHEN** a caller explicitly configures a dependency entrypoint for standalone discovery and then requests its templates
- **THEN** template extraction and analysis reject the dependency without losing its public component metadata

#### Scenario: Explicit tag rename includes closed uses

- **WHEN** a user explicitly plans a verified local tag rename from an eligible open source
- **THEN** core may temporarily extract matching markup references in closed, admitted project sources solely to establish the complete edit set
- **AND** preparation, automatic features and unrelated requests cannot use that permission
- **AND** success, rejection and cancellation leave every closed file outside the editor analysis scope, with no retained rename documents, published template result, rule checks, diagnostics or coverage changes and no change to the previously published analysis

## ADDED Requirements

### Requirement: Plan one local custom-element tag rename

Core SHALL prepare and plan a tag rename from an exact eligible occurrence in one configured project. The plan SHALL cover the unique supported registration, all matching global type-map properties and all supported Lit opening and closing names in that project. It SHALL be a deterministic, non-overlapping batch in original UTF-16 coordinates on one current snapshot and registry view. It MUST NOT write files or depend on diagnostic policy.

#### Scenario: A paired element spans several consumers

- **WHEN** a unique static global `customElements.define` call or top-level Lit `@customElement` registers a local class, and a user selects its literal or the static opening or closing tag in a recognized HTML template
- **THEN** preparation selects just the name, and a valid new tag replaces the registration literal contents and every corresponding opening and closing name including repetitions, nested templates and unopened project consumers
- **AND** the same source edits are produced independent of the starting occurrence, active rule levels and diagnostic suppression

#### Scenario: A global map is present

- **WHEN** one or more exact quoted property declarations on the project's global `HTMLElementTagNameMap` link the old tag to the same component class
- **THEN** their key contents participate in the same plan, including a supported local augmentation in another file, and a verified key in an eligible implementation source can itself identify the rename
- **AND** a missing map needs no insertion, a local unrelated interface with the same spelling is untouched and a conflicting or uneditable global entry invalidates the plan

#### Scenario: Exact ranges in markup

- **WHEN** an input includes CRLF, non-BMP text, repeated or nested elements, interpolations, comments, native SVG descendants and HTML inside a foreign object
- **THEN** core limits substitutions to exact name spans in HTML namespace, preserving delimiters, indentation, quote style, expression text and source order
- **AND** a comment, attribute, property, unrelated template, string, style, dynamic placeholder or similarly named tag cannot authorize a change

#### Scenario: No partial or speculative rename

- **WHEN** a relevant registration is missing, conflicting, scoped, shadowed, conditional, declaration-only, external or ambiguous, or the new name is invalid, reserved, unchanged or collides with an existing registration, global entry or supported element
- **THEN** core returns no edits
- **WHEN** a matching occurrence depends on recovery, an unmatched end, an escaped or substituted name without an exact editable origin, a missing project input or unverifiable ownership
- **THEN** no subset of the plan is returned, even if other occurrences are exact

#### Scenario: One verified project operation

- **WHEN** a rename is prepared or planned on an accepted project
- **THEN** ordinary queries incur no project-wide rename scan, preparation stays local to the request and its registration and type evidence, and full planning uses the existing program and recognition policy without per-occurrence public queries, file writes, rule runs or changes to the published diagnostic scope
- **AND** cancellation, failed reads, a superseded generation or disposal reject the whole result, and a later eligible request agrees with a fresh project after edits and restoration
