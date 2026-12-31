# lit-template-analysis Specification

## Purpose

Provides host-independent Lit template extraction, source mapping, focused expression-only binding diagnostics, and host-neutral property feature results using registry metadata and real TypeScript 7 semantics from one project and snapshot.

## Requirements

### Requirement: Host-safe tagged-template records

The analyzer SHALL extract tagged templates from a requested project source file into serializable records containing project/snapshot identity, raw and cooked static segments, expression source ranges, and tag references. Records MUST NOT contain live TypeScript handles or require a second TypeScript parser.

#### Scenario: Static and interpolated templates

- **WHEN** a requested file contains static and interpolated tagged templates
- **THEN** their static segments, expression ranges, tag references, and snapshot identity are returned without executing source code

#### Scenario: No live compiler objects

- **WHEN** extracted template records are serialized to JSON and parsed back
- **THEN** all fields survive without TypeScript AST, symbol, checker, program, or snapshot objects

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

### Requirement: Canonical Lit template identity

Unless explicitly configured, Lit HTML templates SHALL be recognized by resolving the tag symbol to the canonical `html` declaration from `lit-html` or its static wrapper from `lit-html/static.js`, including direct imports, renamed imports, namespace accesses, and re-export chains. A matching local name alone MUST NOT identify a Lit template. Static values MUST NOT be executed. Only proven static element names may be substituted.

#### Scenario: Renamed direct import

- **WHEN** a source imports `html` from `lit` as `h` and uses `` h`<counter-element></counter-element>` ``
- **THEN** the template is recognized through its resolved canonical tag identity

#### Scenario: Namespace and re-export access

- **WHEN** a source uses a namespace-accessed `html` export or imports `html` through one or more renamed re-exports
- **THEN** the template resolves to the same canonical Lit tag identity

#### Scenario: Unrelated local html function

- **WHEN** a source declares an unrelated local function named `html` and uses it as a template tag without an explicit match
- **THEN** the tagged template is not classified as Lit HTML

#### Scenario: Static tag without static substitutions

- **WHEN** a source imports `html` from `lit-html/static.js` or `lit/static-html.js` and all interpolations are proven to be ordinary dynamic values
- **THEN** the tagged template is recognized and supported expression-only bindings are analyzed normally

#### Scenario: Static value may affect markup

- **WHEN** a static Lit template contains `unsafeStatic`, a `literal` outside the supported element-name case or another possible `StaticValue` without a proven element name
- **THEN** the unproven value stays opaque and affected semantic regions are marked incomplete

#### Scenario: Static value changes dependent markup

- **WHEN** an uncertain static expression can change comment, raw-text, or element boundaries around a supported binding
- **THEN** semantic verdicts are suppressed throughout that template document, while independently extracted nested Lit templates remain analyzable

### Requirement: Explicit template language selection

The core SHALL accept optional lists of exact, case-sensitive simple and dotted tag names for HTML, CSS and SCSS. An explicit match SHALL select the language before canonical discovery. Unmatched tags SHALL retain automatic recognition. The same spelling configured for more than one language MUST be rejected before analysis.

#### Scenario: Explicit wrapper or namespace

- **WHEN** a caller configures `view` for HTML and `theme.sheet` for CSS
- **THEN** those uses produce the chosen documents even without Lit symbol evidence
- **AND** `View`, `other.view`, `sheet` and unrelated local `html` and `css` remain unrecognized unless independently matched

#### Scenario: Explicit choice overrides the import

- **WHEN** the local name of an imported Lit HTML tag is configured for CSS
- **THEN** it produces only a CSS document and no HTML binding verdicts
- **AND** other aliases still follow their canonical symbols and an HTML selection for canonical static HTML retains its static safety checks

#### Scenario: Conflicting options or separate sessions

- **WHEN** a spelling appears in more than one list in one session
- **THEN** session creation fails with an actionable configuration error
- **AND** independent sessions with different valid choices never share a conflicting interpretation

### Requirement: Virtual HTML and expression identity

Each recognized HTML template SHALL produce virtual HTML in which every interpolation has a collision-resistant identity linked to its original expression range. Property names and their source ranges SHALL retain original casing, and nested Lit templates SHALL remain independently analyzable.

#### Scenario: Multiple interpolations

- **WHEN** a template contains several interpolations in supported markup positions
- **THEN** each virtual marker maps to the correct expression by index and source range without duplicate or shifted identities

#### Scenario: Case-sensitive property binding

- **WHEN** a template contains `.itemCount=${value}`
- **THEN** the property part retains the name `itemCount` and the exact original name range

#### Scenario: Nested Lit template

- **WHEN** an outer Lit template interpolation contains another Lit template
- **THEN** the outer document treats it as an expression and the nested template has its own virtual document and mappings

### Requirement: CSS documents and style regions

The core SHALL expose immutable, host-safe CSS documents for canonical Lit `css` tags, explicitly configured CSS and SCSS tags and reliably delimited HTML `style` bodies. Each document SHALL retain file identity, original source extent, virtual text, issues and bidirectional UTF-16 mappings. Template expressions SHALL remain opaque. CSS content MUST NOT produce HTML binding verdicts.

#### Scenario: CSS identity and substitutions

- **WHEN** an import, rename, namespace access or re-export resolves to Lit's canonical CSS tag
- **THEN** the document preserves cooked CSS and separate source identities for adjacent, multiline, percentage, property-name and value interpolations
- **AND** a nested tagged template is independently available without evaluating its enclosing expression or claiming that Lit accepts its runtime value

#### Scenario: Delimited style bodies

- **WHEN** HTML includes multiple closed `<style>` elements, including a nested element, mixed-case delimiters, attributes and a false `</stylex>` suffix
- **THEN** each supported CSS body excludes its tags, maps to the original source through the enclosing HTML document and retains its own interpolation offsets
- **AND** subsequent HTML bindings retain their case and ranges

#### Scenario: Excluded and incomplete regions

- **WHEN** style-like text occurs in a comment, script, textarea or attribute, including `style="..."`, or an element declares a non-CSS style language
- **THEN** it contributes no CSS region

#### Scenario: An incomplete region stays read-only

- **WHEN** a style boundary is missing or uncertain or a cooked segment is unavailable
- **THEN** analysis reports the uncertainty, preserves reliable independent documents and offers no edits through the uncertain region

#### Scenario: An explicitly configured SCSS tag

- **WHEN** an exact `scssTemplateTags` name selects a template
- **THEN** the document uses SCSS and preserves the same map and opacity rules as CSS
- **AND** overlapping explicit HTML, CSS and SCSS assignments are rejected

### Requirement: Bidirectional UTF-16 source mapping

Virtual-document and TypeScript source positions SHALL be related by explicit mappings measured in UTF-16 code units. Mappings SHALL account for raw/cooked differences, escapes, CRLF, Unicode, and interpolation markers rather than assuming a constant offset.

#### Scenario: Escapes and CRLF

- **WHEN** static template text contains escape sequences and CRLF line endings
- **THEN** forward and reverse mappings identify the correct source or enclosing raw range without byte-based or constant-offset conversion

#### Scenario: Unicode source ranges

- **WHEN** static text before a property binding contains non-BMP Unicode characters or escaped UTF-16 surrogates
- **THEN** the property name and expression ranges remain exact in UTF-16 source coordinates

#### Scenario: Escaped property name

- **WHEN** a cooked property name contains an escape such as `.\u0063ount`
- **THEN** the binding retains the decoded name and an enclosing raw source range rather than silently losing semantic evidence

#### Scenario: Position inside an interpolation

- **WHEN** a virtual position belongs to an interpolation marker
- **THEN** the mapping identifies its original `${...}` extent and the nested expression range

### Requirement: Tolerant expression-only binding extraction

The analyzer SHALL identify elements and expression-only property, boolean-attribute, and event-listener bindings with exact name and expression ranges. Incomplete markup MUST NOT crash analysis or invent a successful semantic result. Ordinary attributes, child and element parts SHALL retain the structure and original spans needed for supported rules. Unsupported shapes MUST NOT receive speculative verdicts.

#### Scenario: Expression-only property binding

- **WHEN** a template contains `<counter-element .count=${'bad'}></counter-element>`
- **THEN** a property part identifies element `counter-element`, property `count`, and the `'bad'` expression range

#### Scenario: Boolean and event bindings

- **WHEN** a template contains `?active=${value}` or `@change=${handler}`
- **THEN** the corresponding binding retains its exact name range excluding the modifier and its single expression range

#### Scenario: Incomplete markup

- **WHEN** a template has an unfinished start tag, attribute, value, or closing tag
- **THEN** extraction returns all reliably identified records and marks uncertain semantic regions incomplete instead of throwing

#### Scenario: Mixed or unsupported value

- **WHEN** a supported binding combines static text and expressions, or a template uses an ordinary attribute, child, or element binding
- **THEN** reliable structure, static text and interpolation order remain available for applicable rules, and unsupported mixed property, event or boolean values receive no fabricated assignment or callability verdict

#### Scenario: Unquoted expression before self-closing tag end

- **WHEN** a template contains an expression-only binding such as `<input @input=${handler}/>`
- **THEN** virtual marker preparation separates the expression from `/>` without shifting source ranges, and the binding remains expression-only

#### Scenario: RCDATA and RAWTEXT closing tags

- **WHEN** a template closes and then reopens markup after `textarea`, `title`, `style`, or `script`, including mixed casing, whitespace, expressions, or a false closing suffix
- **THEN** lexical state leaves text mode only for an exact case-insensitive closing tag, resumes bindings and completion after it, and rejects false suffixes without rescanning the candidate

#### Scenario: Interrupted raw-text closing candidate

- **WHEN** another `<` interrupts a possible RCDATA/RAWTEXT closing tag, a matched name is followed by `/` or non-HTML whitespace, or `/` begins an unquoted attribute value
- **THEN** the interrupting `<` is reconsidered as the next candidate in the same linear pass, only HTML whitespace, `/`, or `>` accept the matched closing name, and the slash-valued attribute does not make its element self-closing

#### Scenario: Nearest child owner

- **WHEN** nested elements contain a child expression, including after a closed sibling or void element
- **THEN** its structural record identifies the nearest containing element rather than an outer ancestor or a closed sibling

#### Scenario: HTML lexical context

- **WHEN** expressions or feature positions occur after quoted `>`, inside comments or declarations, in RCDATA/RAWTEXT, in ordinary text containing `<`, or in unfinished start tags with existing attributes
- **THEN** marker preparation, fallback recovery, and completion use one-pass lexical state, complete comment/doctype delimiters, parse5 tag casing, and same-tag attribute evidence rather than treating those characters as tag boundaries or rescanning the whole prefix

### Requirement: Local checker-backed binding diagnostics

Property and boolean checks SHALL use real types in one project and snapshot. Events SHALL check callability or a callable `handleEvent`. Core rules SHALL preserve `no-incompatible-type-binding` for property and boolean source mismatches and ordinary incompatible element values and `no-noncallable-event-binding` for non-callable listeners. Invalid toggle targets SHALL use `no-invalid-boolean-binding`. Display text, synthetic nodes and approximations MUST NOT replace checker types.

#### Scenario: Incompatible property expression

- **WHEN** `counter-element.count` has type `number` and a template binds `.count=${'bad'}`
- **THEN** the result contains `no-incompatible-type-binding` with source and target type text and the exact `count` source range excluding the dot

#### Scenario: Compatible property expression

- **WHEN** the same member is bound to an expression of type `number`
- **THEN** no incompatible-type diagnostic is emitted

#### Scenario: Asymmetric accessor write type

- **WHEN** a property has different getter and setter types
- **THEN** property assignability and hover over the property binding use the verified setter parameter type from the current checker snapshot

#### Scenario: Generic or readonly write target is unavailable

- **WHEN** a setter requires instance-generic substitution that the public TS7 API cannot provide, or a property is getter-only or `readonly`
- **THEN** analysis reports an unavailable write target instead of approximate substitution or a successful assignment check

#### Scenario: Unsupported Lit runtime value

- **WHEN** a binding receives a canonical `DirectiveResult` with unknown behavior, including a union or type-parameter constraint containing one
- **THEN** the core checks each proven part outcome and reports unresolved outcomes as incomplete, without comparing directive wrappers or sentinels as ordinary values

#### Scenario: Erroneous event member type

- **WHEN** an event listener object has an erroneous `handleEvent` type
- **THEN** analysis reports incomplete semantics rather than treating the error type as explicit `any`

#### Scenario: Shared constraints are not cycles

- **WHEN** sibling union or intersection branches share a type-parameter constraint
- **THEN** each branch is classified independently without reporting a false cycle, while a genuine recursive constraint remains incomplete and directive outcomes are checked only where proven

#### Scenario: Unsaved member type change

- **WHEN** an overlay changes `count` from `number` to `string`
- **THEN** successor analysis accepts the string expression and previous-snapshot analysis retains its original result

#### Scenario: Boolean binding policy

- **WHEN** an expression-only `?active=${value}` binding is checked against a known component member
- **THEN** the local check preserves the legacy `boolean | null | undefined` source policy and boolean target requirement, while documentation identifies this as stricter than Lit's truthiness-based runtime

#### Scenario: Callable event listener

- **WHEN** an event expression is a function or an object with a callable `handleEvent`
- **THEN** no `no-noncallable-event-binding` diagnostic is emitted

#### Scenario: Non-callable event listener

- **WHEN** an expression-only event binding resolves to a number or another value without callability or a callable `handleEvent`
- **THEN** the result contains `no-noncallable-event-binding` at the exact event-name range excluding `@`

### Requirement: Explicit template-analysis incompleteness

Unknown targets after component and DOM resolution, unavailable expression types, incomplete member semantics, and unsupported binding shapes MUST NOT be presented as successful assignability checks. They SHALL produce explicit analysis issues or absent semantic results without fabricating incompatible-type diagnostics.

#### Scenario: Unknown component

- **WHEN** a property binding names a tag absent from both the current registry and the project's native HTML targets
- **THEN** analysis reports that semantic checking is unavailable and emits no incompatible-type diagnostic

#### Scenario: Unavailable expression type

- **WHEN** the checker cannot supply a usable expression type from the current snapshot and the binding lacks independent proof of a no-change element outcome
- **THEN** analysis records an issue and does not substitute `any` or a display-text type

#### Scenario: Independent element outcome without an assignability query

- **WHEN** only the inline import of an installed factory's result wrapper is unresolved and the initial no-change outcome for this element part has independent proof
- **THEN** analysis records that outcome without a successful assignability check or a replacement type
- **AND** an unresolved effective update, original TypeScript diagnostics and an independent incompatible alternative remain visible

#### Scenario: Explicit any

- **WHEN** the checker resolves an explicitly declared `any` source or target type
- **THEN** its checker-provided assignability result is preserved rather than misclassified as an extraction failure

#### Scenario: Unavailable eager member type

- **WHEN** an eager registry record contains a member whose checker type is an error or otherwise unusable
- **THEN** only bindings to that member report unavailable semantics, while valid sibling members remain checkable and hover does not display the erroneous type as verified

### Requirement: Host-neutral property feature DTOs

The analyzer SHALL provide serializable property completion, hover, and definition DTOs from registry metadata and current checker semantics, with UTF-16 source ranges and canonical member declaration evidence. Core MUST NOT import VS Code or LSP APIs, register providers, or publish results to a host.

#### Scenario: Property completion

- **WHEN** completion is requested after a dot within a known component's start tag, including an unfinished start tag
- **THEN** available component properties are returned with their names and documentation without duplicating an existing property binding on that same element

#### Scenario: Completion position and element isolation

- **WHEN** another element or template has the same tag and an existing property, or the requested position is inside an ordinary attribute value rather than a property-name suffix
- **THEN** the other element's binding does not hide candidates and no property completion is returned for the unrelated position

#### Scenario: Completion excluded by static uncertainty

- **WHEN** completion is requested in a document whose markup is uncertain because of a static substitution
- **THEN** that document is skipped without hiding completion in independently extracted nested or ordinary templates

#### Scenario: Feature on a diagnostic-ineligible property

- **WHEN** lazy hover or definition targets a collected property name on a mixed binding
- **THEN** the required component is enriched and the feature result uses current member semantics even though type diagnostics remain unsupported

#### Scenario: Property hover

- **WHEN** hover is requested on a collected property name
- **THEN** the result contains the current write type when available, otherwise the available read type, documentation when present, and the property-name source range
- **AND** the property-specific and markup APIs agree about the selected type and identify a confirmed read-only property independently of the displayed type

#### Scenario: Property definition

- **WHEN** definition is requested on a collected property name
- **THEN** the result links the original property-name range to the canonical member declaration evidence, including inherited declarations

#### Scenario: Unknown property feature target

- **WHEN** a feature is requested where no component member can be resolved, or its binding belongs to a markup region made unknown by static uncertainty
- **THEN** the corresponding result is absent rather than a fabricated target or type

#### Scenario: Host delivery remains separate

- **WHEN** core returns diagnostics or property feature DTOs
- **THEN** the caller receives host-neutral data without CLI formatting, VS Code provider registration, LSP messages, or native-preview transport claims

### Requirement: Snapshot-scoped template operations

Template operations SHALL accept cancellation and use semantic references from only the current project and snapshot. Cancelled or superseded operations MUST NOT publish results or reuse stale semantic handles. Immutable parsed documents MAY cross snapshot boundaries only when their extraction records and source ranges are unchanged; semantic checks always use the current snapshot.

#### Scenario: Cancelled analysis

- **WHEN** analysis is cancelled before or during checker work
- **THEN** the operation rejects without publishing a result or committing a new current analysis state

#### Scenario: Cross-snapshot semantic input

- **WHEN** an operation receives a semantic reference from another project or snapshot
- **THEN** the reference is rejected instead of being combined with current template or member data

#### Scenario: Expression handle cannot follow a member successor

- **WHEN** an expression and a collected member shared a checker type in an earlier snapshot and that member receives a successor transition
- **THEN** the old expression reference remains snapshot-bound and is rejected rather than acquiring the member's successor semantics

#### Scenario: Repeated expression queries retain bounded references

- **WHEN** the same expression type is queried repeatedly within one snapshot
- **THEN** expression references are interned separately from member references instead of growing the handle store on every query

#### Scenario: Superseded or cancelled feature result

- **WHEN** completion, hover, or definition is cancelled, its document changes while lazy enrichment is awaited, or its analysis result is already cached
- **THEN** the operation rejects instead of returning a stale DTO or a successful empty result

#### Scenario: Compatible template reuse

- **WHEN** a successor snapshot contains an exactly unchanged extraction record, or an edit changes or shifts a template
- **THEN** the unchanged immutable document may be reused, while changed or shifted documents are rebuilt and all semantic checks use current types

### Requirement: Lazy and referenced-project analysis

In lazy mode, template analysis SHALL enrich only components required by the requested analysis before querying their members. Project-reference source redirection SHALL work without generated declarations, and dependency render implementations MUST NOT be analyzed as consumer templates.

#### Scenario: Lazy property query

- **WHEN** a lazy analysis requests a property from an indexed but unenriched component
- **THEN** that component is enriched and unrelated out-of-scope components remain unenriched

#### Scenario: Referenced component property

- **WHEN** a consumer template binds a property declared in a referenced project's source through its configured output import
- **THEN** analysis succeeds without generated declaration output and reflects unsaved referenced-source changes

#### Scenario: Dependency render implementation

- **WHEN** discovery includes a dependency component with its own render templates
- **THEN** those implementation templates are not returned as consumer template-analysis requests

### Requirement: Direct expression analysis on the shared snapshot

Core SHALL use TypeScript 7 directly for expression lookup, inspection and binding checks on the final snapshot shared with embedded discovery. Both operands MUST use one checker. Only a contextual recheck of a failed fresh property write MAY use a private layer of that same final project. Core MUST NOT start an independent program, use a discovery binding adapter or request a general type graph through the registry.

#### Scenario: Property binding after program expansion

- **WHEN** a caller creates template analysis from a registry session and a dependency supplying the target setter requires additional program roots
- **THEN** the expression and setter parameter resolve against the final program after expansion and the core performs the comparison on that checker
- **AND** the caller supplies no TypeScript context and template analysis starts no additional TS7 client

#### Scenario: An expression spans multiple tokens

- **WHEN** a property binding contains a call or conditional whose complete expression has a different type from its first token
- **THEN** the core checks the complete expression at the original source range in the captured program and reports the corresponding type and binding range

#### Scenario: Expression before lazy enrichment

- **WHEN** the core resolves an expression before the target component has been enriched
- **THEN** the expression lookup requires no unrelated member collection and the eventual check uses the same final program and checker as the enriched target

#### Scenario: Invalid target identity

- **WHEN** a target belongs to another project, has the wrong handle kind or has no valid resolution in the captured snapshot
- **THEN** no checker comparison uses that target and no verdict is inferred from documentation or matching display text

#### Scenario: One contextual batch spans multiple groups

- **WHEN** more consumers than the file concurrency limit contain eligible writes, some in the same file
- **THEN** the current request collects all eligible sites before checking them in at most one layer of the current project, without a second rule pass, waiting for later groups inside an earlier group or analyzing unrequested files
- **AND** single-file, combined and reversed input orders agree for independent expressions, including a request limited by CLI early stopping

#### Scenario: Exact original and projected locations

- **WHEN** a file includes repeated expressions, CRLF, non-BMP text or a target declared after earlier edits
- **THEN** each assignment maps uniquely to the complete original expression, class, write declaration and property name using current file identities and UTF-16 ranges
- **AND** ambiguous, overlapping or mismatched mappings never authorize a write or publish generated ranges

### Requirement: Core ownership of Lit value classification

The analyzer core SHALL classify binding values using the captured checker and canonical declaration provenance. It MUST NOT execute template code or rely on binding verdicts supplied by discovery or a host.

#### Scenario: Aliased directive or sentinel

- **WHEN** a property, boolean or event binding receives a canonical `DirectiveResult`, `nothing` or `noChange` through an alias, re-export, constituent or constraint
- **THEN** the core applies the directive or sentinel rules for that part, including any resulting ordinary write, and reserves `unsupported-lit-binding-value` for unsupported outcomes

#### Scenario: Same spelling from another declaration

- **WHEN** a project declares its own unrelated `DirectiveResult`, `nothing`, `noChange` or `StaticValue`
- **THEN** the name alone does not trigger a Lit issue and otherwise supported values receive ordinary analysis

#### Scenario: Uncertainty and unsupported evidence

- **WHEN** a compound type contains an uncertain branch and a proven Lit directive branch in either order
- **THEN** classification is order-independent and preserves evidence of a proven invalid alternative alongside any distinct unresolved outcome
- **AND** an opaque directive remains unsupported, a genuine unresolved constraint cycle yields `binding-type-unavailable` and shared non-recursive constraints remain usable

#### Scenario: Possible static markup

- **WHEN** a static tag interpolation may carry a canonical static value through a base type, constraint or constituent, or its type is too uncertain to exclude one
- **AND** there is no proof that the interpolation supplies a supported element name
- **THEN** the core reports `static-value-uncertainty`, suppresses dependent verdicts in the affected document and still analyzes independent nested templates

### Requirement: Proven static element names

The core SHALL recognize a complete element name supplied by an unambiguous canonical Lit `literal` with no substitutions, directly or through a single immutable local binding, in a canonical static HTML template. It SHALL preserve the interpolation's source identity and all dynamic expression indexes. Arbitrary static text, code execution and guessed receiver values MUST remain unsupported.

#### Scenario: Static custom element with a dynamic binding

- **WHEN** matching opening and closing names use the same proven `literal` for `counter-element` with `.count=${'bad'}` between the opening name and its closing angle bracket
- **THEN** analysis checks the original expression against that component and reports the error on exactly `count`
- **AND** the name substitutions are protected regions, produce no child bindings and leave member features mapped to the original source

#### Scenario: A proven name uses the same member metadata as a directly written tag

- **WHEN** a proven static name and a directly written tag identify the same component with property `readOnly` and explicit attribute `is-read-only`
- **THEN** both forms resolve `.readOnly` and `?is-read-only` to the same member and produce equivalent binding verdicts at their respective source ranges
- **AND** neither form introduces a default `readonly` alias for that property

#### Scenario: Ambiguous or unsafe name

- **WHEN** the name depends on a mutable binding, a receiver such as `this.fieldTag` with multiple possible subclasses, an unsafe value, a string alone, a lookalike tag, malformed markup or mismatched names
- **THEN** the affected document reports incomplete analysis and supplies no speculative property verdict, feature or edit
- **AND** independent nested documents remain analyzable

#### Scenario: Only the supplying declaration changes

- **WHEN** an unsaved edit changes only the initializer supplying the name while the consuming template and offsets stay identical
- **THEN** analysis uses the new proof or marks the document uncertain, without reusing stale targets or ranges

### Requirement: Safe reverse mapping of template edits

The core SHALL project supported virtual edits onto exact original UTF-16 ranges for the current document and analysis revision. A batch SHALL either return non-overlapping source edits or reject the entire batch with a reason. Applied edits MUST preserve original expression text, order, nesting and delimiters. Mapping MUST NOT apply edits to files.

#### Scenario: Formatting around multiline expressions

- **WHEN** whitespace edits on both sides of multiline expressions span separate exact segments of an HTML, CSS or embedded style document with CRLF, astral text and escapes
- **THEN** applying the mapped edits preserves every expression and untouched raw segment byte for byte
- **AND** reanalysis maps each expression and subsequent binding to its new correct source coordinates

#### Scenario: Local correction and nested document

- **WHEN** a fix replaces only a static property name inside a nested HTML template or an exact CSS token in a style body
- **THEN** the source replacement covers only the requested token, preserving modifiers, surrounding delimiters, sibling expressions and the outer template

#### Scenario: Unsafe or conflicting edit

- **WHEN** any edit crosses an interpolation, projected name or synthetic boundary, splits an escape, CRLF or surrogate pair, overlaps another edit, is out of bounds or could change template delimiters or interpolation syntax
- **THEN** no edit in the batch is returned, including otherwise valid siblings

#### Scenario: Analyzing another file preserves a current edit

- **WHEN** a session analyzes file A and then file B without changing the project, snapshot or registry generation
- **AND** the caller submits a safe virtual edit with A's result and one of its documents
- **THEN** the core projects the edit using A's mapping and returns only the corresponding source range in A

#### Scenario: Enrichment in another file invalidates an earlier edit

- **WHEN** analyzing B advances the registry generation through enrichment after A was analyzed in the same snapshot
- **THEN** projecting a batch with A's earlier result returns no edits even if A's text and ranges are unchanged

#### Scenario: Stale or foreign document

- **WHEN** the project, file, snapshot, generation or document identity no longer matches the captured analysis or cancellation is observed
- **THEN** no stale or partial source edits are published

### Requirement: Core binding decisions from checker evidence

Core SHALL select the correct target and apply configured property, boolean and listener rules, distinguishing incompatible, unavailable and unsupported values. For writes the captured checker SHALL compare the expression type to the write type first. Eligible fresh writes MAY recover only through a verified contextual assignment. Listeners and `handleEvent` members SHALL also pass if their type matches the captured snapshot's global `Function` by identity.

#### Scenario: Property assignment uses the setter and hover uses the getter

- **WHEN** an ordinary attribute and a property binding refer to the same asymmetric accessor
- **THEN** the property assignment uses the verified setter type and hover over the ordinary attribute still presents the getter type
- **AND** attribute hover cannot supply write evidence for either form

#### Scenario: Property assignment and property hover use the setter

- **WHEN** a setter accepts a string that its numeric getter cannot return
- **THEN** the property binding accepts that string using the setter type and property hover presents the accepted input type including that string
- **AND** a missing write target stays unavailable for diagnostics even when hover can display a read type

#### Scenario: Boolean source and target are checked independently

- **WHEN** a boolean attribute maps to a property through an alias
- **THEN** a nullable boolean source is accepted for a boolean target, a string source fails the source check and a boolean source with a string target fails the target check with `no-invalid-boolean-binding`

#### Scenario: Boolean combinations and constraints

- **WHEN** the binding source or target uses a union, intersection or type parameter
- **THEN** all source union branches must qualify, one qualifying source intersection branch suffices and a boolean-compatible target branch suffices, with available constraints followed and an unconstrained source reported as incomplete

#### Scenario: Unconstrained boolean operands

- **WHEN** an unconstrained type parameter is the source of a boolean binding
- **THEN** the analysis reports incomplete evidence
- **AND** a valid boolean source paired with an unconstrained target fails the target check with `no-invalid-boolean-binding`

#### Scenario: Event object with a named method

- **WHEN** an event value has no call signatures but has a `handleEvent` member
- **THEN** a callable or explicit any member is accepted, a numeric member yields `no-noncallable-event-binding` and an erroneous or unknown member yields `binding-type-unavailable`

#### Scenario: Nullable, broad and erroneous inputs

- **WHEN** a boolean source with a boolean target or an event listener has type explicit any, never, null or undefined
- **THEN** it passes that local check, while unknown and erroneous expressions yield incomplete evidence even if the native error type also looks like any

#### Scenario: Event union

- **WHEN** a listener is a union of a function, a callable listener object and null
- **THEN** it is accepted and adding a number branch produces a non-callable listener diagnostic at the event name excluding the modifier

#### Scenario: Identity despite a missing signature

- **WHEN** a listener or its `handleEvent` member resolves to the global `Function` type directly or through an alias, even with no exposed call signature
- **THEN** the core accepts it without incomplete coverage
- **AND** an unrelated module-local `Function` with no call signature or callable method still fails as a listener
- **AND** a missing expression type, an unresolved type annotation or an unknown method type still produces `binding-type-unavailable` without a speculative error

#### Scenario: Contextual assignment evidence

- **WHEN** a supported literal fails the ordinary comparison and its receiver and member can be verified at the assignment site
- **THEN** TypeScript checks the entire expression in its original lexical and flow context with the effective write target, including an asymmetric setter
- **AND** acceptance requires positive native compatibility and no applicable compiler errors, without comparing printed types, manually walking target shapes or combining types from distinct snapshots

#### Scenario: Scope and target change

- **WHEN** a local string is narrowed to a valid literal inside one branch and the same expression is written outside it, or a target edit removes the previously accepted literal
- **THEN** eager and lazy diagnostics match fresh analysis of each version and no earlier result overrides the current scope or write type

#### Scenario: Assignment-local compiler evidence

- **WHEN** a valid projected write shares an otherwise verified file with an unrelated semantic error and a different literal with an unresolved identifier
- **THEN** the unrelated finding leaves the valid write eligible and the error in the other assignment prevents recovery for that site
- **AND** a compiler error on the generated receiver, target or right operand prevents acceptance of the affected assignment

### Requirement: Host-independent results after policy migration

The core SHALL preserve the public template analysis and property feature contracts across eager and lazy operation. It MUST NOT expose checker facts, internal policy objects or additional framework selection parameters through host-facing results.

#### Scenario: Same consumer under eager and lazy analysis

- **WHEN** the same admitted consumer binds to a component from a referenced project or a dependency in both modes
- **THEN** equivalent inputs yield the same diagnostic identifiers, severity, type text, issue codes, UTF-16 ranges, hover, definition and completion results without inspecting dependency render bodies

#### Scenario: Corrected binding and overlay removal

- **WHEN** an overlay fixes an invalid binding and is subsequently removed
- **THEN** the diagnostic disappears and returns at its original range on a new snapshot without reusing stale types or changing earlier immutable results

### Requirement: Ordered multi-file template analysis

The core template session SHALL expose `analyzeFiles` for one ordered selection in a single spawned or server-backed project. It SHALL preserve the single-file API and return immutable per-file results in caller order. Only admitted project sources may contribute template results.

#### Scenario: Mixed files and repeated inputs

- **WHEN** a caller requests B, A, B and C, where B and A share a component and C contains no Lit template
- **THEN** the four result positions correspond to B, A, B and C, with one analysis of B and no cross-file mixing of equal source offsets
- **AND** C retains any applicable declaration diagnostics and has empty template collections
- **AND** diagnostics, issues, suppression, HTML and CSS documents and UTF-16 ranges agree with single-file analysis on the same final view

#### Scenario: Empty and single-file calls

- **WHEN** a live caller passes an empty selection
- **THEN** the operation returns an empty list without acquiring a new scope or changing the last published result
- **WHEN** the caller requests a single file through either entry point
- **THEN** both entry points give equivalent results under the same options and project state

#### Scenario: An ineligible file follows a valid consumer

- **WHEN** a dependency or non-member is selected alongside an eligible file, or a request exceeds the admitted server scope
- **THEN** the entire request is rejected before template extraction with no partial scope or template publication
- **AND** a subsequent request for the eligible consumer alone can use public metadata from dependencies and unselected project files without analyzing their templates

### Requirement: One final generation for a bounded batch

The core SHALL bound active file work independently of the selection size and determine the combined lazy component requirements before running rules. Every file SHALL be checked against the same current project, context, snapshot and final generation. A later input MUST NOT invalidate a sibling through internal enrichment or cause an earlier verdict to be relabelled.

#### Scenario: Four consumers require disjoint components

- **WHEN** A, B, C and D each require a different initially unenriched component in one project
- **THEN** all four requirements are satisfied before the first rule pass and each file receives exactly one pass on the same final generation
- **AND** the same guarantee holds through the public session on a Native Preview project in a real Extension Development Host

#### Scenario: The final group introduces a new component

- **WHEN** more inputs than the active file limit refer to a shared component and the last group introduces a distinct component
- **THEN** both preparation and checking respect the limit, shared requirements are deduplicated across groups and unrelated components remain unenriched
- **AND** earlier groups need no second rule pass, even when files finish out of order

#### Scenario: Repeated analysis after an edit

- **WHEN** a caller repeats a batch and then requests the current inputs after one binding changes
- **THEN** each call matches single-file checks on its own final view, including unchanged siblings and files with no findings
- **AND** the edited result reflects the current checker and earlier immutable results keep their original generation

### Requirement: Atomic template batch publication

A successful batch SHALL publish its template results together after final validation. Cancellation, failure or supersession before publication MUST prevent the entire batch from publishing results or pending cache entries. Outstanding reads SHALL retain their original snapshot until settled.

#### Scenario: Successful publication and edit projection

- **WHEN** a batch succeeds with A followed by B
- **THEN** `current()` returns B's result and `projectEdits` accepts otherwise valid projections for either file using its own current document
- **AND** a document from B cannot be projected using A's result

#### Scenario: Another operation overtakes the batch

- **WHEN** an external enrichment replaces the generation on the same snapshot or an update replaces the snapshot during preparation or checking
- **THEN** the batch rejects without adopting the unrelated view, replacing the last template result or publishing any prepared documents
- **AND** a later live request can succeed and stale results remain ineligible for features or edits

#### Scenario: Cancellation or failure with siblings in flight

- **WHEN** one file finishes, another is waiting on the checker and the operation is cancelled or a sibling fails
- **THEN** no partial result becomes observable, no further groups start and disposal waits for outstanding native reads
- **AND** an already cancelled request dispatches no work, including for an empty selection

### Requirement: Publication after lazy enrichment

Template analysis and property features SHALL track the generation of the view they use. After adopting the view from their own enrichment, they SHALL validate that view against the current project, context, snapshot and generation before publication or return. Published analysis SHALL carry the adopted generation. A superseded operation MUST NOT publish or relabel an older result as current.

#### Scenario: An analysis publishes the enriched generation

- **WHEN** extraction uses generation G and the operation's own enrichment returns generation H on the same captured context and snapshot
- **THEN** analysis uses the enriched members and publishes a result with generation H while H is current
- **AND** a cached analysis from G cannot satisfy a feature request for H

#### Scenario: Completion enriches a component on demand

- **WHEN** property completion starts from a current analysis and its own enrichment advances the view generation within the captured snapshot
- **THEN** completion reads members from the refreshed view and checks its generation before returning items or an empty result
- **AND** the earlier immutable analysis retains its original generation

#### Scenario: A concurrent refresh overtakes publication

- **WHEN** another operation advances the registry generation after the last view adopted by an analysis or feature request but before it returns
- **THEN** the request rejects as superseded even on the same snapshot, without publishing pending documents, replacing the last analysis or returning stale feature data

### Requirement: Lifetime of direct template checks

The core SHALL hold the captured native snapshot for all outstanding work in a template operation, including parallel lookups. Cancellation and supersession MUST prevent publication of stale diagnostics, documents, feature results or semantic cache entries. Physical retention MUST NOT make a predecessor's expressions valid in a successor.

#### Scenario: An edit evicts a snapshot during a check

- **WHEN** an overlay replaces a snapshot with retention bound zero or repeated updates evict it at a positive bound while an expression check is pending
- **THEN** updates can commit, outstanding work retains its original checker until settled and the superseded analysis publishes no result
- **AND** a fresh analysis uses current expressions and targets even if immutable document structure is reused

#### Scenario: One operand fails while the other is pending

- **WHEN** one operand lookup fails while a second lookup still uses the checker and the session starts closing
- **THEN** the failed operation produces no verdict, new work is rejected and the client closes only after the remaining work and snapshot cleanup finish

#### Scenario: Cancelled checks can be retried

- **WHEN** a caller cancels a check before dispatch or while checker work is pending
- **THEN** pre-cancelled work sends no request, late answers cannot replace the last published analysis and a later live request can succeed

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

### Requirement: Rule-independent shared markup targets

Completion, hover and definition SHALL consume the same current native and component target evidence as diagnostics while applying their own eligibility and presentation rules. Rule levels, suppression and unavailable write or conversion evidence MUST NOT displace an independently eligible name or declaration.

#### Scenario: An inherited alias is queried with its rule disabled

- **WHEN** an inherited alias maps to a backing member and `no-unknown-attribute` is enabled, disabled or suppressed
- **THEN** diagnostics follow that policy while hover and definition retain the same effective alias and declaring member
- **AND** completion offers only the currently eligible spelling and a stale alias is not revived through documentation or a same-name property fallback

#### Scenario: Documented events do not depend on diagnostic policy

- **WHEN** completion and hover query an independently documented event with `no-unknown-event` explicitly enabled and then disabled
- **THEN** the eligible event results, documentation, component origin and original ranges remain equivalent
- **AND** a different event proven absent receives the enabled diagnostic without removing unrelated eligible editor results

#### Scenario: CEM presentation and canonical event diagnostics coexist

- **WHEN** applicable CEM documentation names an event that complete canonical evidence proves absent
- **THEN** eligible completion and hover retain the CEM name and prose while enabled `no-unknown-event` reports that same name
- **AND** disabling the rule suppresses only the diagnostic, leaving the documentation, component origin and original ranges unchanged

#### Scenario: Shared facts remain current after an edit

- **WHEN** an overlay changes an alias, backing declaration or event and markup positions shift
- **THEN** subsequent diagnostics and feature queries use only the successor snapshot and current effective target with remapped original UTF-16 ranges
- **AND** removing the overlay restores the disk-backed answer without reusing stale semantic evidence

### Requirement: Shared member write evidence

Binding rules and markup features SHALL resolve the same backing member and retain its available write type separately from read and display types. A missing or unavailable write target MUST NOT be replaced with a getter, type text or approximate generic substitution.

#### Scenario: An asymmetric accessor is reached through an alias

- **WHEN** an inherited attribute alias maps to a member whose getter and setter types differ
- **THEN** attribute and property checks use the available setter write type from the current checker snapshot
- **AND** ordinary attribute hover preserves the getter read type, property binding hover prefers the verified write type and definition still selects the same declaration

#### Scenario: Write evidence is unavailable

- **WHEN** the backing member is getter-only, readonly or has no usable setter type
- **THEN** the required write check is incomplete and no getter type is substituted
- **AND** an independently confirmed name, documentation or declaration remains eligible for the appropriate editor feature
- **AND** property hover can display a known read type and identifies a verified getter-only or readonly member as read-only
- **AND** an unresolved setter or generic receiver alone does not establish read-only access

#### Scenario: A generic member retains its existing boundary

- **WHEN** shared resolution reaches a generic member whose receiver instantiation is unavailable
- **THEN** the write result remains unavailable under the existing generic receiver contract
- **AND** sharing the target does not introduce new type argument inference or change independent read and navigation evidence

### Requirement: Contextual HTML candidates

Completion SHALL use the current registry, applicable platform metadata and proven binding targets. It SHALL distinguish property, ordinary attribute, boolean toggle and event namespaces, preserve effective names, and avoid reassigning the same binding on one element.

#### Scenario: Tag and member discovery

- **WHEN** an indexed component has no direct import, a writable `displayName` with alias `display-name`, a disabled attribute mapping, a readonly field, a method and a documented event
- **THEN** tag completion includes the known component alongside applicable native tags and property completion offers the writable name
- **AND** ordinary completion offers the alias without inventing default or disabled mappings, toggle completion offers supported boolean attributes, and event completion offers applicable custom and native events
- **AND** readonly fields and methods are excluded from writable suggestions and tag listing does not require enriching every indexed component

#### Scenario: A binding is already present

- **WHEN** an element has a property, an ordinary or toggled attribute and an event assigned before or after the completion position
- **THEN** candidates exclude those assignments, treating ordinary and toggled spellings of the same attribute as one target
- **AND** the name being edited does not suppress itself, case-sensitive property and event names retain their spelling, and assignments on another element do not interfere

#### Scenario: Platform values and named slots

- **WHEN** a static value prefix targets a native enumerated attribute or a direct child's `slot` attribute
- **THEN** the choices come from the receiving element's vocabulary or its direct parent's declared named slots, including inherited slots
- **AND** no default-slot name, unrelated ancestor's slots, arbitrary converter values or mixed-expression replacement is invented

### Requirement: Literal choices for ordinary attributes

For static ordinary attributes core SHALL offer distinct checker-proven string, number and boolean literal choices, following aliases and resolving known enum values. Each choice MUST reproduce the intended member through the proven inbound conversion. A missing or uncertain mapping MUST NOT authorize a candidate.

#### Scenario: Direct unions, aliases and enum members

- **WHEN** `size` accepts `"small" | "large"` through String and `level` accepts `1 | 2` through Number, directly or through aliases
- **THEN** the unfiltered choices are exactly `small` and `large` for size and `1` and `2` for level
- **AND** equivalent string and numeric enums yield the same sets, with duplicate values collapsed and no member names or reverse mappings
- **AND** accepting each choice produces the corresponding typed value

#### Scenario: Presence differs from a textual boolean

- **WHEN** an ordinary component attribute `enabled` maps to a direct or aliased `true | false` through Lit's built-in Boolean converter
- **THEN** only `true` is offered because either spelling would set the property to true
- **AND** a false-only target receives no value choice, while the platform attribute `draggable` offers both `true` and `false`
- **AND** the toggle name `?enabled` remains eligible on the boolean target but its value receives no static suggestions

#### Scenario: Conversion cannot establish the candidate

- **WHEN** a numeric union has only String conversion, the inbound converter is unknown or the attribute value contains an interpolation
- **THEN** core supplies no literal replacement for that position and never executes user code

### Requirement: Faithful static value edits

Core SHALL return source insertion text for each literal, keyword or named slot separately from its display label. Applying the exact edit MUST preserve the surrounding raw source and yield the intended static value after template cooking and HTML decoding. If the mapping, boundaries or decoded value cannot be proven, core MUST omit the candidate.

#### Scenario: Delimiters and escapes inside a value

- **WHEN** a candidate inside single or double quotes contains either quote, a backtick, `${x}`, a backslash, literal `&amp;` or CRLF
- **THEN** accepting it preserves the quotes and all other source outside the replacement and decodes to the original sequence including both line-ending characters
- **AND** no new expression, template delimiter, element or attribute appears and existing expressions retain their text, order and nesting

#### Scenario: Unquoted or unsafe replacement

- **WHEN** an unquoted value can be mapped exactly and the choice contains spaces or equals signs
- **THEN** the edit preserves one unquoted attribute and recovers the whole choice
- **WHEN** the value would be empty without quotes, contains NUL or malformed Unicode, or the edit would split an escape, CRLF or surrogate pair or cross a protected boundary
- **THEN** the unsafe choice is absent and independently safe choices remain available

### Requirement: Typed template inspection

The core SHALL distinguish semantic type evidence, declared spelling and documentation. Hover SHALL preserve the binding modifier and name, applicable type and available documentation. Definition SHALL resolve the declaring symbol with its full range and identifier span. A feature MUST NOT confer write eligibility or alter diagnostics.

#### Scenario: Alias display is bounded

- **WHEN** a property is declared as a short string literal alias or an array of that alias
- **THEN** its signature preserves the declared alias including the array shape and an independent detail supplies the complete distinct literal set
- **AND** expansion stops for recursive, complex or over-budget aliases without displaying an incomplete set as exhaustive

#### Scenario: Target authority

- **WHEN** navigation or hover targets a tag, a property, a mapped attribute, an inherited method or an event
- **THEN** the result uses the current target's provenance and documentation and selects the available write type for property binding hover while keeping other uses of the getter type independent
- **AND** bounded alias display describes the selected type, and an unavailable type never gains evidence from documentation
- **AND** an explicit component event takes precedence over a similarly named platform event, documentation alone does not establish a checker type and a target without verifiable source evidence has no definition

### Requirement: Bounded current analysis for feature queries

A core template session SHALL retain a bounded set of immutable current per-file analyses for feature queries. Reuse requires the same owner, project, context, snapshot, generation, analysis policy and admitted input. Semantic entries MUST NOT transfer through parsed-document reuse or declaration identity.

#### Scenario: Alternating warm files

- **WHEN** A and B have been analyzed together or successively on the same final view and repeated completion, hover and definition alternate between them
- **THEN** neither file runs another template check and equal offsets use only the requested file's data
- **AND** cache hits leave `current()` at the last published analysis and preserve valid edit projection for both files

#### Scenario: Atomic publication and bounded retention

- **WHEN** a batch is cancelled, fails or loses ownership, or a later successful batch exceeds the retention bound
- **THEN** no failed batch entries become usable, previously eligible results survive rejection, and the number of strongly retained current entries stays within the documented bound
- **AND** a miss can reanalyze a still-admitted file without invalidating otherwise valid caller-held results for edit projection

#### Scenario: Same text with different evidence

- **WHEN** enrichment, a changed dependency, a scope or snapshot replacement, or a new connection changes the evidence while consumer text stays identical
- **THEN** earlier semantic results cannot answer the new request and a fresh analysis uses only the final eligible view
- **AND** disposing the session releases its retained entries and a new owner cannot access them even if identifiers repeat

### Requirement: Definitions for documented HTML targets

Core SHALL prefer the current canonical code declaration when available, otherwise return exact matching JSDoc targets in the component hierarchy. It SHALL preserve the property-only API and never use documentation as type evidence.

#### Scenario: Documentation is the only declaration

- **WHEN** a static tag, attribute, toggle or property matches `@tag`/`@tagname`, `@attr`/`@attribute` or `@prop`/`@property` respectively
- **THEN** the matching documented name supplies the target when no named class or effective member declaration is available
- **AND** a static named slot value uses the direct parent's `@slot` only

#### Scenario: Event origin and fallback

- **WHEN** the binding targets a documented event
- **THEN** `@fires` and `@event` on the nearest documenting owner supply all distinct same-priority targets
- **AND** absent documentation, direct `this.dispatchEvent(new …)` calls with a matching literal name provide targets
- **AND** dynamic names, ignored metadata, unrelated receivers and conflicting registrations supply no speculative links

### Requirement: Independent eligibility of recovered HTML features

Core SHALL use confirmed names independently of conversion and write eligibility. It SHALL preserve supported documentation and definitions when a narrower operation lacks evidence. It MUST NOT infer HTML attributes from same-name properties or use CEM type text as a semantic type.

#### Scenario: An alias is known without a converter

- **WHEN** a recovered ordinary attribute `appearance` maps to the inherited property `variant` with a finite declared type and unknown inbound conversion
- **THEN** name completion offers `appearance` once when unassigned and excludes the guessed ordinary name `variant`
- **AND** definition resolves to the declaring field, while literal choices and a toggle candidate are absent

#### Scenario: A conversion can reproduce the intended value

- **WHEN** String conversion is established for an alias mapped to `'compact' | 'wide'`
- **THEN** ordinary attribute value completion offers exactly those two values in an eligible empty literal
- **AND** a recovered Boolean mapping permits toggle completion only with compatible checker evidence

#### Scenario: An attribute and property have different visibility constraints

- **WHEN** an explicit supported public attribute has a readonly backing field
- **THEN** the ordinary name remains available without authorizing property writes
- **AND** metadata cannot expose private or protected members as public property choices

#### Scenario: A field alone supplies no attribute

- **WHEN** the only evidence for a custom name is a declaration property
- **THEN** eligible property features continue to work
- **AND** core offers no component attribute name, hover, definition or value suggestion through that property alone

#### Scenario: Retained JSDoc cannot reactivate a displaced name

- **WHEN** a field still documents `appearance` but current configuration exposes only `variant-name` and there is no independent match
- **THEN** completion offers only the current alias for that field, its hover retains applicable documentation and its definition selects the declaring field
- **AND** the old name supplies no component hover, value choices or definition, including through named JSDoc fallback
- **AND** explicit documentation for an independent attribute with no field still supplies its name, description and named definition

#### Scenario: An unverifiable CEM mapping cannot authorize an edit

- **WHEN** the manifest cannot establish a unique applicable package, module or owner for the alias and no independent evidence confirms it
- **THEN** core withholds ordinary and toggle candidates, value choices, attribute hover and attribute definition for that alias
- **AND** the declared property remains independently available

#### Scenario: Verified default names and explicit spellings

- **WHEN** a consumer requests ordinary completion on an empty tag for a verified implicit or enabled `readOnly`
- **THEN** the only candidate for that field is `readonly` and its definition selects `readOnly`
- **AND** explicit `isReadOnly` replaces that candidate with the exact configured alias, while a declaration-only field without attribute evidence contributes neither name

### Requirement: Opening tag insertion positions

Completion SHALL offer one candidate per applicable native and indexed custom name immediately after a bare opening delimiter in a known HTML text region.

#### Scenario: An empty name before whitespace or template end

- **WHEN** the caret follows `<` before a newline, indentation, a space or the closing template delimiter, at top level or inside a parent
- **THEN** candidates include `div`, `button`, `input` and an indexed `x-card` once each with a zero-width source range at the caret
- **AND** completing a partially typed name replaces the mapped name only and preserves both the delimiter and adjacent source

#### Scenario: Ineligible regions

- **WHEN** the same character occurs inside a comment, CSS, the TypeScript part of an interpolation, an ambiguous static substitution or unrelated TypeScript
- **THEN** no opening tag items are produced and existing binding contexts retain their original semantics
- **AND** an independently recognized nested HTML template inside an interpolation still offers opening names

### Requirement: Component binding completion priority

Core SHALL order applicable event, property, attribute and boolean attribute names by component origin. Own declarations precede inherited declarations, followed by platform names. Each group SHALL be alphabetical and contain only currently eligible items.

#### Scenario: An opening tag mixes inherited and local APIs

- **WHEN** a component declares an event, writable field and Boolean alias, and its base declares alphabetically earlier alternatives
- **THEN** each applicable binding list places local names first, inherited names next and any standard DOM choices last
- **AND** aliases follow their binding evidence and documented or dispatched events retain their origins even when the base shares a file with the component

#### Scenario: A component redeclares a name

- **WHEN** a component event is also available on a base or the platform
- **THEN** the most specific applicable entry appears once with its component details
- **AND** assigned bindings remain excluded, native-only names keep alphabetical order, and tag, slot and literal completions are unchanged

#### Scenario: An alias is configured on a different class from its field

- **WHEN** a subclass supplies a new Boolean alias for an inherited property
- **THEN** the ordinary and Boolean alias rank as local, but the field stays inherited in both complete and completeProperties
- **AND** an inherited binding on a locally redeclared field keeps its inherited priority when the effective mapping still comes from the base

#### Scenario: Evidence occurs at multiple depths

- **WHEN** an event dispatched locally has inherited documentation and a DOM namesake
- **THEN** the single component event takes local priority without changing its documentation or definition

### Requirement: Current name queries within a prepared editor batch

A prepared server batch SHALL answer eligible name queries from its current markup and stable generation during checking, using the ordinary completion semantics. A response MUST NOT expose a pending result, a document, a semantic handle or an edit capability, publish a cache entry, start another batch or enrich the registry. Cancellation and supersession MUST preserve atomic batch publication.

#### Scenario: Requests before and after preparation

- **WHEN** a caller requests available names before a verified local batch has prepared its markup and another caller joins while its rule pass is delayed
- **THEN** each live caller can receive the same names, metadata and replacement spans before the rule pass finishes
- **AND** a cancelled request cannot affect another caller or change the current analysis or eligibility of edit projections
- **AND** if the lease or generation changes, pending answers are discarded

#### Scenario: A batch is superseded after name delivery

- **WHEN** a prepared name has been delivered and the batch fails or a later input overtakes its rule pass
- **THEN** pending template results and cache entries remain unpublished and future queries cannot read the failed preparation
- **AND** the batch retains outstanding reads on the captured lease until settlement

### Requirement: Independent prepared binding queries

A prepared server batch SHALL distinguish work required by the requested receiver from unrelated semantic demands. It MAY use the currently verified generation for a waiting binding name request before starting unrelated enrichment. The query MUST use current markup and current checker semantics, complete on the captured generation and leave publication, enrichment and cancellation ownership with the original batch.

#### Scenario: Two receivers have independent demand

- **WHEN** the current view already supplies one receiver and another needs enrichment
- **THEN** a waiting binding query for the available receiver can return the same items, types and ranges as the subsequent full result before enrichment
- **AND** no pending query can start another enrichment, return names for the missing receiver or expose a value, a tag list subject to change or an unverified type
- **AND** any started reads drain on the original lease before enrichment or retirement and a superseded generation cannot answer

### Requirement: Demand for declaration checks

Lazy template analysis SHALL request declaration configuration evidence only when the enabled rules and the current source syntax allow a local configuration. The framework strategy owns this syntax check. A candidate does not prove a binding. Actual configuration, inheritance, owner and checker semantics remain authoritative.

#### Scenario: An event listener is the only at sign

- **WHEN** a component renders another component using an event and contains no member configuration syntax
- **THEN** the event can require metadata from its receiver without requiring semantic collection of the enclosing class
- **AND** strings, comments and template text that resemble compiler helpers or static property names cannot independently cause that collection
- **AND** an edit moving a later method of the unrequested class incurs no checker order request for that class

#### Scenario: A real declaration also needs analysis

- **WHEN** a field decorator, supported compiled decorator or static property map can provide local configuration
- **THEN** lazy diagnostics on the file agree with eager diagnostics even with no consumer of the class in the template
- **AND** requiring the same class from another consumer, or introducing or removing configuration, still gives the current checker result and declaration ranges

### Requirement: Complete details for optional literal aliases

Hover SHALL expand an exact string literal alias of up to 24 alternatives and 256 characters of unwrapped detail, including when a member is optional. The displayed signature MUST preserve the checker's optionality and array shape. The expansion MUST represent only the named alias and never present a subset as exhaustive.

#### Scenario: An inherited member has fourteen alternatives

- **WHEN** an installed base declares `appearance?: Appearance` with fourteen string alternatives within the display budget and a confirmed attribute
- **THEN** property and known string attribute hovers retain `Appearance | undefined` when the checker includes undefined
- **AND** the detail gives all fourteen distinct literals for Appearance, with line breaks allowed between alternatives
- **AND** literal suggestions and assignment checks retain their original conversion and checker semantics

#### Scenario: Unproven names and unsupported shapes

- **WHEN** a type contains other alternatives, the alias cannot be identified, or its expansion is complex, recursive or above either budget
- **THEN** the signature remains available without a partial or guessed expansion

### Requirement: Component origin of event choices

An applicable declared, inherited or dispatched component event SHALL carry the receiving tag for presentation. Only an event backed by the component SHALL carry this evidence.

#### Scenario: The receiver has inherited and built-in events

- **WHEN** a derived component inherits a documented event and redeclares a DOM name alongside native-only events
- **THEN** the component choices identify the derived tag, the name collision appears once, and the native-only choices carry no component origin
- **AND** ordering, description, applicable type, insertion and replacement are preserved for prepared and settled requests

#### Scenario: Several sources share a spelling

- **WHEN** event documentation at equal priority gives conflicting types or gives no explicit type and no usable dispatch evidence exists
- **THEN** the receiving tag remains available without a fabricated type and navigation retains distinct documented targets of equal priority
- **AND** a verified dispatch type takes precedence over documentation for display

### Requirement: Bounded replacement of a static value

Core SHALL constrain explicit and automatic edits to a single proven value on the current element. Only the directly enclosing component can supply named slot choices.

#### Scenario: Editing a complete or unquoted slot assignment

- **WHEN** a direct child slot or span follows an expression and assigns `slot="tr|ash"`, `slot='tr|ash'` or `slot=tr|>` where the vertical bar marks the caret
- **THEN** accepting `trigger` replaces the whole value and preserves the delimiters, adjacent expressions and surrounding tree when reparsed

#### Scenario: A following quote belongs to something else

- **WHEN** an opening quote has no proven value boundary, including `slot="tr| title="A">` or `slot="tr|><span title="A">`
- **THEN** core refuses the ambiguous replacement for explicit and automatic requests even if the entire range would fit one source mapping

#### Scenario: An empty assignment precedes another attribute

- **WHEN** the caret follows an empty equals sign directly before a tag end or before whitespace and a following attribute, including `trigger=|` followed by a new line and `placement="bottom"` or `modeless`
- **THEN** a verified completion inserts a double-quoted value at the caret and leaves the following attribute untouched, even if the missing value caused a recoverable parse error
- **AND** the same choice between existing quotes inserts only the encoded contents, and an existing unquoted prefix stays unquoted
- **AND** an existing value after whitespace, uncertain mapping, adjacent expression, unrelated parse issue or unprovable boundary cannot authorize this insertion
- **AND** the recovery applies only to the current completion and cannot clear diagnostic or coverage issues or authorize an unrelated edit

#### Scenario: An opening quote precedes a separate attribute line

- **WHEN** a single or double quote follows an ordinary assignment, the caret immediately follows that quote or a static prefix and the next line starts a separate assigned attribute, a known bare sibling or the end of the start tag
- **THEN** a verified completion can replace just the prefix and supply one matching closing quote at the cursor when the private parse proves the boundary
- **AND** an existing closing delimiter, ambiguous multiline content, uncertain source mapping, another syntax error or a mixed expression never permits that repair
- **AND** `trigger="cl|` followed by `placement='bottom-start'">` on a new line already has a closing quote and cannot authorize a repair
- **AND** a slot assignment still requires an existing direct-parent proof, and no other operation can use that preview as valid input

### Requirement: Initial documentation query for markup names

Before the first discovery view commits, core SHALL support a documentation query using the validated consumer source and ordinary Lit template extraction from the first TypeScript `Program`. It MAY return names and prose for a safely mapped token. It MUST use that extraction path and MUST NOT publish template analysis, start enrichment, evaluate substitutions or authorize semantic operations.

#### Scenario: The current program supplies a Lit template before discovery

- **WHEN** the current TypeScript program reflects the open text and the ordinary extractor identifies a Lit template with an unfinished start tag
- **THEN** a query can use that template to identify the tag, ordinary attribute, property or event name and the exact original single-line UTF-16 replacement or hover span, before registration indexing and enrichment
- **AND** assigned names on the same element before and after the cursor are excluded except for the token being edited, with property and event case preserved and ordinary and toggled assignments sharing an attribute key
- **AND** a preceding astral character, CRLF or safely delimited interpolation cannot shift the returned range into a modifier, expression, adjacent binding or delimiter
- **AND** ordinary preparation reuses the extraction result for the same source and TS7 snapshot

#### Scenario: The current program cannot supply a safe context

- **WHEN** the position lies in a comment, CSS, raw text, a value, a substitution, an ordinary string, an untagged literal or a locally declared or shadowed lookalike tag
- **THEN** it receives no preliminary result
- **AND** a missing or superseded program, unresolved Lit tag, substitutions in element names and inexact mappings take the ordinary path

#### Scenario: A documented name cannot establish a semantic operation

- **WHEN** a CEM supplies a field, an attribute, an event and type strings but no checker evidence
- **THEN** the query supplies no toggle, literal, slot value, definition, diagnostic, coverage, semantic type, assignment verdict or projected edit authority
- **AND** subsequent canonical extraction, nested template recognition and on-demand queries retain their existing membership, checker, lease, cancellation and generation requirements

### Requirement: Lit SVG identity and namespace tracking

Core SHALL resolve the canonical Lit SVG tag and preserve SVG and HTML element namespaces and source positions through nested markup and independent template documents.

#### Scenario: Aliased and nested fragments

- **WHEN** a template uses a direct, renamed, namespace or re-exported Lit `svg` tag
- **THEN** its top-level children start in SVG and interpolations keep their exact UTF-16 ranges
- **AND** an unrelated function named `svg`, an untagged string and TypeScript inside expressions receive no SVG semantics

#### Scenario: HTML integration and recovery

- **WHEN** HTML embeds SVG with a `foreignObject` containing HTML and another SVG
- **THEN** each element uses its own namespace, including siblings after each closing tag
- **AND** an unfinished start tag retains the enclosing context for safe completions

### Requirement: SVG editing evidence

Core SHALL offer namespace-specific names, hover and exact verified definition links.

#### Scenario: Partial and completed names

- **WHEN** completing a partial SVG tag or attribute
- **THEN** the replacement preserves adjacent markup, retains names such as `linearGradient` and `viewBox` and excludes existing assignments
- **AND** hover uses SVG evidence and navigation selects the declared interface or corresponding member where available

### Requirement: Verified generic receivers for property writes

Core SHALL use the checker's instantiated field on an unambiguous global tag mapping to the same generic class, subject to registry write evidence. Without that mapping all property bindings to known members of the class SHALL be incomplete, even for independent members. Reads, member references and attribute conversion SHALL retain existing evidence. Ordinary classes and subclasses with fixed base arguments MUST NOT require a mapping for property checks.

#### Scenario: Scoped instance lookup

- **WHEN** source or declaration files provide a generic component and an unambiguous global mapping with explicit or defaulted arguments
- **THEN** eager and lazy analysis use the instantiated writable field in the same project and snapshot as the expression
- **AND** an edit to the component or mapping invalidates dependent writes even when the consumer text is unchanged, with the same results as a fresh analysis

#### Scenario: Unavailable substitution

- **WHEN** a generic component has a missing, module-local, ambiguous or wrong-owner mapping, or the selected field exposes a checker error within the supported forms
- **THEN** analysis reports incomplete coverage without comparing against an open parameter, inventing `any`, trusting a display string or inferring a type from the bound value
- **AND** an explicit checker `any` argument is distinct from an error type, a known property stays known and unrelated concrete mismatches remain reportable

#### Scenario: Checker reduction is authoritative

- **WHEN** TS7 has reduced the selected field to a usable type even though a type expression in the component has a separate TypeScript error
- **THEN** the binding receives the checker verdict for that field, including a mismatch if the source is incompatible
- **AND** analysis does not reconstruct the type's origin or discard the result because of an earlier reduction

#### Scenario: Write restrictions survive instantiation

- **WHEN** a mapped generic component exposes an inherited asymmetric accessor, a getter-only field, a readonly field or a setter whose required substitution cannot be resolved
- **THEN** the verified setter uses its parameter even when its getter is narrower, and unavailable writes remain incomplete without using a read type or falling back to a base
- **AND** property binding hover prefers the same verified write, including the instantiated field, and falls back to the available read type without marking an unresolved substitution as read-only
- **AND** independent reads and attribute conversion use their existing declaration evidence

#### Scenario: Setter parameter on the component

- **WHEN** on a verified receiver a public setter accepts `string | number` while the getter returns `number`
- **THEN** a string passes and a boolean fails against the setter parameter
- **AND** a setter exposing an unbound component parameter or `this` remains incomplete for either value

#### Scenario: Partially available receiver

- **WHEN** a tag maps to a class with a known first argument and an erroneous second argument
- **THEN** a write to a field with the first argument retains its direct checker verdict, while a field whose write type is the checker error is incomplete

### Requirement: Bounded inspection of write types

Inspection SHALL be limited to exposed checker errors on instantiated fields and setter parameters, plus unbound parameters and receiver-dependent `this` on setter parameters only. It MUST NOT reconstruct the origin of a reduced type, substitute arguments or infer a receiver from a value. Extending the cases below requires a concrete failure from actual use and a separate specification decision with a regression case.

#### Scenario: Supported type forms

- **WHEN** inspecting the selected checker type
- **THEN** the supported edges are reference and alias arguments, union and intersection constituents, template literal substitutions, index and string mapping targets, indexed access operands, conditional operands and branches, mapped constraints and templates, and anonymous object properties, call and construct signatures and index values
- **AND** signature inspection includes parameter types, type parameter constraints and defaults, this parameters, predicates and returns, including constraints of inferred parameters
- **AND** inspection stops at named applications after their arguments and visits each checker type at most once per inspection

#### Scenario: Field and setter boundaries

- **WHEN** a mapped field contains a local generic callback or a conditional with `infer`
- **THEN** the checker decides assignability unless the inspected field exposes an error, including an error nested in an array or callback return
- **AND** a setter may bind its own signature, mapped or inferred parameters, but an open component parameter in either conditional branch or an inferred constraint makes that setter unavailable

### Requirement: Generic data attribute presence evidence

A generic `data-*` attribute with a nonempty suffix SHALL carry independent evidence for presence and ordinary text. Core SHALL apply this only through existing namespace-aware generic attribute resolution. Explicit component aliases and session vocabulary SHALL retain their own conversion and uncertainty. A generic name MUST NOT create a property, member type, boolean text converter or inferred list of names.

#### Scenario: HTML and SVG presence

- **WHEN** a recognized generic data name occurs on an HTML element, a custom element without that alias, or an available SVG element
- **THEN** a toggle can express presence while an ordinary binding remains a text attribute
- **AND** HTML case normalization stays within HTML, with no new evidence for a bare `data-`, an unrelated string attribute or an unavailable SVG receiver

#### Scenario: Missing platform or receiver

- **WHEN** a generic data toggle on native HTML lacks the project's DOM library, the HTML or SVG receiver is unavailable, or the registration is ambiguous
- **THEN** its assignment evidence stays incomplete and neither a boolean nor a string source produces a speculative toggle diagnosis
- **AND** independent attribute spelling and ordinary text evidence are preserved, and a known registered component does not require an additional tag map entry

#### Scenario: Explicit alias and session evidence

- **WHEN** a reactive component explicitly maps a data attribute to a string, a boolean or an unavailable converter, or HTML data declares its own text choices or boolean presence
- **THEN** that explicit evidence retains its existing target behavior, including incomplete conversion evidence, without falling through to generic presence
- **AND** the same spelling on another receiver or in another session retains its own evidence

### Requirement: Synchronous template position hint

Core SHALL expose a synchronous lexical hint for a potential template text position using only source text and a UTF-16 offset. The query MUST NOT acquire a compiler, open a project, perform RPCs or resolve tag identity. A positive answer permits waiting for independent evidence and MUST NOT provide a feature or authorize analysis.

#### Scenario: An unfinished or nested template is open

- **WHEN** a caller queries literal text including an unfinished literal, nested template or resumed outer text after a substitution containing braces
- **THEN** the hint admits positions inside that text, including the end of unfinished input and positions following a surrogate pair
- **AND** it distinguishes substitution code, the opening delimiter and the position after a closed literal from the literal text

#### Scenario: Ordinary source text or an unverified tag

- **WHEN** a caller queries ordinary TypeScript code, comments or quoted strings containing backticks, or an offset outside the source
- **THEN** the hint declines these positions
- **AND** template-like text under an unrelated tag may pass the lexical check but still requires canonical evidence before use

### Requirement: Evidence for conditional child values

Core SHALL use the actual checker result for generic calls. When an inline two-argument Lit conditional loses its result to contextual `unknown`, core SHALL use its verified exported value, selected declaration and checked callback result to assess the child outcomes of that callback and the omitted branch's `undefined`. This recovery MUST NOT change the expression's type, infer arbitrary generic defaults or run user code.

#### Scenario: An omitted false branch does not hide a proven child

- **WHEN** a canonical Lit `when` with a boolean or optional object condition and a single, unambiguous inline callback returning a template or primitive appears in a child
- **THEN** the inline and extracted forms have complete coverage, including aliases, re-exports and nested templates
- **AND** supplying a second renderable callback preserves complete coverage in eager and lazy analysis

#### Scenario: Other functions and uncertain outcomes

- **WHEN** a custom generic conditional has a verified renderable result or a local function has the same spelling as a Lit export
- **THEN** core classifies that function's own result, leaving `unknown` incomplete even if the function borrows the Lit signature or has a declared default of `undefined`
- **AND** an uncertain callback on a reachable branch, unresolved evidence or a possible non-renderable result leaves the child incomplete at its original UTF-16 range

#### Scenario: Editing a branch changes only its own evidence

- **WHEN** an uncertain fallback is inserted into a verified child and later removed
- **THEN** the current check acquires then clears the coverage issue while preserving independent diagnostics, their original ranges and enabled rule ownership
- **AND** non-child bindings and supplied fallback calls continue to use their ordinary checker results

### Requirement: Proven outcomes of built-in rendering helpers

Core SHALL use the captured checker and verified Lit export to classify direct `map`, `repeat`, `cache`, `keyed` and `until` calls in child parts. It MUST retain every reachable uncertain outcome and apply placement restrictions in other parts and preserve existing behavior for opaque directives and ordinary iterables. It MUST NOT execute template code or infer behavior from a name, borrowed namespace type, wrapper type or rendered type text alone.

#### Scenario: An iterable retains the callback result

- **WHEN** a caller uses Lit's `map` with a supported iterable and an unambiguous callback whose checked result is a template, text or another supported child
- **THEN** the yielded values have complete child coverage even when the generator declaration exposes `unknown`
- **AND** an unknown callback result, indeterminate callable or unrelated generator with an unknown yield remains incomplete

#### Scenario: An absent input cannot yield callback results

- **WHEN** a verified Lit `map` call receives an input whose checker type is definitely `undefined` and a callback that would return an unknown value or an element-only directive
- **THEN** no child outcome, incomplete check or placement finding originates from that unreachable callback result
- **AND** an iterable input that can also be `undefined` still requires checking possible callback outcomes

#### Scenario: Cached or keyed content

- **WHEN** a verified `cache(view)` or `keyed(key, view)` appears in a child
- **THEN** the original view is checked as child content, including its nested directives, and the key supplies no rendered outcome
- **AND** an opaque directive or uncertain view remains incomplete

#### Scenario: A pending value has earlier or later alternatives

- **WHEN** `until` receives one or more promises and a synchronous placeholder
- **THEN** each reachable fulfillment and the first certain synchronous fallback contribute their child outcomes, and pending work without a fallback may preserve existing content
- **AND** uncertainty in any reachable outcome stays visible even alongside a known template
- **AND** a later argument cannot introduce a finding once a definite synchronous fallback has won

#### Scenario: Provenance follows the exported value

- **WHEN** a helper comes through a named alias, a namespace import or a re-export of the original Lit declaration
- **THEN** direct calls use the same verified evidence as the original import in both eager and lazy modes
- **AND** unrelated local helpers and borrowed module signatures retain their ordinary results, including incomplete coverage when their effect is unknown

#### Scenario: Repeated content comes from the item renderer

- **WHEN** a verified Lit `repeat` call has a two-argument renderer or an explicitly undefined third argument
- **THEN** the second argument supplies the rendered result
- **AND** when a third callback is present only its result supplies content and the key supplies none
- **AND** known template results remain supported, a directly returned element-only directive fails placement and an unknown renderer result produces incomplete coverage on the original child expression
- **AND** nested templates retain their independent binding checks

#### Scenario: Reachable repeated outcomes

- **WHEN** a third renderer may be undefined, including with strict null checks disabled
- **THEN** a possible unknown second renderer keeps coverage incomplete
- **AND** a definite third renderer still excludes the key
- **AND** an altered declaration without the supported renderer contract cannot prove a rendered value

#### Scenario: Nested renderer expressions

- **WHEN** an inferred arrow directly returns another verified repeat call
- **THEN** a renderable inner result yields complete coverage and an element-only directive fails placement on the original child range
- **AND** arbitrary unknown values remain incomplete

### Requirement: File index of verified markup references

The template session SHALL expose async `indexFile(fileName: string, options?: DiscoveryOperationOptions)` returning immutable, JSON-serializable reference entries in source order for one current file, project, snapshot and generation. Entries SHALL identify tag, name, kind, namespace, original half-open UTF-16 name range and the verified targets selected by point definition policy. Only exact, supported names SHALL yield entries.

#### Scenario: An exporter indexes a component consumer

- **WHEN** registered components or classes supplied by a verified global tag map are used in recognized Lit templates across local and imported sources
- **THEN** each supported opening tag contributes one tag reference regardless of a closing tag, and distinct occurrences remain distinct
- **AND** ordinary and Boolean attributes, property bindings and event listeners have distinct kinds and exclude modifier punctuation, quotes, delimiters and values from the origin
- **AND** named fields, setters, effective inherited aliases, documented names and declaration-backed components resolve to the same full and identifier spans as point definitions, preserving all equal-priority targets

#### Scenario: Unsupported or ambiguous input

- **WHEN** an input includes an unrelated template tag, dynamic name, marker, comment, expression text, conflicting registration, unavailable target, stale alias, presentation-only manifest entry or event sharing only a property name
- **THEN** none of those inputs establishes a reference, and unresolved names do not remove independent supported entries
- **AND** a verified event declaration or dispatch can supply an event definition independently of property evidence
- **AND** diagnostic suppression, disabled rules and severity changes leave the supported references unchanged

#### Scenario: Exact origin and namespace

- **WHEN** nested tagged templates, HTML, SVG fragments and HTML within SVG contain repeated names, non-BMP characters, CRLF and escapes
- **THEN** entries respect their own document and namespace, preserve exact original offsets across intervening expressions and escapes and occur in increasing source order
- **AND** an imprecise or synthetic span supplies no reference and the index contains no duplicate from a closing tag, stylesheet or value

#### Scenario: Recovery and dynamic receivers cannot invent a reference

- **WHEN** parser recovery reinterprets an attribute of an interrupted opening tag as a new element
- **THEN** the unconfirmed opening and its bindings supply no indexed references, and a later independent element is still eligible
- **WHEN** an interpolation in an opening name produces a placeholder spelled like an actual registration
- **THEN** neither the placeholder nor the bindings on that uncertain receiver establish a reference to the registration or its members, including for point navigation
- **AND** a real static name with the same spelling, a verified Lit static name and an exact binding on an otherwise known receiver with a cooked escape remain eligible under the existing mapping rules

#### Scenario: Unicode tag names agree with point navigation

- **WHEN** the caret is within a registered tag name containing non-ASCII letters or an astral character
- **THEN** the definition origin spans the whole tag name in original UTF-16 offsets, and the opening name has the same span in the file index

#### Scenario: One verified view per index request

- **WHEN** eager and lazy sessions index a file containing repeated references to several receivers with diagnostic rules disabled
- **THEN** both give equivalent entries and the lazy operation gathers its missing receiver requirements together, without unrelated enrichment, repeating analysis per name or performing individual public point requests
- **AND** the returned generation is the final `registry.current()` generation after the requested enrichment
- **AND** a consumer or declaration overlay and its removal give the same targets and ranges as fresh analysis of each state, with earlier results unchanged

#### Scenario: Cancellation via the existing session options

- **WHEN** a caller omits options or supplies the same optional `{signal: AbortSignal}` as for `definition`
- **THEN** the former runs without caller cancellation and the latter rejects on a pre-aborted signal or one observed after any asynchronous step including enrichment, using the session’s existing cancellation behavior
- **AND** a cancelled request never returns a subset of its references

#### Scenario: An incomplete or obsolete request

- **WHEN** the current file has no eligible references
- **THEN** the API returns an empty index with current identity and makes no claim that all names are resolved
- **WHEN** an index request is cancelled, fails, is superseded by a different snapshot or generation, or loses its session during collection
- **THEN** it rejects without returning a partial or stale index, including on the empty path, holds required reader leases until pending work settles and leaves a later valid request usable

### Requirement: Synchronous markup completion prefix recognition

Core SHALL expose synchronous recognition of binding name starts, supported continuation characters and ordinary static value starts using source text and UTF-16 offsets. These operations SHALL run without a project, server, registry or editor. Their answers are scheduling hints only. The current markup query remains responsible for confirming the template, binding, candidates and exact replacement range.

#### Scenario: An event continues through punctuation

- **WHEN** a caller supplies a line with a growing `@item.ch` prefix after indentation or a space, including after non-BMP text
- **THEN** the event prefix can start after the modifier and the internal dot continues the name without starting a new property
- **AND** ordinary, property and toggle names remain distinguishable after whitespace, `.` and `?`, including a lone toggle modifier

#### Scenario: A static value starts or continues

- **WHEN** text includes an ordinary assignment after `=`, between paired quotes or after one opening single or double quote at line end
- **THEN** core identifies the supported empty position and continuation text, including numeric prefixes
- **AND** it declines a modified property, toggle or event assignment as an ordinary static value and rejects an empty-position probe immediately before or inside populated text such as `size=|small` or `size="|small"`
- **AND** whitespace after `=` can precede another attribute as in `trigger=| modeless`, so the hint remains provisional until the current markup query verifies the assignment and range

#### Scenario: Text alone cannot authorize an edit

- **WHEN** a caller probes an invalid offset, unrelated position or a continuation containing a delimiter or newline
- **THEN** core declines the unsupported input without scheduling work
- **AND** a possible prefix inside unrelated text supplies no completion, semantic target or range on its own

### Requirement: Verified quick fixes for markup diagnostics

Core SHALL offer deterministic on-demand actions for supported, unsuppressed findings on the current analysis. Each action SHALL identify the rule, original diagnostic range and title and supply one all-or-nothing batch of exact file-local UTF-16 edits. Calculating or discarding an action MUST NOT alter the source, findings, coverage or suppression.

#### Scenario: An unambiguous misspelling

- **WHEN** a supported unknown tag, property, attribute, toggle name, event or explicit direct-child slot has one verified nearby spelling for that kind, receiver and namespace
- **THEN** the action corrects the name or static slot value with the canonical spelling and preserves modifiers, surrounding quotes and expressions
- **AND** a paired tag such as `<x-crad>${child}</x-crad>` gets a single action correcting both occurrences to `x-card` if that is the only supported candidate

#### Scenario: The binding needs a different modifier

- **WHEN** an expression-only ordinary binding supplies a proven boolean to a presence attribute such as `disabled`, or a toggle supplies a valid plain string to an unconstrained string attribute such as `title`
- **THEN** a correction adds or removes only the toggle modifier
- **WHEN** a complex value is incorrectly assigned through an ordinary component attribute with a proven alias and a compatible writable field
- **THEN** the correction uses the actual property name with the property modifier, preserving the original value

#### Scenario: A misplaced canonical map directive

- **WHEN** a single, direct one-argument Lit `classMap` or `styleMap` call is reported for placement on the wrong named part and can use the corresponding ordinary attribute
- **THEN** the correction changes only the binding head to `class` or `style`, including for a verified import alias
- **AND** an unrelated function of the same name, a nested or mixed result, uncertain identity, a wrong argument count or a child-only directive does not authorize this edit

#### Scenario: No reliable correction exists

- **WHEN** a candidate is ambiguous, speculative, provisional, duplicated on the element, in a different namespace, supplied only by a display hint or unsupported for its receiver
- **THEN** no edit to that candidate is returned
- **AND** dynamic or recovered names, uncertain pairs, unsafe markup transformations, protected spans, an invalid request range or unsuccessful projection cannot yield partial or guessed edits
- **AND** a modifier correction requires positive evidence for the source and destination even if a related rule is disabled

#### Scenario: Independent current actions

- **WHEN** the caller requests a caret or selection in a file with several findings, including suppressed or disabled rules
- **THEN** only intersecting, eligible diagnostic instances contribute actions, with identical behavior in eager and lazy views
- **AND** cancellation or supersession rejects the query without returning stale results, including when there are no actions
- **AND** edits into a supported nested template preserve its outer structure, CRLF, unrelated source escapes and non-BMP characters

### Requirement: Safe static tag closing in markup

Core SHALL use current source-backed markup to identify supported static HTML, custom and SVG tag closures. An automatic close SHALL be a zero-width source edit immediately after the verified opening delimiter, preserving original case and all adjacent text. Suppression and rule severity MUST NOT decide editing behavior. Core MUST NOT mutate source or expose virtual interpolation text.

#### Scenario: An opening tag in a verified template

- **WHEN** a caller queries immediately after the greater-than sign in an unclosed `<x-card .data=${value}>` in supported markup
- **THEN** the result inserts exactly `</x-card>` at the supplied original UTF-16 position
- **AND** ordinary HTML, nested templates, unregistered static custom tags, mixed case, inline SVG and tagged SVG fragments use the same source spelling contract

#### Scenario: An existing close or unsafe region

- **WHEN** an opening tag is already matched, even across interpolations or a nested template, or is an HTML void element or uses a self-closing delimiter
- **THEN** no automatic closing text is returned
- **AND** a dynamic, projected, escaped or uncertain name, an interrupted tag, a comment, attribute content, an expression, an unsupported raw-text region, a style body or an unverified template cannot authorize an edit
- **AND** cancellation, stale input and uncertain projection cannot yield stale or partial closing text

#### Scenario: Explicit closing name completion

- **WHEN** the caret follows an empty `</` in a supported markup text region and the closest still-open element can be established exactly
- **THEN** completion offers the matching source spelling first and accepting that item completes exactly one closing tag
- **AND** it preserves an existing greater-than sign and leaves the opening name, surrounding source and expressions intact
- **AND** uncertainty about the owner never invents a matching name or leaks a virtual marker, and other supported tag-name positions retain existing completion behavior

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

### Requirement: Source bounds for folding markup bodies

Core SHALL derive exact source UTF-16 boundaries after the opening delimiter and before the matching closing tag of supported explicit HTML, custom and SVG elements in recognized markup. It SHALL keep folds within their template and use the existing template language and source mapping policy. It MUST NOT infer missing delimiters, include virtual marker text or condition eligibility on diagnostic severity.

#### Scenario: Explicit pairs around expressions

- **WHEN** a recognized template contains nested paired elements, an opening tag with interpolated attributes, a multiline expression, astral text and CRLF
- **THEN** each supported body starts immediately after the source opening tag and ends immediately before its matching source closing tag
- **AND** an independently recognized template inside the expression supplies its own source bounds

#### Scenario: No trustworthy body

- **WHEN** a tag is implicit, unpaired, self-closing, void or dynamic, has an uncertain source boundary or participates in ambiguous recovery
- **THEN** the affected pair supplies no fold
- **AND** an independently valid template in the same file can still supply its folds

#### Scenario: Markup language selection

- **WHEN** a configured HTML tag, an SVG template, an inline SVG region and an unrelated tagged string share a source file
- **THEN** the selected markup can supply exact paired bodies even with diagnostic rules disabled
- **AND** unrelated strings, stylesheets and apparent tags in raw text do not supply markup folds

### Requirement: Format structural HTML indentation

Core SHALL supply non-overlapping original UTF-16 edits for indentation on existing structural lines of current recognized HTML templates. It SHALL use the requested indentation unit and the enclosing source indentation. Only leading spaces and tabs after physical line breaks may change. It MUST preserve template syntax, interpolation contents, bindings and line endings, respect the requested source range and reject unsafe projections.

#### Scenario: Multiline HTML and binding layout

- **WHEN** a template starts after an indented script prefix and contains nested elements, a void element, multiline opening tags with static and bound attributes, an opening delimiter on its own line and explicit closing tags
- **THEN** a root tag on the next line uses one indentation unit beyond the script prefix, children and attribute continuations add one level and closing tags and separate opening delimiters align with their opening tag
- **AND** a closing backtick on its own line aligns with the script prefix, and applying the edits and formatting again produces no additional changes

#### Scenario: Exact selection around an expression

- **WHEN** the requested source range includes some tag lines beside a multiline interpolation, CRLF, escaped text and astral characters
- **THEN** only indentation wholly in the selection and belonging to selected structural tokens changes, using the full template to calculate depth
- **AND** the surrounding expressions including templates nested in them, escape sequences, untouched bytes and all line endings survive, and reanalysis maps subsequent bindings to their new source positions

#### Scenario: Physical and decoded lines

- **WHEN** an escaped line continuation precedes spaces before a tag or the closing backtick, or a source escape decodes into a line break without a physical line break
- **THEN** formatting preserves the affected prefixes even if the horizontal spaces themselves have an exact mapping
- **AND** after a real CRLF immediately before the final backtick a zero-length prefix can receive indentation at the exact end of the line break without replacing either character or losing sibling edits

#### Scenario: Protected content and unsafe evidence

- **WHEN** a file includes prose, inline spaces, comments, multiline attribute values, raw or whitespace-sensitive content, foreign markup, unrelated strings and a separate valid HTML template
- **THEN** no edit is made in those protected regions, including inside preformatted descendants, embedded styles, scripts, SVG and MathML
- **AND** the valid template can be formatted independently of an ineligible template, including with all diagnostic rules off

#### Scenario: Current and bounded formatting

- **WHEN** a requested template is unfinished, has ambiguous markup or uncertain mapping, or the batch would cross a protected segment
- **THEN** no partial edits escape that template
- **AND** invalid settings or ranges, cancellation or a superseded project or generation produce no Lit edits for the operation

### Requirement: Shared Lit export provenance

Core SHALL use the same project and snapshot to verify package ownership and value provenance for automatic HTML, SVG and CSS selection and built-in directive semantics. It MUST NOT infer a genuine export from a borrowed namespace type or file name alone. Explicit language selections SHALL remain independent of this proof.

#### Scenario: Namespace chains and borrowed objects

- **WHEN** nested namespace exports supply Lit tags or directives
- **THEN** they retain the behavior of direct imports including static markup safety
- **AND** a local object typed as the module cannot select an automatic language or supply a built-in directive
- **AND** explicitly configured wrapper tags retain their configured language

#### Scenario: Immutable namespace aliases and dynamic imports

- **WHEN** a tag or directive receiver resolves through constant aliases, parentheses, non-null assertions or `satisfies` to a namespace import or an awaited literal dynamic import
- **THEN** automatic HTML, SVG and CSS selection and directive checks preserve the diagnostics and source ranges of direct namespace access
- **AND** mutable aliases, cycles, borrowed namespace types and unresolved imports cannot establish that origin

### Requirement: Explicit unknown sources in direct property assignments

For a single expression-only property binding, core SHALL preserve the current non-error unknown type as a checker operand when the expression directly references a unique variable, parameter, field or property signature annotated with the unknown keyword. This includes parentheses, a named property access and a simple object binding to an explicitly annotated field of a typed initializer without rest or a default. Both operands MUST come from the same captured project and snapshot.

#### Scenario: Explicit sources and flow

- **WHEN** a variable, parameter, named field or simple destructured field supplies such an unknown to a numeric property
- **THEN** the checker rejects the write and core has complete evidence
- **AND** narrowing the same source to number before the write or changing its declaration to number makes it compatible in both incremental and fresh analysis

#### Scenario: Named and destructured fields on a typed record

- **WHEN** `type Action = {img: unknown}`, `action: Action` and `config: Record<string, Action>` supply `action.img` and `img` from `const {img} = config[key]` to separate image `.src` writes
- **THEN** each write has one error on `src` and neither write is incomplete

#### Scenario: Effective target

- **WHEN** an explicit unknown is written to a property accepting unknown or any, including through a setter whose getter returns a number
- **THEN** the checker accepts it with complete coverage
- **AND** a numeric setter rejects the source even with a broader getter, while an unresolved, erroneous or unavailable write type stays incomplete

#### Scenario: No inference from lost information

- **WHEN** an expression type is unavailable, erroneous or inferred as unknown without the supported declaration evidence, including contextual call results, an unconstrained helper or a directive argument
- **THEN** it remains incomplete without a speculative assignment diagnostic
- **AND** a direct Lit `live(raw)` with unknown input stays incomplete while `live(42)` still fails against a string property
- **AND** unknown child, listener, toggle and ordinary attribute values keep their existing coverage policies

### Requirement: Independent proof of an inherited contextual target

Core SHALL verify the concrete receiver and the single effective annotated class field or setter independently in the base and projected programs. Each declaration MUST match its own source file, expected text and mapped UTF-16 span. Within each program the write type MUST match the checker's effective target. A failed proof SHALL retain the ordinary mismatch.

#### Scenario: Separate projected declarations

- **WHEN** preceding literal projections shift a component and its inherited member by different amounts in two files
- **THEN** each range uses only the projection of its own file and both valid writes can recover in the same request layer
- **AND** an unprojected declaration file retains its original coordinates

#### Scenario: Effective member changes

- **WHEN** an edit narrows an inherited field or replaces it with a narrower override
- **THEN** eager and lazy diagnostics match fresh analysis of the current assignment and cannot reuse approval from the previous declaration
- **AND** a different file, text, span or ambiguous declaration at either proof point cannot establish identity

#### Scenario: Unsupported owners

- **WHEN** the concrete receiver or declaring class has type parameters, or the effective member lacks an explicit write annotation
- **THEN** inheritance does not enable contextual recovery for an ordinary mismatch

#### Scenario: Competing declarations

- **WHEN** a constructor intersection exposes an inherited field and a structural signature of the same name, even with identical types, or only a structural signature
- **THEN** contextual checking cannot clear an ordinary mismatch and unavailable evidence remains unavailable
- **AND** a getter paired with the unique setter in the declaring class is permitted

### Requirement: Standalone documented HTML attribute contracts

For a known standalone component attribute, core SHALL recognize an unambiguous original class-level `@attr` or `@attribute` type of `boolean`, `string`, a string literal or a finite union of string literals. This contract SHALL constrain only HTML input. It MUST NOT supply a member, a property type or a runtime converter, displace verified configuration, or derive type evidence from presentation text.

#### Scenario: Proven source and declaration owners

- **WHEN** a component in source or an installed declaration documents `@attr {'top' | 'bottom'} position` and `@attribute {boolean} inline` without corresponding fields
- **THEN** eager and lazy diagnostics use those contracts for the exact effective attribute names, whether discovery retains or omits a same-name field placeholder
- **AND** property writes, hover, completion and definition retain their independent eligibility and provenance

#### Scenario: Unavailable or conflicting evidence

- **WHEN** only a manifest, an ignored or unrelated owner, duplicate tags, malformed syntax, an alias, an import type or an unsupported type could supply the contract
- **THEN** that evidence cannot authorize a value check and a binding lacking required evidence remains incomplete
- **AND** a verified field mapping keeps its own conversion and type, an unknown converter stays unresolved and a displaced or disabled alias stays inactive

#### Scenario: One checker and no additional snapshot

- **WHEN** the analyzer checks documented inputs alone or alongside fresh contextual property writes
- **THEN** every assignment comparison uses types from the current project checker and snapshot
- **AND** the documented checks create zero child snapshots and leave the contextual batch size, snapshot count and diagnostics unchanged

#### Scenario: Current answers after edits

- **WHEN** the consumer changes, or a supported declaration changes its literal choices, becomes ambiguous or is restored while the consumer stays unchanged
- **THEN** the next analysis matches fresh diagnostics and coverage in both discovery modes without reusing stale checker types

### Requirement: Coverage for unnamed template positions

Core SHALL describe incomplete element and child expressions by their original position and enclosing element when available, without exposing generated identifiers or empty quoted targets. It SHALL preserve the original expression range and distinguish missing type evidence from opaque behavior in the results shared with hosts.

#### Scenario: An unnamed expression

- **WHEN** an element expression inside a start tag or a top-level child expression has an unknown or erroneous type and lacks independent evidence of its effective outcome
- **THEN** the issue is `binding-type-unavailable` at the original UTF-16 expression range with a description of the element position or template root
- **AND** independent diagnostics and existing named binding messages remain unchanged

#### Scenario: Directive evidence

- **WHEN** an element expression uses a recognized directive with opaque behavior, a proven no-change output, or an incompatible ordinary value
- **THEN** the opaque outcome produces `unsupported-lit-binding-value`, the no-change outcome succeeds and the incompatible value receives its type diagnostic
- **AND** aliases and conditional alternatives with the same evidence retain these outcomes

#### Scenario: Missing declaration evidence

- **WHEN** a missing transitive declaration yields an error type for a verified directive's render with inherited update, or for an overridden update despite a valid render
- **THEN** both eager and lazy analysis report exactly one `binding-type-unavailable` per affected expression and no unsupported issue for those expressions
- **AND** restoring the missing type as `typeof noChange` and refreshing the project clears both issues in the unchanged consumer, in agreement with fresh analysis
- **AND** an independent number in element position and an opaque directive retain one type diagnostic and one unsupported issue respectively throughout

### Requirement: Placement evidence with a supplied conditional fallback

For a verified Lit `when` child call with a supplied fallback, core SHALL preserve the checker result and supplement it with direct directive provenance from proven reachable inline callbacks. It MUST NOT infer placement from a wrapper type, a local lookalike or a callback that cannot run.

#### Scenario: Either branch carries a directive

- **WHEN** a checked boolean condition selects between a direct inline `ref` result and a template in either order
- **THEN** the reachable directive has placement evidence and the template retains ordinary checker analysis with no residual coverage issue
- **AND** two templates remain complete and an independent opaque callback remains incomplete even if its wrapper equals the known result

#### Scenario: A reachable result loses its type

- **WHEN** a verified direct `ref` callback is paired in either order with a callback returning `unknown` or an opaque value typed as the same directive wrapper
- **THEN** the reachable placement violation remains visible alongside exactly one `binding-type-unavailable` or `unsupported-lit-binding-value` respectively, even when the ordinary result collapses to a single type
- **AND** fallback edits and rule suppression preserve the independent issue for as long as that branch remains reachable

#### Scenario: Reachability and identity

- **WHEN** a checked condition rules out a branch or the selected function is a local copy of the signature
- **THEN** that branch or local call supplies no directive placement evidence
- **AND** aliases of verified exports work while unresolved calls, optional or spread arguments, and unverified callbacks retain existing uncertainty policies

### Requirement: First-match selection in a Lit choose child

Core SHALL use the verified Lit export and checked call evidence to determine reachable callback outcomes for an inline `choose` child over finite primitive literal alternatives. It MUST NOT execute template code or infer directive identity from a wrapper type.

#### Scenario: Selection order and fallback

- **WHEN** a checked string, number or Boolean literal input or finite union is compared to an ordered list of literal case pairs
- **THEN** each input selects only the first strictly equal key and the fallback is reachable only if at least one input remains unmatched
- **AND** an omitted fallback contributes undefined for unmatched inputs and does not create an issue

#### Scenario: Unsupported or uncertain evidence

- **WHEN** a lookalike, changed signature, dynamic table, spread, unproven key or open input domain prevents proof
- **THEN** core preserves ordinary checker analysis without claiming placement from those callbacks

#### Scenario: Mixed outcomes and narrowed inputs

- **WHEN** a reachable misplaced directive is paired with an opaque or unknown callback in either order
- **THEN** exactly one original-range coverage issue for the uncertain callback accompanies placement, even if the inferred result collapses to a shared wrapper or unknown
- **AND** when flow narrows the input to a single key with a clean first match, a duplicate or fallback supplying either result contributes neither a finding nor an issue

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

### Requirement: Resolved item templates for repeated children

Before using callback results from a direct Lit `repeat` call as child outcomes, core SHALL verify the resolved item template of the selected declaration using the captured project checker. It MUST NOT infer a supported renderer from names, printed types or callback assignability alone.

#### Scenario: An altered alias still accepts a value-returning function

- **WHEN** an installed declaration preserves the usual overloads but resolves `ItemTemplate<T>` to a callback returning `void` instead of `unknown`
- **THEN** a callback returning a direct Lit reference directive and one returning a string each produce one `binding-type-unavailable` on the full child expression with no inferred placement finding
- **AND** default CLI execution succeeds while the incomplete policy can fail the same selection

#### Scenario: Supported and uncertain signatures

- **WHEN** the selected overload uses the verified item and numeric index parameters and the supported result
- **THEN** two arguments, a definite third renderer and an explicit undefined third argument retain existing renderer selection and placement behavior
- **AND** a concrete item in place of its generic parameter, an incorrect index, competing signatures, callback unions and missing return evidence cannot prove rendered outcomes

#### Scenario: A declaration changes under an unchanged call

- **WHEN** the renderer contract changes between a supported and an unsupported form in an otherwise unchanged program
- **THEN** eager and lazy analysis agree with fresh results on the new snapshot and preserve independent diagnostics
- **AND** the analyzer emits no call signature errors

### Requirement: Reachable optional repeat renderers

For a supported Lit `repeat` call in child position, core SHALL use the checker in the captured project and snapshot to determine which callbacks can supply rendered results. It MUST NOT report TypeScript call errors or infer a fallback solely from a callback name or syntax resembling Lit.

#### Scenario: An optional third callback with preserved nullability

- **WHEN** a verified repeat call receives an assignable third argument that may be a supported callback or `undefined`
- **THEN** the second callback contributes its result for the absent branch and the third callback contributes its result for the present branch
- **AND** two verified renderable results need no coverage issue, while an uncertain result in either branch leaves one incomplete check per distinct issue code on the full child expression

#### Scenario: A union contains multiple possible third callbacks

- **WHEN** strict null checks preserve nullability and the third argument of a verified repeat call is assignable to the selected overload and contains several possible function types
- **THEN** each supported function contributes its own result, preserving distinct issue codes from uncertain alternatives
- **AND** a union of callbacks returning text and numbers is renderable, and the second callback contributes only if the third argument also includes `undefined`
- **AND** a single ambiguous or generic callback retains incomplete coverage

#### Scenario: The key is or is not rendered

- **WHEN** a supported renderer is omitted or definitely undefined in the third position
- **THEN** only the second callback supplies child content
- **AND** a definite third renderer excludes the key, including after an edit from optional to definite and back
- **AND** an ambiguous callback with erased nullability retains incomplete coverage without inventing a reachable placement violation

### Requirement: Package ownership of canonical Lit tags

Core SHALL reject automatic Lit recognition when current project evidence assigns the tag declaration to a package with a conflicting name. It MUST check the owning installation even for a renamed or re-exported value. The importing package, local name or install directory alone MUST NOT override conflicting evidence.

#### Scenario: Another package occupies a Lit directory

- **WHEN** a module installed under `lit-html` or `@lit/reactive-element` resolves a matching HTML, SVG, static or CSS tag to a declaration owned by a different package
- **THEN** the conflicting export does not supply an automatic template language, static literal or contextual Lit tag
- **AND** an explicit wrapper configuration still selects its language, while copied files without a manifest remain unrecognized

#### Scenario: A barrel supplies the only route to a declaration

- **WHEN** a package entry with a conflicting ID re-exports a relative module in its own manifest directory
- **THEN** the conflicting owner prevents recognition even if the terminal edge has no ID
- **AND** a facade in a different directory that re-exports genuine Lit does not invalidate its tag or directive identity

#### Scenario: Independent installations and updates

- **WHEN** a project uses both a genuine package and an unrelated installation, directly or through a re-export
- **THEN** genuine tags retain their behavior and the same declaration paths in a different project or snapshot cannot reuse the first project's proof
- **AND** eager and lazy modes agree with fresh analysis when a package identity changes

### Requirement: Verified Lit guard results

Core SHALL use the current project checker to follow a direct, non-spread Lit `guard` call through named aliases, namespaces and re-exports when the selected call, directive wrapper and backing class establish its result. Unchanged dependencies produce no write. Only the callback result can supply a value. Dependencies MUST NOT be interpreted as rendered content.

#### Scenario: An installed guard renders a child

- **WHEN** an imported guard returns a string, a template or an array of templates and the public signature and directive behavior agree
- **THEN** a child binding is complete in eager and lazy analysis, including after a re-export
- **AND** an edit changing the return to an unknown value makes the unchanged use incomplete, with fresh analysis agreeing after the change and its reversal

#### Scenario: An earlier non-generic guard declaration

- **WHEN** a canonical non-generic guard has its established unknown callback, render and update signatures and a direct synchronous inline arrow callback
- **THEN** a verified callback result is checked in its original part, including a block returning a template and a nested Lit map
- **AND** an unknown actual return, an opaque callback or a changed, partial or hybrid declaration cannot obtain this proof

#### Scenario: A returned ordinary call

- **WHEN** a callback returns an ordinary standard library call without any candidate directive declaration
- **THEN** checking its result does not fetch the declaration source for directive identification

#### Scenario: The caller or declaration loses evidence

- **WHEN** a result is unknown, erroneous, erased to any or void, opaque, or the selected callback or directive contract cannot be established
- **THEN** an affected check stays incomplete and no ordinary write or call-argument error is invented
- **AND** a local same-name function, conflicting installation or borrowed namespace supplies no built-in evidence
- **AND** explicit generic arguments and widening cannot silently turn uncertain evidence into an accepted result

#### Scenario: An installed declaration changes but the concrete value coincides

- **WHEN** a generic callback, backing class argument, render result or update result loses the original type parameter, even if it is replaced by the current call's concrete number type
- **THEN** the unchanged numeric property write becomes incomplete and no longer supplies a binding error until the declaration is repaired
- **AND** the additional update outcome must be the canonical Lit `noChange` export, even when a nested namespace declares an identically named symbol in the same file

#### Scenario: A symbol loses its origin

- **WHEN** an unannotated synchronous arrow directly returns a genuine parenthesized or aliased sentinel widened by inference
- **THEN** the original checked unique symbol establishes the sentinel
- **AND** an ordinary foreign symbol is never a sentinel and an erased or explicitly broad symbol alone cannot prove one

### Requirement: Locally stored map directives

Core SHALL use the current checker and the original template expression to recover the placement and string outcome of a verified one-argument Lit `classMap` or `styleMap` initializer stored in a preceding unannotated local constant. It MUST NOT identify a directive from the wrapper, return type or identifier spelling alone.

#### Scenario: A constant used in one or more templates

- **WHEN** a local constant holds a direct non-spread map directive call and its only references are direct interpolations in verified Lit templates in the same file
- **THEN** a matching single interpolation in a class or style attribute receives the same string check as a direct call in each template
- **AND** an incompatible target and a misplaced directive report their existing rule IDs at the original receiving ranges, with no initializer rewrite or new quick fix

#### Scenario: Missing value evidence

- **WHEN** the binding is mutable, has a type annotation or assertion, escapes into another expression, has a conflicting use or lacks a proven call, declaration or Lit installation
- **THEN** the new route supplies no directive identity and does not erase existing incomplete coverage or other diagnostics
- **AND** a missing import remains distinct from an opaque directive result

#### Scenario: Changed contract or untrusted consumer

- **WHEN** a map class no longer renders a string or its update does not establish string and the same installation's `noChange`, or any use is passed to a noncanonical tag including an explicitly configured wrapper
- **THEN** the stored result remains unsupported without a proven placement violation
- **AND** repairing an installed declaration with the consuming source unchanged restores the checks without stale results

#### Scenario: Current usage and policy

- **WHEN** a supported initializer or a reference changes and is later restored, or the placement rule is disabled
- **THEN** eager and lazy results match fresh analysis of the same text and policy, preserve unrelated findings and use the original source ranges

### Requirement: Accessor visibility in property completion

Core SHALL use public instance member evidence for writable property suggestions independently of attribute metadata or internal state configuration.

#### Scenario: Public property suggestions and independent names

- **WHEN** a component has a protected state getter, a private reactive accessor, a getter with a private setter and a writable field
- **THEN** both property completion APIs exclude inaccessible and readonly members, preserve the writable field and do not lose an independently proven attribute name
- **AND** a visibility diagnostic retains its own declaration location

### Requirement: Independent proof of an installed element directive

Core SHALL use the actual import, checked call, installed factory, local class and canonical Lit identities in one project and snapshot to establish a no-change outcome for an explicitly element-only directive. It MUST NOT construct a replacement checker type, depend on a project-specific name, execute code or accept an unresolved wrapper on its own.

#### Scenario: Missing result wrapper with independent evidence

- **WHEN** a named import or its alias calls an installed `directive(C)` factory directly, the selected declaration refers to that same local class, and only its inline import of Lit's `DirectiveResult<typeof C>` is unresolved
- **AND** the factory and direct base resolve through genuine Lit, the constructor rejects other part kinds, and the overridden update has a verified `typeof noChange` result corroborated by the installed implementation
- **THEN** a single element expression has a known no-change outcome with or without the wrapper dependency
- **AND** TypeScript's own declaration diagnostics and the consumer's original program stay unchanged

#### Scenario: A conditional selects a sentinel

- **WHEN** either arm of an element conditional is such a verified direct call and the other is a verified `nothing` or `noChange` from the same Lit installation
- **THEN** both branches are supported even if the missing wrapper erases the type of the whole conditional
- **AND** a local symbol, unknown branch, unrelated helper or different installation cannot take the sentinel's place

#### Scenario: Insufficient proof

- **WHEN** the binding has a different factory, a shadowed import, a conflicting or absent guard, visible additional writes, an unknown or erroneous effective update, an unsupported signature, an optional call, a spread, or no matching installed export
- **THEN** the new route supplies no outcome and existing incomplete coverage or other diagnostics remain on the original UTF-16 range
- **AND** repairing an unresolved wrapper alone never proves an unknown update or an opaque directive

### Requirement: Reuse completed element outcomes under the same source evidence

Core SHALL avoid repeating installed factory verification for a previously proven element expression with the same verified source inputs on the same project and snapshot. Only the exact original expression with a fully proved no-change outcome, optionally paired with a verified Lit sentinel, qualifies. Reuse MUST NOT establish compatibility in any other part or change how a rule or coverage issue is evaluated.

#### Scenario: An unchanged element is analyzed again

- **WHEN** a directly verified installed directive call, or a conditional with a verified sentinel alternative, is checked again at the same element expression under unchanged source evidence
- **THEN** the semantic pass can reuse the completed result without repeating factory resolution or module-mode queries
- **AND** current rules still run for independent expressions, including a different use of the same imported name

#### Scenario: A declaration, installation or consumer changes

- **WHEN** the program, resolved package evidence or installed sources change, or a different project uses the same source text
- **THEN** the earlier proof cannot be used even at the same file offset or through the same public name
- **AND** a modified guard, an unavailable implementation and a repaired dependency produce the same diagnostics and coverage as fresh analysis in both discovery modes

#### Scenario: An unchanged lazy scope produces a new generation

- **WHEN** lazy admission or enrichment changes the registry generation without changing the source evidence
- **THEN** a verified element outcome can be reused for the original node
- **AND** ordinary generation checks still apply to all pending work, results and feature queries

#### Scenario: A later failure discards staged evidence

- **WHEN** a file finishes checking its element expression and a sibling, contextual check or final operation fails, is cancelled or is superseded before batch publication
- **THEN** the batch publishes no element proofs alongside its discarded results
- **AND** an independent retry on the same source evidence verifies the call again before any successful reuse

#### Scenario: A check is uncertain or interrupted

- **WHEN** either branch lacks complete evidence, an alternative requires a native type, or verification fails or is interrupted
- **THEN** no such result is shared across checks
- **AND** cancellation and supersession still reject the affected batch without sharing its pending work, checker objects or diagnostics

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
