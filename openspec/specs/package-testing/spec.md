# package-testing Specification

## Purpose

Defines the initial smoke tests and independent test commands for the analyzer and CLI packages.

## Requirements

### Requirement: Analyzer package contract tests

The analyzer tests SHALL import the package through its public exports, verify `analyzerPackageVersion` equals the version in the synchronized package manifest, and typecheck usage of `AnalyzerConfig`, `SourceRange`, `AnalyzerDiagnostic`, `AnalyzerCodeFix`, and `AnalyzerCodeFixAction`.

#### Scenario: Analyzer contract is consumable

- **WHEN** the analyzer package tests run after a build
- **THEN** the public import, version, and TypeScript contract checks pass

### Requirement: CLI package contract tests

The CLI tests SHALL import the package through its public exports and run its bin with `--version`, verifying no runtime module exports, exit code 0, empty stderr, and `ts7-lit-analyzer <manifest-version>` on stdout. They SHALL also exercise the built executable on project inputs independently of the legacy fixture installation.

#### Scenario: CLI interfaces are consumable

- **WHEN** the CLI package tests run after a build
- **THEN** the public module and executable checks pass

#### Scenario: Default invocation analyzes files

- **WHEN** the built executable runs with no arguments in a configured fixture with an incompatible binding outside `src`
- **THEN** it analyzes the current directory and reports the binding error with exit 1

### Requirement: Standalone CLI diagnostics

The packaging suite SHALL install the actual packed CLI and its production dependency graph in a clean standalone consumer. The installed command SHALL run from the consumer directory without workspace resolution, a pre-generated manifest or an independently installed legacy analyzer.

#### Scenario: Check installed artifacts

- **WHEN** the installed command runs with `--version` and then with a valid numeric binding in the standalone project
- **THEN** the version check succeeds and the analysis reports zero problems with exit 0 and empty stderr

#### Scenario: Execute real analysis outside the workspace

- **WHEN** the same installed command checks a string assigned to the numeric `count` property
- **THEN** it exits 1 with empty stderr and reports `no-incompatible-type-binding` at the exact `count` range from the consumer file

### Requirement: Independent test commands

Each package SHALL expose `test` and its applicable functional categories. The only named root suites SHALL be `test:unit`, `test:integration`, `test:e2e` and `test:perf`. Root `test` SHALL prepare artifacts and each required frozen fixture once and run all functional suites, including the real editor, offline consumer, VSIX and CLI and editor comparisons on saved files. Performance measurements and historical comparisons SHALL remain independently selectable.

#### Scenario: Run one package suite

- **WHEN** a contributor runs `pnpm --filter <package> test`
- **THEN** current artifacts are built and only that package's tests run

#### Scenario: Run a package independently

- **WHEN** a contributor runs `pnpm test` from a package directory
- **THEN** the package prepares its inputs and selects all its functional tests using local configuration
- **AND** other packages may be built as dependencies but their tests do not run

#### Scenario: Run package suites across the workspace

- **WHEN** the workspace runs a named functional suite shared by packages
- **THEN** pnpm invokes matching package scripts one package at a time in dependency order
- **AND** each package controls its own worker pool and test discovery
- **AND** workspace tests run separately without rediscovering package tests

#### Scenario: Validate production output

- **WHEN** typechecking and building complete
- **THEN** TypeScript tests and helpers are typechecked and no test files appear in `dist/`
- **AND** missing production entries fail public and installed checks even if sources exist

#### Scenario: Run standard workspace tests

- **WHEN** a contributor runs root `pnpm test`
- **THEN** unit, integration and end-to-end checks run against prepared artifacts without running the legacy analyzer or benchmarks
- **AND** after one build and one reference setup, pnpm starts two independent queues
- **AND** one queue runs the extension package followed by CLI and editor comparisons, with at most one editor scenario active
- **AND** the other runs workspace unit, integration and offline installation checks followed by the other packages serially in dependency order
- **AND** every selected suite runs once and the command waits for both queues, failing if either fails

#### Scenario: Stop a desktop driver

- **WHEN** a desktop driver stalls during launch, a check or teardown, or its test is cancelled
- **THEN** the owning test fails within a bounded deadline and stops the driver and its editor and language server descendants before releasing the temporary profile
- **AND** valid sequential SDK and reload phases can use their full individual budgets without exhausting the enclosing test deadline

#### Scenario: Run a named suite

- **WHEN** a contributor runs `test:unit`, `test:integration`, `test:e2e` or `test:perf`
- **THEN** only the selected suite and its prerequisites run

#### Scenario: Run a performance comparison

- **WHEN** a contributor compares two compatible revisions
- **THEN** the same source trial and fixture run in both builds against each revision's own analyzer and discovery artifacts
- **AND** setup stays outside the measured intervals and the reported operations, sample counts and independent work counters are preserved

#### Scenario: Run product end-to-end checks

- **WHEN** a contributor runs root `pnpm test:e2e` or the full functional suite
- **THEN** each package that declares `test:e2e` selects its own scenarios once against prepared artifacts and runs each once unless a failed native editor scenario qualifies for a CI retry
- **AND** the workspace verifies offline installation and CLI and editor agreement once

#### Scenario: Focus on one product

- **WHEN** a contributor runs `pnpm --filter <product> test:e2e`
- **THEN** the selected package prepares its prerequisites and runs its end-to-end scenarios independently
- **AND** selecting the CLI requires no desktop

#### Scenario: Run without a desktop

- **WHEN** a contributor runs the documented desktop-independent checks
- **THEN** unit, desktop-independent integration, CLI and offline consumer tests run without starting VS Code
- **AND** newly added tests in the supported locations are discovered or reported as unassigned

#### Scenario: Exercise extension integration

- **WHEN** a contributor runs the extension integration suite
- **THEN** Vitest discovers and runs the selected TypeScript tests inside one real Extension Development Host with the editor API
- **AND** an empty selection, failed test or unhandled error fails the command

#### Scenario: Select desktop end-to-end checks

- **WHEN** a contributor selects extension E2E tests through Vitest
- **THEN** the selected drivers exercise the real editor without compiling test sources ahead of time
- **AND** each scenario preserves its required initial workspace, profile, SDK and activation state

### Requirement: Reproducible editor integration

The project SHALL provide a local real Extension Development Host suite with pinned VS Code, native-preview and TypeScript `7.1.1-rc`. It SHALL verify the running combination and actual API pipe, using isolated user data and extension directories. A missing prerequisite, incompatible runtime or unproven synchronization MUST yield an explicit failed verification and a reproducible blocker.

#### Scenario: Explicit SDK selection

- **WHEN** the suite launches with native-preview bundling a different TypeScript version
- **THEN** it selects the pinned package in the isolated profile and asserts the exact active SDK version on initialization and after restart
- **AND** a test with an older selected SDK verifies rejection and recovery independently of the pinned success case

#### Scenario: End-to-end editor behavior

- **WHEN** the named editor suite runs with the pinned combination
- **THEN** it exercises the real Problems collection, property completion, hover, definition, cross-document unsaved edits, synchronization lag, cancellation, stale responses and server restart
- **AND** standalone LSP probes, spawned sessions, mock providers or a disabled native-preview extension cannot satisfy these checks

### Requirement: Cross-package diagnostic parity

The repository SHALL own the comparison between the built CLI and the real VS Code Problems collection in a root `tests/` integration test. The extension package and its test suites MUST work without building, importing or executing the analyzer CLI or reading its output.

#### Scenario: Compare a single saved binding

- **WHEN** the root parity test runs both products against the same saved `src/incompatible-type-binding.ts` in the same configured project
- **THEN** it checks that the CLI exits with status 1 and both products report exactly one error for the same file, UTF-16 range, severity, rule ID and message
- **AND** it accounts for one-based CLI coordinates and zero-based VS Code positions
- **AND** the root editor suite includes this comparison

#### Scenario: Test the extension independently

- **WHEN** the provider or installed VSIX tests run with the extension prerequisites and no analyzer CLI build
- **THEN** they verify the expected diagnostic directly from Problems

#### Scenario: Exercise six saved dependency states

- **WHEN** a configured consumer loads a local dependency with no manifest, a complete mapping, a valid partial manifest omitting the mapping, a stale alias contradicted by installed JavaScript, malformed JSON or a manifest as the sole source of the mapping
- **THEN** the built CLI and real editor run on unchanged saved bytes with the same rule profile in each case
- **AND** the comparison checks all findings by file, UTF-16 range, severity, rule ID and message, the expected CLI status and the expected incomplete coverage separately from Problems
- **AND** each state has independent expected outcomes so a shared omission or an extra finding fails the comparison

#### Scenario: Confirm the installed alias after discovery

- **WHEN** the installed implementation proves the attribute and String conversion and the checker supplies a finite string union
- **THEN** the tests verify the invalid literal, valid control, current alias and value suggestions across the first five states
- **AND** a conflicting stale spelling supplies no verified alias or navigation target after publication

#### Scenario: Check a manifest without runtime proof

- **WHEN** only the manifest links the attribute to a declared property and no installed implementation supplies a conversion
- **THEN** the tests verify that the attribute is recognized, an unsupported conversion remains incomplete, and an incompatible property write still uses the declaration type
- **AND** no conversion-dependent values are offered and navigation for the verified binding selects the declared field
- **AND** a manifest member with no matching declaration supplies no verified property, type or definition after publication

### Requirement: Runtime-complete VSIX

The packaged desktop extension SHALL bundle its production JavaScript dependencies, including the pinned TS7 client, into one entry with only `vscode` and Node built-ins external. It SHALL preserve required license notices, declare the external native-preview extension dependency and omit the native compiler. Verification SHALL install the built VSIX into an isolated profile outside the repository and exercise the installed entry point without access to workspace package resolution.

#### Scenario: Installed artifact performs analysis

- **WHEN** the packaged extension runs with its declared external prerequisite and the selected SDK in an independent fixture
- **THEN** Problems contains exactly one `no-incompatible-type-binding` error on `count` at (5, 3)–(5, 8) with the expected message
- **AND** completion, hover and definition are available and correcting the binding clears the error
- **AND** the installation contains no external links back to the checkout and needs no development build or post-install package manager

#### Scenario: Broken deployment

- **WHEN** a runtime npm import remains external, a required license is missing, or the VSIX omits the native-preview dependency declaration
- **THEN** packaging verification fails even if the development-host tests passed

### Requirement: Reproducible registration and reference evidence

The root parity suite SHALL verify saved bindings without a manifest across both hosts. It SHALL distinguish logical cancellation from native cancellation.

#### Scenario: Independent registration forms

- **WHEN** a numeric count property is registered only by a Lit decorator, a direct global definition or an HTMLElementTagNameMap entry
- **THEN** each case has a distinct tag and reports the same single invalid binding in the real CLI and Problems with a valid numeric control
- **AND** matching file, UTF-16 range, severity, rule and message are checked against expectations

#### Scenario: Referenced source changes

- **WHEN** an app consumes a component from a referenced project
- **THEN** both hosts verify the saved binding and the editor observes the unsaved type change and revert
- **AND** cancelled and stale work cannot publish an obsolete result and subsequent queries succeed

### Requirement: Reproducible local host measurements

The local runner SHALL offer opt-in CLI and VS Code scenarios that validate results and measure user-visible work separately from instrumented observations. Reports SHALL distinguish workload, process ownership and unsupported metrics.

#### Scenario: Same CLI selection with different project scope

- **WHEN** the same file is selected in minimal and full legacy configurations
- **THEN** report fresh process time through exit and check the same expected diagnostic and status with each configuration
- **AND** report instrumented work separately for each configuration

#### Scenario: Real editor latency

- **WHEN** the pinned editor benchmark runs in isolated profiles
- **THEN** distinguish startup, first correct Problems, warm hover, definition, completion and edit to fresh results
- **AND** reject missing prerequisites or incorrect responses

#### Scenario: Comparable evidence

- **WHEN** a benchmark finishes
- **THEN** expose raw samples, environment, medians, MAD and repeated-operation p95 in machine-readable output
- **AND** report measured memory, request and payload counters with scope and label unavailable observations explicitly
- **AND** never attribute shared process memory to one project or whole-session counters to individual commands

### Requirement: Installed template language assets

The desktop VSIX SHALL contain its declared grammar assets, required third-party licenses and attribution and all runtime data needed for offline HTML documentation. Verification MUST detect missing or broken contributions independently of a successful development build.

#### Scenario: Clean installation and disconnected analysis

- **WHEN** the packaged artifact is installed in an isolated profile outside the checkout with the declared prerequisite, without the legacy Lit extension and before compatible analysis is ready
- **THEN** the installed grammar contributions produce the expected HTML, CSS and host expression scopes on positive and negative controls
- **AND** the verification distinguishes actual editor highlighting from merely finding files or reading a manifest

#### Scenario: Incomplete package

- **WHEN** the archive omits a required injection or included grammar, references a missing local asset, lacks attribution or loses required offline documentation
- **THEN** the package check fails even if the development extension can still access checkout files

### Requirement: End-to-end evidence for Lit editor features

Verification SHALL exercise actual provider results and coexistence in an isolated Extension Development Host using the pinned SDK. Shared saved-file diagnostics SHALL also be compared with the CLI from a root integration test.

#### Scenario: Commands, ranges and coexistence

- **WHEN** the suite exercises all supported completion families, typed hovers and definition links
- **THEN** it checks applied text, exact origin and target selections, literal sets independent of order, documentation safety and TypeScript expression results before and after restart
- **AND** it distinguishes Lit contributions from built-in answers and fails on duplicate results or a missing provider

#### Scenario: Accept literal choices in the real editor

- **WHEN** core and the isolated Extension Development Host exercise direct and aliased numeric and boolean unions, string and numeric enums, ordinary attributes, toggles, textual booleans and unknown inbound converters
- **THEN** the suite verifies exact offered and excluded sets and accepts the supported choices through the editor's suggestion commands
- **AND** the resulting source and converted values agree with the fixture expectations, including the distinction between presence and textual false

#### Scenario: Encoded values survive editor acceptance

- **WHEN** the suite accepts literals containing single and double quotes, backticks, `${x}`, backslashes, entity-like text and CRLF in both quote styles and a safe unquoted value containing whitespace
- **THEN** it compares the entire resulting file with independently expected source, checks cooked template segments and the HTML-decoded static value, and verifies unchanged element, attribute and expression structure
- **AND** it confirms unsafe candidates are absent, including an empty unquoted choice and a value containing NUL
- **AND** listing candidates or replaying a replacement manually cannot establish editor acceptance

#### Scenario: Equivalent diagnostics

- **WHEN** the core, CLI and Problems analyze the same saved fixture with a default warning, an error and a suppressed finding
- **THEN** normalized file, UTF-16 range, severity, rule, message and suppression agree, and an unsaved fix affects only the editor until saved
- **AND** the extension package remains independently testable without importing or invoking the CLI

#### Scenario: Exercise a claimed rename across disk changes

- **WHEN** an isolated editor requests a local tag rename on a verified global map key with a read-only participant, a participant changed during validation or a matching consumer added during validation
- **THEN** each case verifies the intended precondition and requires the actual command to return an empty edit
- **AND** the two in-flight checks independently confirm that the mutation occurred on a valid plan before normal watcher delivery
- **AND** after reconciliation a fresh request includes the full current set of occurrences, including the new consumer

### Requirement: Production editor batch and reuse measurements

The project SHALL provide repeatable comparisons of time to correct Problems for one and four open consumers through the production editor path. Separate work observations SHALL count actual checks independently of API calls, retries, starts and fully accepted publications.

#### Scenario: Compare equivalent selections

- **WHEN** the same controlled edits run on the starting revision and the candidate with one or four consumers in a clean host
- **THEN** both runs report latency to correct Problems across the entire selection, variation and per-project work for identical expected diagnostics
- **AND** the candidate demonstrates one pass per eligible file on the final generation and zero extra checks in the independent control

#### Scenario: Exercise warm queries and invalidation

- **WHEN** completion, hover and definition alternate across warm A and B before and after enrichment, a disk edit, a referenced edit and a restart
- **THEN** each transition first proves fresh Problems and provider results, then the stable query phase records zero additional template rule passes
- **AND** cancellation and deliberately late answers cannot replace newer results

### Requirement: Packaged documentation navigation

The installed extension SHALL expose the same JSDoc navigation as the development host.

#### Scenario: A component has no field for its documented attribute

- **WHEN** a user invokes Go to Definition on the attribute and a documented event
- **THEN** the installed provider selects the correct names inside the original JSDoc tags

### Requirement: Reproducible dependency recovery across hosts

The repository SHALL verify recovery with self-contained built dependencies, the actual CLI, a real isolated Extension Development Host and the installed VSIX. Evidence SHALL separate project membership, registry facts, diagnostics and provider results. Work measurements SHALL distinguish cold reads from stable warm requests.

#### Scenario: Positive and negative package controls

- **WHEN** a linked package and an installed equivalent expose an unregistered base, a direct subclass, a constructor intersection and a renamed re-export
- **THEN** tests cover declaration-only, explicit JSDoc, complete and partial manifests, compiled JS and contradictory artifacts
- **AND** they verify exact attribute names, omitted names, value choices, documentation, definition selections and CLI to Problems parity
- **AND** the installed extension can recover a supported alias without running dependency code

#### Scenario: Repeated consumers share verified evidence

- **WHEN** one and four consumers alternate warm hover, completion and definition after the same stable enrichment
- **THEN** instrumented checks record no additional supplemental file reads, parsing, template rule passes or dependency projects
- **AND** the first request after a changed artifact refreshes affected evidence before returning a current result
- **AND** comparison reports include project counts, reads, bytes, cold and warm timings and rejected stale work

#### Scenario: Regression matrix for evidence precedence

- **WHEN** a built package keeps byte-identical declarations with a field-linked `@attr appearance` and an independent standalone documented attribute while JS renames the field binding
- **THEN** tests cover both alias lookup orders, eager and lazy views, fresh and refreshed discovery, CLI reports and real host commands
- **AND** they verify exact names, hover, F12 selections, absence of stale JSDoc links and the configured unknown-attribute outcome
- **AND** the same matrix with only CEM evidence compares no implementation, unsupported standard decorators, denied reads, contradictory JS and recovery after replacement

#### Scenario: Compiled default naming controls

- **WHEN** the same declared `readOnly` property is packaged with `@property()`, `@property({attribute: true})`, an explicit mixed-case alias or no reactive evidence in separate cases
- **THEN** the tests verify exact binding lookup and completion in eager and lazy modes, retained declaration spelling and type, and no inferred attribute in the last case

#### Scenario: Recovery shares a bounded checker run

- **WHEN** one or four consumers analyze a built package and query it repeatedly
- **THEN** instrumentation counts actual TS7 Program creation and release separately from consumer results and verifies zero additional warm builds
- **AND** a provider without Lit can use recovery without a dependency on concrete strategies

#### Scenario: Derived-only and mixed dependency controls

- **WHEN** a derived component inherits a public field from an unregistered base through an exported subpath
- **THEN** CLI and real editor checks use just the derived import, confirm the applicable binding and missing conversion handling, and check editor completion, hover and exact F12 selection in the base
- **AND** tests compare absent, opaque, malformed, denied and supported JS, mismatched source paths among valid records, verified rename and disablement, both lookup orders and changes to a nested package with a second installed copy
- **AND** map `@demo/base-kit/components/base.js` to `types: ./dist/base.d.ts` and `default: ./dist/base.js`, omit or stale the manifest superclass, and compare derived-only and direct imports of the same base in lazy and eager modes in both lookup orders for alias, provenance, coverage and F12 on `Base.variant`
- **AND** directly import a differently aliased copy from the app while the derived declaration resolves a nested copy and verify that changing just the nested JS or CEM updates only its consumers

### Requirement: Declaration map navigation across distribution layouts

The repository SHALL exercise real compiler-emitted declaration maps, linked and installed packages, and a declaration-only control. Tests SHALL distinguish canonical analyzer results, CLI findings, development host links and installed VSIX behavior. They SHALL verify actual file identities and UTF-16 spans, including fallback, and confirm that navigation keeps the consumer isolated.

#### Scenario: An independently built package has several consumers

- **WHEN** consumers use multiple dependencies, including a re-exported subclass, an unregistered base and a constructor intersection with separately emitted declarations
- **THEN** the real Extension Development Host checks mapped and fallback links, origin, full target and selection for direct and inherited uses
- **AND** tests cover relative and absolute roots, a linked package, a copied package, missing sources and declarations installed without runtime artifacts

#### Scenario: The author edits before rebuilding

- **WHEN** an external source adds a property or changes only its Lit alias without a rebuild
- **THEN** CLI selection, diagnostics, Problems, hover, completions, value choices and available binding names continue to reflect the installed package
- **AND** the additional field or alias cannot acquire a definition through the map alone
- **AND** after rebuilding, tests verify the new installed behavior even for byte-identical declarations and reject obsolete requests

#### Scenario: The packaged extension runs outside the repository

- **WHEN** an isolated installation navigates a mapped inherited field, a named documentation target and a declaration with an unusable map
- **THEN** its links match the development host and the VSIX contains required runtime code, licenses and notices without repository dependencies

#### Scenario: Navigation costs are observable independently

- **WHEN** measurements compare a declaration-only control with mapped dependencies for cold analysis and repeated F12 requests across shared consumers
- **THEN** results distinguish startup, first and repeated requests, map and source reads, bytes, parsing, native operations and project counts
- **AND** an ordinary run collects no benchmark instrumentation and a navigation request creates no extra project

#### Scenario: Compiler output has only block mappings for documentation

- **WHEN** the installed extension and the development host navigate an inherited documented event using an unmodified compiler-emitted declaration map
- **THEN** both select the verified original tag name and preserve its template origin
- **AND** regression tests verify fallback on invalid block or owner evidence and preserve existing exact name links

### Requirement: Standalone configured CLI

The packaging suite SHALL exercise the installed executable with only its production graph and a self-contained consumer. It MUST demonstrate configuration, diagnostic parity, status and output routing without workspace resolution, VS Code, a legacy analyzer or any installed language service plugin.

#### Scenario: An installed executable reads inherited settings

- **WHEN** a nested working directory runs the installed command with an explicit project that extends a JSONC base containing a `ts7-lit-analyzer` entry and local HTML data
- **THEN** the configured wrapper tag, HTML vocabulary and overridden diagnostic level apply without installing that plugin
- **AND** the same selected files, rule IDs, messages, severities, UTF-16 ranges and coverage agree with directly configured core results
- **AND** an unrelated plugin with a detectable initialization side effect is never executed

#### Scenario: CI controls survive packing

- **WHEN** the installed command runs a warning-only fixture with `--max-warnings 0 --quiet --out-file result.md --format markdown --debug`
- **THEN** status is 1, the file contains the warning total and explains the limit, stdout is empty and debug details appear only on stderr
- **AND** an issues-only invocation changes from 0 to 1 with `--fail-on-incomplete` without changing the issue classification
- **AND** an unsupported setting subsequently returns 2, identifies the setting and preserves the earlier report

#### Scenario: Protect inputs through the installed command

- **WHEN** the installed command targets each of a selected source, the project tsconfig, a direct base, an overridden transitive base and a local HTML data file as its report destination
- **THEN** each attempt returns 2, names the conflict on stderr, leaves stdout empty and preserves the input bytes and link entries
- **AND** the suite repeats these checks through normalized paths, symlinks, symlinked directories and hard links where supported, recording unavailable link modes explicitly
- **AND** a later selected source remains protected when an earlier error triggers `--fail-fast`
- **AND** a distinct existing report is atomically replaced on a completed check, including status 1, and an induced replacement failure preserves its previous bytes without temporary residue

#### Scenario: Default behavior remains independent

- **WHEN** the same consumer removes analyzer configuration and invokes the command without policy flags
- **THEN** existing clean and incompatible numeric binding cases retain their statuses and exact ranges and help and version still run from outside a project

### Requirement: Warm template typing measurement

The project SHALL measure tag and event completion after edits separately from unchanged requests in a real Native Preview Extension Development Host.

#### Scenario: Type and erase in a render method

- **WHEN** a benchmark warms a component using a packaged JS binding, a global tag map and a substitution, then types and deletes tag and event characters
- **THEN** correct completion results, cold and unchanged controls, median, p95 and variability are observable
- **AND** separate instrumentation reports index work, resolution checks, class collection, record identity, supplemental parses, source transfers by kind and client traffic
- **AND** identical series on bc70559 and the candidate demonstrate a repeatable reduction for both tags and events measured from edit to a correct result for the current version, excluding stale or empty answers

### Requirement: Cold discovery work controls

The repository SHALL compare heavy and small configured projects without changing selected CLI diagnostics, ranges, input count or status.

#### Scenario: One selection in projects with different dependency cost

- **WHEN** the same file is checked with and without a heavy import in a separate configured root
- **THEN** serial trials measure cold latency, source transfers, requests, bytes and materialized nodes separately from memory sampling
- **AND** repeated base and candidate trials of the 29-root one-import control show fewer transferred source trees, fewer materialized nodes and lower cold median latency while the empty-root control keeps identical selection, diagnostic location, file count and exit code
- **AND** checker-backed regression tests compare indexing and invalidation with the full traversal

#### Scenario: Editor controls use the real project

- **WHEN** a user opens A then B and edits A in a real Extension Development Host
- **THEN** a registration in an unopened module remains available and measurements distinguish the first index, successor work and transfers
- **AND** project references, unsaved edits, stale rejection and current diagnostics remain covered

### Requirement: Library transfer regression controls

The real editor driver SHALL separate ordinary latency and instrumented work in the A, A+B, edit A sequence.

#### Scenario: Compare resident refresh costs

- **WHEN** serial trials on equivalent setups open A, open B and edit A
- **THEN** they distinguish total and distinct standard library transfers, duplicates, materialized library nodes and binary payload bytes per step from client requests, total traffic, materialized nodes, shared RSS and registry reuse
- **AND** B shows repeatable reductions in duplicates, received bytes and median latency without shifting preload to A or repeated work to the edit, with separate comparisons of A, edit and shared host memory

#### Scenario: The checker can still request DOM and iteration types

- **WHEN** a separate functional fixture uses an ordinary DOM property, Element.textContent with different read and write types, and an iterable binding across a refresh
- **THEN** current diagnostics and provider results agree with the canonical checker and on-demand reads remain available
- **AND** under strict null checks the textContent setter accepts null and rejects a number and hover includes both string and null from that setter
- **AND** results after a server restart agree with fresh admission

### Requirement: Independent project responsiveness in VS Code

The Extension Development Host SHALL verify progress and validity using two independent configured projects on a real connection.

#### Scenario: B responds before A drains

- **WHEN** a real hover result in A is withheld after native completion and its token is cancelled
- **THEN** a current hover and completion and a fresh scheduled diagnostic for B are verified before releasing A
- **AND** the driver reports first response and completion latency and peak live sessions separately from the ordinary editor measurements and the controlled hold

#### Scenario: Concurrent use of the shared client

- **WHEN** a canonical read on A overlaps an independent snapshot acquisition and query for B on the supported client
- **THEN** each result belongs to the expected project and releasing B's temporary snapshot leaves A usable
- **AND** the controlled provider case separately verifies cancellation before release, a finite baseline hold, and a fresh B diagnostic after an onType edit without another provider or an idle flush

### Requirement: Bundled Boolean binding coverage

Tests SHALL exercise consumer-facing bundled bindings with declaration-backed ownership and no manifest.

#### Scenario: Binding names on a derived element

- **WHEN** a verified bundled base provides Boolean fields and the derived component is the only import in a consumer
- **THEN** ordinary and toggle completions expose eligible names, assigned names are excluded, and navigation reaches the correct declaring base
- **AND** eager, lazy, CLI and VS Code use the same confirmed facts and preserve negative controls

#### Scenario: The helper alone changes

- **WHEN** a verified helper is modified or denied, then restored without changing the importing JS or declarations
- **THEN** a live view agrees with fresh collection, rejects stale toggles, preserves independent property navigation and recovers after restoration
- **AND** an applicable CEM alone can retain a name without proving its Boolean conversion

### Requirement: Event-driven editor performance controls

The repository SHALL exercise a realistic edited component and collect work counts separately from uninstrumented timings. Performance checks MUST verify results and measurement integrity. They MUST NOT impose fixed performance expectations on either revision. Single runs SHALL record observations. Comparisons SHALL show changes in timing, memory and work for human review.

#### Scenario: Warm typing and deletion

- **WHEN** the editor inserts and deletes characters in tag, event, attribute and property names after analyzing a configured class with its own reactive field and a packaged dependency
- **THEN** each result is current and the control records metadata queries, registration and framework scans, module resolution checks and dependency JS parses
- **AND** cold, edited and unchanged requests are measured separately with median, p95 and variability, with sustained deletion and cancellation checked independently

#### Scenario: An external change follows local reuse

- **WHEN** the consumer is unchanged and a dependency changes after a sequence of local edits
- **THEN** the real editor refreshes its observations and reaches the same applicable result as a fresh analysis with the changed dependency
- **AND** CLI tests run independently of editor events and preserve status, selection, diagnostics and coverage

#### Scenario: Regression budgets apply to useful results

- **WHEN** the default typing benchmark runs in the real Extension Development Host
- **THEN** it checks the delivered item and replacement range and fails if a result, timing sample or required work counter is missing or invalid
- **AND** time to a current completion is independent of the later verification of current diagnostics
- **AND** slow but valid cold, warm and deletion samples retain their medians and p95 for inspection without failing either side of a comparison

#### Scenario: Candidate editor recovery and reuse

- **WHEN** a candidate-only editor run holds the first discovery snapshot pending and types a tag prefix across successive document versions
- **THEN** after release the current prefix offers local, dependency and unopened tags without another edit
- **AND** opening the imported definition after closing and navigating back allows the first completion request to replace the current tag
- **AND** local tag edits, rapid event edits, closing after the import settles and querying its definition do not rebuild the registration index or parse dependency JavaScript again
- **AND** the candidate separates JS paths parsed in an earlier checkpoint from duplicate parses within an import transition, rejects duplicates within that transition and reports navigation work through idle
- **AND** these assertions run independently of paired timing decisions

#### Scenario: Another keystroke follows the response

- **WHEN** the benchmark sends the next edit immediately after the previous valid answer, without waiting for rule completion, and then erases a binding name in a burst
- **THEN** the benchmark tracks the entire sequence including cancelled work, validates the final diagnostic state and measures the latency of each edit and of the final response from the last submitted edit

#### Scenario: A local comparison has both analyzers available

- **WHEN** the same source, positions and edits are exercised against the legacy plugin and the candidate in alternating fresh editor profiles
- **THEN** compare time to correct tag, event and property names separately for insertion and deletion, with the current version and replacement checked
- **AND** require lower median and p95 edit latency for each common case and report cold and unchanged controls separately
- **AND** a missing, incorrect or unmeasured result cannot count as a win

#### Scenario: Delete a complete binding

- **WHEN** the driver erases a full binding including a property read interpolation at key repeat speed, crossing a maximum-wait boundary
- **THEN** the editor reaches a correct final state without rebuilding unchanged dependencies, consuming a stale checker handle or postponing the next eligible update indefinitely

#### Scenario: New component demand and stable membership

- **WHEN** an edit first requests properties of an indexed dependency, or a scoped package export switches between two existing declaration files behind a nested manifest
- **THEN** the host verifies the new name and range and measures newly demanded collection separately from repeated work
- **AND** the redirect test verifies identical program membership and observes both directions without saving or editing the consumer

#### Scenario: An automatic suggestion becomes available

- **WHEN** an active editor receives a binding prefix after whitespace, an event marker, a property marker or a toggle marker before earlier work finishes
- **THEN** measure the last character through the verified provider list requested by the extension's automatic continuation, including its delay
- **AND** a missing handoff, incorrect name, incorrect replacement or a missing measurement fails the typing check
- **AND** the measurement excludes rendering and physical keyboard input

#### Scenario: An edited literal with a second tab open

- **WHEN** the real host replaces a literal in A after A and B have both reported binding errors
- **THEN** the editor discovery control verifies the new Problems text in A, the unchanged error and range in B and records checked files, resolutions, dependency collections and registration scans

#### Scenario: The host and core share markup name syntax

- **WHEN** an isolated consumer loads the packaged core and its server entry point
- **THEN** the core entry provides the markup completion name predicate for complete names, initial characters and continuations
- **AND** the runtime server entry still exports only the connection factory and synchronization error

#### Scenario: An installed implementation is replaced by a link out of its package

- **WHEN** a regular JavaScript implementation becomes a link to the current editor document
- **THEN** the host withdraws the untrusted alias from completion, hover and navigation while preserving the property diagnostics
- **AND** restoring the original output restores the alias without reopening the consumer

### Requirement: Reproducible editor change and work controls

The workspace SHALL test warm project updates using real canonical programs, independent work counts and an Extension Development Host. It SHALL detect accidental dependence on project size, stale results and regressions in response time separately.

#### Scenario: Exercise an ordinary TypeScript editing session

- **WHEN** a configured project contains a global map, unrelated declarations and packaged dependencies and the editor changes TypeScript before and after a template, types incomplete code, repairs it, changes an API, edits markup and repeats queries
- **THEN** the fixture verifies current results and reports timing and discovery deltas separately
- **AND** the comparison identifies work on changed sources and necessary consumers, with unchanged dependencies, import checks, transfers and registrations observed independently
- **AND** timed runs exclude instrumentation and retain existing template, deletion, automatic and cold controls

#### Scenario: Increase unrelated project size

- **WHEN** the same representative edits run with different numbers of unrelated files and components
- **THEN** the report compares metadata queries, import checks, framework scans and declaration collections for matching edits
- **AND** the tests verify both a local edit and a real semantic change against fresh results along with an independent identity control
- **AND** counters distinguish actual module, edge, export and framework visits from membership listing and materializing the public result

#### Scenario: Audit activity in a debug log

- **WHEN** the extension runs a debug session with open, edit, unchanged query, navigation, overlapping requests, cancellation and save
- **THEN** the captured work summaries distinguish the responsible files, useful results and skipped work
- **AND** tests verify representative work counts against independent observations and verify that normal logging omits the new tracing and instrumentation while retaining lifecycle, error and coverage events

#### Scenario: Reproduce the editor workload locally

- **WHEN** a contributor runs the preparation command with a new or empty destination and the pinned fixture dependencies installed
- **THEN** it creates a runnable local workspace with independent consumers, a configurable unrelated graph and compiled packages without contacting external services or replacing existing files
- **AND** the manual and automated cases cover an inherited component across package exports, declaration and source navigation, JS binding recovery, independent manifest evidence and a conflict with confirmed JS
- **AND** source navigation does not add the upstream TypeScript source as a consumer input

#### Scenario: Verify release behavior

- **WHEN** the complete extension is installed in a separate profile
- **THEN** the editor still provides working diagnostics, hover, navigation and completion with a current SDK
- **AND** a separate CLI run over the saved sources checks selection, diagnostic rules, messages, ranges, incomplete coverage and status independently of unsaved editor text

#### Scenario: An independent editor comparison

- **WHEN** a contributor has local copies of both extensions, the selected editor and the pinned fixture packages
- **THEN** the report provides commands to run both analyzers serially in new profiles on the same public workload with a configurable graph, real Material Web imports and compiled inherited components
- **AND** reported samples require the expected name and replacement, distinguish cold, repeated and edited requests and disclose retries, timing boundaries and differences from the application workload

#### Scenario: Reload with already open editors

- **WHEN** a local editor test restores a window with an active consumer and additional project tabs in a separate profile
- **THEN** it checks passive analysis, first definition and event completion, tracks time from reload separately from opening a file, and confirms that inactive unloaded tabs cause no extra work before activation
- **AND** one run waits passively for the first publication and a separate run requests F12 and completion once during connection or routing without waiting for diagnostics or retrying
- **AND** the fixture includes at least one initially unloaded tab from a different project and checks that it is neither opened nor routed on behalf of the analyzer
- **AND** automated controls cover later activation of that tab, cancellation and pending association, and keep the installed editor test independent of the development extension

#### Scenario: Unrelated directory activity during typing

- **WHEN** a server-backed editor test creates an unrelated source alongside a project with local roots while ancestor lookup locations are observed
- **THEN** the edited project keeps its publication and no extra analysis is scheduled for that notification
- **AND** separate controls retain the first external glob match, missing relative imports, shared directory subscriptions and package replacement
- **AND** the controls distinguish an unchanged directory link from its replacement, a stale native program from a synchronized retry, and a declaration from a newly created higher priority source

### Requirement: Compiled component editing regression coverage

Public local tests SHALL exercise an installed mixin subclass and unregistered base with separate declarations, JavaScript and re-exports. Both discovery modes and actual editor providers SHALL cover the recovered attributes without relying on private workspaces.

#### Scenario: An installed library is the only source of component bindings

- **WHEN** an offline consumer uses the installed library without its sources or a usable manifest
- **THEN** tests check exact mappings, literal choices, disabled or unknown controls, optional alias expansion and diagnostic parity with CLI
- **AND** tests with a misdirected re-export, invalid identity or missing evidence cannot pass by guessing names

#### Scenario: The editor renders and continues a value

- **WHEN** a real Extension Development Host opens the fixture and edits a direct child's slot and a mapped attribute
- **THEN** tests verify correct automatic requests, current prefixes, exact replacement, event presentation, safely wrappable documentation and complete bounded type details
- **AND** the installed extension runs an equivalent smoke check without depending on network services

#### Scenario: A lone opening delimiter in a multiline start tag

- **WHEN** a real editor inserts a single opening quote after a known attribute's equals sign before an assigned sibling on its own line
- **THEN** the test checks current completions and the entire resulting document for both quote styles, including a rapidly typed prefix
- **AND** negative tests preserve uncertain boundaries and still reject unrelated malformed markup

### Requirement: Reproducible editor profile checks

The repository SHALL exercise rule selection in the public CLI and configured editor with the pinned SDK and no analyzer plugin installed.

#### Scenario: Configuration is the only changed input

- **WHEN** a public fixture uses inherited strict rules and an explicit override and a test changes or clears the profile without changing the source
- **THEN** automated checks exercise the configured project in a real Extension Development Host and compare findings with CLI behavior
- **AND** an installed VSIX demonstrates selection of a project rule override without a workspace copy of the analyzer
- **AND** automated controls cover repeated edits, replacement arrays, invalid profiles and independent projects

### Requirement: Stylesheet provider and package evidence

Verification SHALL exercise embedded stylesheet diagnostics in the packed CLI and stylesheet providers through the real Extension Development Host with the declared Native Preview prerequisite.

#### Scenario: Mapped CSS and SCSS operations

- **WHEN** the provider fixture requests completion, hover, definition, document colors and a changed color presentation in supported documents
- **THEN** it checks original ranges and applies the color edit in the actual TypeScript document
- **AND** it checks stale versions, interpolation exclusions, and a metadata-only change

#### Scenario: Standalone CSS and SCSS supplement

- **WHEN** a separate stylesheet is the first open tab in a configured project with source-backed registration and JSDoc
- **THEN** the installed extension completes and checks documented parts without a TypeScript editor or a manifest
- **AND** a built-in stylesheet completion remains available

### Requirement: Platform-specific Native Preview verification

The shared desktop test helper SHALL select the pinned Native Preview archive digest for the current operating system and CPU architecture. Integration, end-to-end, installed-extension and performance checks MUST apply the same verification before installing an archive.

#### Scenario: Use a matching Linux or macOS archive

- **WHEN** the contributor supplies the pinned VSIX for the active x64 or arm64 Node runtime on Linux or macOS
- **THEN** the helper validates the SHA-256 digest for that exact platform and architecture and uses the matching VS Code executable
- **AND** the editor runs with isolated extensions and user data on a local desktop or a Linux virtual display
- **AND** macOS background launching remains local to macOS

#### Scenario: Reject an unverifiable archive

- **WHEN** the target is unsupported or the archive is missing, corrupt, the wrong version or built for another target
- **THEN** setup fails before installation or editor startup and identifies the required target or missing input
- **AND** an archive path or a valid digest from another target cannot override platform selection

#### Scenario: Run on a headless Linux machine

- **WHEN** the editor suite runs with Xvfb and the required Linux tools
- **THEN** the real Extension Development Host and installed VSIX exercise the pinned SDK
- **AND** successful, failed and cancelled runs clean up their own desktop processes and disposable profiles
- **AND** desktop-independent unit checks require neither an archive nor a display

### Requirement: Interactive provider evidence

The shared performance tools SHALL expose provider wait and execution durations separately for measured interactive requests. Instrumented observations MUST preserve the identity and outcome of the request and remain separate from uninstrumented end-to-end samples.

#### Scenario: Inspect a real editor request

- **WHEN** a benchmark verifies an interactive completion, hover or navigation result
- **THEN** its report identifies the operation and separates time spent waiting for execution from execution time
- **AND** an artificial hold from a functional race test cannot contribute to performance evidence

#### Scenario: Reject ambiguous attribution

- **WHEN** a required request has no matching observation or matches only a cancelled or obsolete request
- **THEN** the run reports missing evidence for that operation
- **AND** it cannot substitute zero, an unrelated request or the whole client duration

### Requirement: Sustained memory coverage

The shared suite SHALL exercise a fixed sequence of repeated edits, removals and recovery in a single long-lived analysis session. It MUST verify useful results throughout the sequence and observe memory and process lifetime at comparable checkpoints.

#### Scenario: Exercise repeated changes

- **WHEN** a contributor runs the sustained scenario locally or as part of the full current suite
- **THEN** diagnostics reflect each transition and the report identifies the workload size, warm-up, repeated cycles, settled checkpoints and disposal
- **AND** Node heap and resident memory are distinguished from sampled native child memory
- **AND** subsequent trials start with independent sessions and projects

#### Scenario: Detect a lifecycle failure

- **WHEN** the session returns stale results, never settles or leaks an owned child past disposal
- **THEN** the workload fails even if the measured memory decreased

### Requirement: Shared resource comparison decisions

The paired runner SHALL classify designated resource metrics independently of latency using comparable repeated observations, an explicit noise policy and at most one independent confirmation. Local and automated consumers MUST receive the same decision and evidence.

#### Scenario: Confirm a resource increase

- **WHEN** paired observations confirm a resource regression under the shared policy and the evidence is valid
- **THEN** the result identifies the affected resource, unit, process scope, checkpoints, sample counts, dispersion and changes on both attempts
- **AND** a faster timing result cannot cancel the resource regression

#### Scenario: Interpret a memory-only workload

- **WHEN** a workload measures resources without timing samples
- **THEN** a single run reports observations without a relative verdict and a valid paired run reports its resource decision without inventing a speed verdict
- **AND** conflicting evidence remains inconclusive and missing required samples or incompatible scopes prevent a valid comparison

#### Scenario: Replay the evidence

- **WHEN** a contributor renders a saved report locally
- **THEN** its human-readable views preserve the recorded provider and resource evidence and decisions without running the workloads again
- **AND** an older report without these fields cannot be mistaken for a newly verified comparison

### Requirement: Packed project settings contract

The offline consumer SHALL typecheck and execute a client of `@ts7-lit-analyzer/analyzer-core/project-settings` through the installed package's declared exports. It SHALL verify the two-argument validator, the migration from its former optional third argument and the separation between CLI and project inputs.

#### Scenario: An installed host migrates its rule-level parser

- **WHEN** an external client imports the installed validator, converts a textual argument to a supported typed value and passes the rule ID and value
- **THEN** the two-argument call typechecks and returns the expected canonical level
- **AND** the previous three-argument call is rejected by the declarations and an extra JavaScript argument cannot restore string conversion
- **AND** the installed CLI continues to accept the five command-line spellings

### Requirement: Packed markup index client

An offline consumer SHALL be able to typecheck and run the documented TS7 replacement for the legacy `indexFile` iterator through the installed core root export. The migration guide SHALL show the change in input, result shape, ownership and coverage without claiming binary compatibility with an old TypeScript program.

#### Scenario: Store an installed client's references

- **WHEN** an isolated client indexes a template from a consumer of a dependency using only the public packages and disposes its registry
- **THEN** the saved JSON references still identify the verified tag and a supported binding and their canonical declaration spans
- **AND** an aborted request through the exported `DiscoveryOperationOptions` rejects and a later uncancelled request can succeed before disposal
- **AND** consuming the result needs no workspace imports, document objects, compiler nodes, live registry, checker handles or VS Code APIs

### Requirement: Complete rule inventory across products

The workspace SHALL verify the complete built-in rule inventory on saved fixtures using the public core API, the built CLI and the real VS Code Problems collection. Each product MUST match explicit expectations for all 23 legacy rule IDs and the TS7 generic registration rule. Current evidence SHALL remain independent of the historical installation.

#### Scenario: Exercise every rule in one shared selection

- **WHEN** a configured project uses strict checks and explicit levels for the rules that remain disabled in strict mode
- **THEN** the selected sources elicit at least one expected diagnostic from every built-in ID including stylesheet and declaration rules
- **AND** all products match the complete expected multiset of files, rule IDs, messages, severities and original half-open UTF-16 ranges, including an astral character and CRLF before a finding
- **AND** both warning and error levels are exercised and the CLI reports the expected totals and exits with status 1
- **AND** a missing ID, extra diagnostic, duplicate or wrong source attribution fails verification, even if all products agree with each other

#### Scenario: Distinguish diagnostic evidence from other inputs

- **WHEN** a registration is present in the TypeScript project but lacks a static import from the selected consumer
- **THEN** the comparison includes the expected missing-import finding in that consumer and leaves the unselected dependency out of the selected results
- **AND** analysis coverage remains separate from the diagnostic vector and cannot count towards rule coverage

#### Scenario: Preserve whole and mixed nullable behavior

- **WHEN** a nullable string is bound to an ordinary attribute both alone and after literal text, with an explicit non-nullish fallback as a control
- **THEN** the whole and mixed forms produce the current nullable diagnostic on the attribute name
- **AND** the fallback control produces no nullable diagnostic

### Requirement: Independent historical installation

Preparing the optional legacy comparison SHALL leave the installation of the current products untouched. It MUST preserve the pinned historical analyzer, compiler and fixture expectations. Historical diagnostic helpers SHALL typecheck against the actual legacy diagnostic contract.

#### Scenario: Install comparison tools before or after products

- **WHEN** a developer installs the historical fixture with its frozen lockfile before the main workspace
- **THEN** the fixture does not install dependencies into the core or discovery package directories
- **AND** after the normal root setup and build, historical and current tests can both run
- **WHEN** the developer installs the historical fixture after preparing the main workspace
- **THEN** the existing SDK resolutions of core and discovery are unchanged and the current snapshot observations continue to exercise the active checker

#### Scenario: Keep the historical sample reproducible

- **WHEN** the optional fixture is typechecked and its historical CLI and upstream cases run
- **THEN** the helpers describe the original diagnostic representation and the registered historical failures and skips retain their documented meaning
- **AND** the local core package remains resolvable for the historical type imports and scope measurement
- **AND** the normal workspace suite remains usable without the historical directory

### Requirement: Isolated product builds across workspace ownership changes

The shared comparison runner SHALL verify the installed graph against the checkout and prepare each endpoint from its own declared product graph, except for a verified shared head SDK when only TypeScript changes. A transfer of a uniquely owned, pinned external runtime leaf between directly connected workspace packages MAY be compared only with proof of identical external resolutions, compiler inputs and workspace links across both endpoints and the installation.

#### Scenario: An installed library changes owner

- **WHEN** a single directly declared external runtime leaf moves between two connected product packages without changing the exact pin, resolved key, integrity or dependency graph
- **THEN** each build exposes that runtime input to its declared owner using the same proven installed package in either comparison direction
- **AND** this holds when the other owner is outside the selected products and when a test helper still uses that library
- **AND** the frozen test tools cannot supply an undeclared package to a product build

#### Scenario: Insufficient evidence for a transfer

- **WHEN** the installed graph is stale, the owner or installed origin is ambiguous, the declaration disagrees with the lock, or outside the verified shared SDK case the requested graph changes a version, integrity, peer, transitive edge, optional dependency, build tool or workspace resolution
- **THEN** the comparison fails with the offending input and no relative verdict
- **AND** a package available only through a test or transitive dependency cannot substitute for a direct runtime input

#### Scenario: Compare a TypeScript upgrade on the head SDK

- **WHEN** the endpoints differ only in aligned exact TypeScript 7 pins, the corresponding native versions and the integrity values of these changed packages
- **THEN** both builds and drivers use the same verified head SDK, with the original workspace owners and source revisions
- **AND** the checkout, installed graph and head must agree exactly
- **AND** an integrity change at an unchanged version, missing native distribution, changed ownership, additional dependency difference or failed build cannot produce a relative verdict

### Requirement: Exact reference application results across TS7 revisions

The shared TS7 workload SHALL use the same frozen reference project, operations and command sequence for both endpoints. Each endpoint MUST have exactly one independently established set of expected results before the workload runs. Recorded answers MUST NOT determine the expected result.

#### Scenario: Intentional change to a reference diagnostic

- **WHEN** two supported TS7 revisions have different reviewed results on the same saved applications
- **THEN** the runner checks all six invocations against the expected status, stderr and complete output for the corresponding endpoint before and after the same declaration edit
- **AND** reversing the endpoints reverses the assigned expectations, and identical contracts require identical results
- **AND** a single current run and the current application tests continue to require the current contract

#### Scenario: Refuse an incorrect output or an unknown contract

- **WHEN** a measurement returns the other endpoint's valid output, omits a coverage issue, alters a location or otherwise violates its assigned expectation
- **THEN** the scenario fails without a fallback attempt under a different expectation
- **AND** unknown or invalid contract evidence prevents measurement of that workload without creating a dependency on historical tools for unrelated scenarios

### Requirement: Historical comparison boundary

The project SHALL keep pinned legacy CLI comparisons and upstream cases in a manual historical workflow and retain independent TS7 assertions in normal tests.

#### Scenario: Reproduce historical evidence

- **WHEN** a contributor runs the historical suite
- **THEN** legacy comparisons and upstream results are reported separately and unexpected mismatches fail
- **AND** intentional divergence skips identify a reason and decision and have a corresponding project-owned regression

### Requirement: Test placement and isolated projects

Package unit tests SHALL live beside the module or test helper they exercise. Integration and product scenarios SHALL retain their own selection. Shared setup SHALL support isolated, disposable TypeScript projects.

#### Scenario: Focus on one module

- **WHEN** a contributor runs a package unit suite
- **THEN** it discovers colocated tests without launching a real analyzer project
- **AND** tests remain typechecked and absent from published outputs

#### Scenario: Reproduce a malformed project

- **WHEN** two tests request projects containing invalid configuration, broken metadata or competing registrations
- **THEN** each can write its own files without changing another project or the pinned historical fixture
- **AND** setup preserves malformed contents, rejects writes outside the project and cleans up on failure

#### Scenario: Exercise alternate package layouts

- **WHEN** a focused test needs a declaration-only, JavaScript-only, dual or re-exported dependency
- **THEN** its disposable project can reproduce the package layout without a separate persistent package collection
- **AND** the tests verify declared type precedence, JavaScript registration evidence and canonical identity through a real linked re-export

#### Scenario: Cover a confirmed user regression

- **WHEN** a confirmed user bug is fixed
- **THEN** a unit or integration test reproduces it at the responsible layer and verifies the fix and edge cases
- **AND** the reference project or a disposable variant demonstrates a representative case through applicable end-to-end and manual checks

### Requirement: Package ownership of tests and shared fixture inputs

Packages SHALL own their tests, selection and host-specific helpers. They MUST NOT maintain persistent fixture projects inside packages. Current product checks SHALL use the shared reference project or isolated copies. Focused layouts and clean installation consumers SHALL be created on demand. Only explicit historical checks may use the optional historical project.

#### Scenario: Exercise a package independently

- **WHEN** a contributor runs a package suite without any package-local fixture project
- **THEN** it prepares its required inputs and runs its existing scenarios independently
- **AND** the extension package runs without building, importing or executing the analyzer CLI and verifies editor behavior in a real host
- **AND** workspace CLI and editor comparisons and performance measurements retain their own selection

#### Scenario: Start a real multi-root editor session

- **WHEN** the extension test launcher starts a fresh multi-root workspace
- **THEN** the host sees the application and referenced library, an independent configured project and files without a project configuration from startup
- **AND** routing, startup, cross-project changes and independent work checks exercise those distinct project boundaries
- **AND** edits remain isolated between runs and the launcher releases temporary files after host exit or failed setup or launch

#### Scenario: Retire the extension fixture directory

- **WHEN** the former extension fixture directory is absent from a clean checkout
- **THEN** the extension, installed VSIX, cross-host and benchmark entry points retain their scenarios without silently skipping or duplicating checks
- **AND** published packages and the VSIX contain no relocated test drivers or fixture inputs

### Requirement: Removable historical inputs

Current workflows SHALL operate with the entire historical directory absent. Only explicitly requested historical evidence may depend on it. The project SHALL preserve equivalent current regression checks independently.

#### Scenario: Start without the historical directory

- **WHEN** a clean checkout omits the entire historical directory before the first frozen install
- **THEN** installation, build, type checking, lint, formatting, data regeneration, current package and workspace tests, installed products, manual preview, editor checks, benchmarks and paired comparisons work without configuration changes
- **AND** no current case disappears, becomes skipped or silently falls back to another checkout
- **AND** setup never recreates the historical directory or installs the old analyzer

#### Scenario: Reproduce historical evidence explicitly

- **WHEN** the pinned inputs are present and a developer requests historical verification
- **THEN** the upstream suite, original CLI input and historical scope and analyzer comparisons remain reproducible
- **AND** attribution, intentional skips and unexpected mismatches remain independently identifiable

### Requirement: Shared reference workspace

The local CLI, editor, manual and performance checks SHALL share a checked-in reference workspace with independent applications, a pinned external component library, source and compiled components, project references, inherited configuration, generics, mixins, declaration maps, CEM, Lit markup and styles.

#### Scenario: Inspect the same source by hand

- **WHEN** a contributor installs pinned dependencies and builds the required libraries
- **THEN** the checked-in folder opens directly in VS Code and through F5 in an Extension Development Host without generating application source
- **AND** application examples live under `apps/` and shared libraries under `packages/`. Setup creates only the required installed layouts and build outputs
- **AND** a local browser preview renders the product flows with deterministic data, direct external controls and local wrappers
- **AND** intentional negative examples are independently selectable from the valid product screens

#### Scenario: Isolate mutable runs and exercise scaling

- **WHEN** two automated runs prepare the reference workspace with installed dependencies
- **THEN** each uses the same default inputs without a size profile and can edit sources and dependency artifacts without affecting the checkout or another run
- **AND** offline preparation accepts a new or empty destination and rejects an occupied one without overwriting files
- **AND** the dedicated scaling control can vary the unrelated graph while preserving the scenario and expected findings

#### Scenario: Change a shared property

- **WHEN** the declared type changes on disk while consumers remain unchanged
- **THEN** the built CLI and real editor agree on saved findings including rule, severity, message and range
- **AND** hover and definition refer to the current declaration
- **AND** a timed workload reuses the change and correctness checks and excludes fixture preparation

#### Scenario: Distinguish application-local and shared dependencies

- **WHEN** a local declaration changes in one application
- **THEN** its affected consumers match fresh analysis and an independent application receives no additional checks
- **WHEN** a shared component API changes in a separate run
- **THEN** both applications using it receive current findings and a verified independent project receives no additional checks

#### Scenario: Replace files while a request is pending

- **WHEN** a burst replaces the declaration during a pending editor request
- **THEN** the pending result cannot publish stale information, duplicate notifications for settled input cause no additional revision and the independent application receives no extra checks
- **AND** controlled waiting and execution are reported separately

### Requirement: Shared performance workloads

The workspace SHALL run current workloads through one registry for both `test:perf` and `perf:compare`. Each workload SHALL verify its useful result and define its own operations, repetitions and instrumentation. Product actions and assertions used by E2E SHALL be reusable without a Vitest runtime.

#### Scenario: Exercise a saved edit

- **WHEN** a contributor selects `cli-catalog` in either mode
- **THEN** the same saved files, replacement burst, diagnostics and exit statuses are checked against the selected CLI
- **AND** the two process intervals exclude workspace preparation and correctness assertions

#### Scenario: Measure the products and focused controls

- **WHEN** a contributor selects the current full suite
- **THEN** it covers full and selective CLI analysis, real editor startup, typing, completion, hover, navigation, disk updates, discovery and memory using the prepared reference project
- **AND** named core, parser, scaling and focused editor controls retain their independent work and timing assertions
- **AND** an absent historical directory has no effect on the selection

#### Scenario: Inspect fixed workload sizes

- **WHEN** a contributor runs parser, batch, consumer or declaration metadata controls
- **THEN** the scenario selects its own fixed sizes and preserves each measurement separately
- **AND** results identify the input factor, median time ratio where defined and absolute time increase on each side
- **AND** disproportionate growth is a reason for investigation independent of the comparison between revisions

#### Scenario: Preserve selective CLI analysis on a broad project

- **WHEN** a contributor runs `cli` without the historical fixture
- **THEN** the CLI checks the same single bad binding with two explicit roots, a small configured project and a configured project with 27 additional roots including the Material Web barrel
- **AND** the measured process excludes project generation and reports work separately for each scope
- **AND** the manual historical study retains the original helper graph and unselected dependency controls

### Requirement: Comparable revision inputs

A paired run SHALL build the selected products in isolation and execute alternating serial pairs with one frozen current harness and reference input. It SHALL keep instrumented observations out of timed samples.

#### Scenario: Compare a pre-edit state

- **WHEN** a contributor captures a working tree with existing edits and later compares that snapshot with another working tree or a commit
- **THEN** the original edits are preserved in the snapshot and each build resolves its own workspace packages
- **AND** adding an example or changing the driver affects both sides equally
- **AND** temporary builds are cleaned up on success or failure

#### Scenario: Refuse incompatible evidence

- **WHEN** product dependencies, SDK, required driver APIs, operations or sample shapes are incompatible
- **THEN** the report explains the mismatch and gives no relative speed verdict for that comparison

### Requirement: Local performance decisions

The workspace SHALL expose equivalent terminal and machine-readable evidence for local selections, checks, measurements and comparison decisions. The policy SHALL distinguish failed contracts from relative speed and leave acceptance to the reviewer.

#### Scenario: Inspect or replay a result

- **WHEN** a run finishes
- **THEN** it identifies the command, selected inputs, workload, environment, samples, dispersion, applicable tail and counters
- **AND** a paired result includes both endpoints and changes in milliseconds and percent where defined
- **AND** a single run produces no relative performance claim

#### Scenario: Render saved evidence

- **WHEN** a contributor redirects a performance run or requests JSON explicitly
- **THEN** standard output contains a single versioned JSON report, including on a failed check, with progress and build output kept separate
- **AND** the same report can be rendered as Markdown or a terminal summary from a file or standard input without preparing fixtures or launching products
- **AND** paired reports show the two medians and paired deltas separately from the two pooled p95 values and their deltas
- **AND** missing tails and undefined percentages are never displayed as zero

#### Scenario: Distinguish noise and sustained changes

- **WHEN** paired measurements cross an absolute and relative threshold or exhibit high dispersion
- **THEN** an independent repeat is considered before reporting a sustained improvement or regression
- **AND** small differences within tolerance are stable and conflicting or insufficient evidence is inconclusive

#### Scenario: Enforce correctness first

- **WHEN** a trial returns incorrect diagnostics, violates a deterministic work budget or fails to execute
- **THEN** the run reports a failure and exits unsuccessfully even if its timings were faster
- **AND** only deliberately omitted scenarios are reported as skipped, with a reason

#### Scenario: Select affected workloads

- **WHEN** a contributor requests selection by changed files
- **THEN** changes in discovery and core reach downstream hosts, CLI formatting selects CLI workloads and editor orchestration includes typing and disk updates
- **AND** documentation-only work may omit measurements, unknown impact widens coverage and every choice is explained
- **AND** historical comparisons require an explicit request

### Requirement: Renamed discovery package and preserved history

The discovery directory SHALL be `packages/cem-analyzer` and its public package name SHALL be `@ts7-lit-analyzer/cem-analyzer`. Current code, tests, CI and documentation SHALL use that identity. Archived changes and historical research SHALL remain unchanged.

#### Scenario: Consume the renamed package

- **WHEN** a user installs discovery or imports its root or `./embedded` export
- **THEN** the package resolves as `@ts7-lit-analyzer/cem-analyzer` and preserves its existing API and behavior

#### Scenario: Preserve historical records

- **WHEN** the rename is applied
- **THEN** `openspec/changes/archive/` and `docs/research/` retain their original contents while current sources and documentation use the new identity

### Requirement: Revision-specific discovery identity in comparisons

Each performance comparison endpoint SHALL use its own discovery directory, package name, manifest and workspace links. A comparison MUST NOT apply the new discovery path or package name to the older revision.

#### Scenario: Compare across the rename in either direction

- **WHEN** one revision uses `cem-analyzer-ts7` and the other uses `cem-analyzer`
- **THEN** each build reads its own discovery manifest and workspace links, and the runner maps only that intended identity change for comparison in either direction

#### Scenario: Materialize an older revision

- **WHEN** a comparison uses a pre-rename commit as its base or head
- **THEN** the runner locates `packages/cem-analyzer-ts7` in that revision without requiring `packages/cem-analyzer` to exist

### Requirement: Equivalent graph evidence across the rename

A cross-revision discovery rename MAY be compared only with equivalent external resolutions, compiler inputs and workspace links. Any unrelated dependency or graph change MUST fail verification and prevent a relative performance verdict.

#### Scenario: Reject an actual dependency change

- **WHEN** a revision also changes a third-party resolution, integrity, peer context, build tool, transitive edge or unrelated workspace resolution
- **THEN** the comparison fails with the offending input and no relative verdict

#### Scenario: Prove the installed graph

- **WHEN** the comparison prepares isolated products in either direction
- **THEN** the installed graph matches the checkout's revision-specific declarations, and no test-only or alternate-path package substitutes for the intended discovery input

### Requirement: Isolated CI retries for native editor scenarios

CI SHALL retry a failed native editor E2E scenario up to twice in a fresh VS Code process and profile. Local runs without CI, installed VSIX checks and CLI comparisons SHALL default to one attempt.

#### Scenario: Transient editor failure

- **WHEN** a native scenario succeeds on a second or third attempt in CI
- **THEN** the scenario passes without rerunning successful scenarios

#### Scenario: Persistent editor failure

- **WHEN** the same scenario fails three times in CI
- **THEN** the suite fails and blocks release preflight

### Requirement: Resident template update investigation

The shared performance registry SHALL provide a named core workload for an on-disk configured project at 500 and 2,500 component sources. It MUST distinguish a resident registry update from a subsequent dashboard analysis and report enough evidence to distinguish project verification from contextual checking. It MUST NOT infer editor or CLI latency from a core session.

#### Scenario: An explicit investigation uses the shared runner

- **WHEN** a contributor names the investigation in either performance command
- **THEN** it uses the common registry, reports and fixed workload protocol with both sizes and the normal paired inputs
- **AND** ordinary selections, including the default nine controls, all standard workloads, affected paths and existing CI report names, stay unchanged unless the investigation is requested

#### Scenario: An unchanged dashboard and two kinds of local edits

- **WHEN** a trial measures one dashboard with and without a contextual array write
- **THEN** each independent lazy arm keeps the same registry, two open documents and analysis session through the first result, 20 unchanged analyses, four round trips of a literal attribute and four round trips of a fresh array literal
- **AND** preparation, output validation, work counters and teardown are excluded from the respective update and analysis intervals
- **AND** the report keeps the two sizes and arms distinct and includes the runtime versions and filesystem type

#### Scenario: A real dependency changes after local edits

- **WHEN** an imported component's property type changes and is restored once after both local series without modifying the dashboard
- **THEN** an independent error disappears and returns at its original source range
- **AND** every distinct input state agrees with a clean consumer analysis for findings, coverage, ordering and original ranges and repeated visits remain current

#### Scenario: Work evidence is separate

- **WHEN** the separate instrumented process runs the same transitions
- **THEN** it distinguishes main snapshot work, contextual child creation, checker comparisons, transfer counts, resolution checks, indexing, invalidation and reuse
- **AND** unchanged input, ordinary writes and a contextual candidate are distinguishable without a timing threshold
- **AND** it checks main and child snapshot identity and records child diagnostics and comparisons on reused as well as newly created layers
- **AND** a missing operation, malformed evidence, a stale result, a child layer in the ordinary arm, no verified child check in the contextual arm or a failed check prevents a performance conclusion

### Requirement: CLI startup on a fixed consumer graph

The workspace SHALL offer an explicitly named workload for the built CLI on disk with a fixed configuration, 500 local components, a dashboard, 300 consumers and a shared installed package exposing declarations and compiled Lit metadata. It SHALL vary only the requested source paths and stopping policy between cases. The standard selections, trusted CI inventory and earlier single-consumer controls MUST remain available without historical dependencies.

#### Scenario: Exercise normal and early termination

- **WHEN** one, 100 or 300 explicit consumers are selected
- **THEN** each timed trial runs a fresh process with captured output and checks the requested paths, expected file count, ordered diagnostic identities and ranges, absence of unintended coverage gaps and exit status
- **AND** a valid binding and an invalid numeric binding exercise the same configured project while the unselected sources contribute discovery evidence without adding reported files
- **AND** the early-stop case preflights the full selection and checks only through the first failing file, with explicit counts when stopped early

#### Scenario: Explain the measured work

- **WHEN** a single or paired run measures the workload
- **THEN** project setup, instrumentation and output assertions stay outside the measured process interval
- **AND** separate trials report startup, project and file selection, snapshot construction, registration indexing, enrichment, analysis, rendering and disposal along with available native request, transfer and memory evidence
- **AND** the report identifies the versions, counts, operation medians and dispersion, distinguishes overlapping observations and rejects missing work, incorrect output, child leaks and malformed measurements

#### Scenario: Verify a startup optimization

- **WHEN** a contributor compares the pre-runtime revision to a candidate
- **THEN** the same frozen workload reports per-size and per-stopping-mode process medians, median absolute deviations and confirmation evidence under the existing comparison policy
- **AND** full membership scans, native program creation and reloads, graph visits and source transfers are available separately from latency
- **AND** an optimization claim requires a repeatable reduction on affected selections without a confirmed regression on small selections, even if the largest case improves

#### Scenario: An independent configured root supplies a registration

- **WHEN** a TS7-only regression selects consumers of a component registered in an unimported project root containing another invalid template
- **THEN** both stopping policies retain the component and report the invalid numeric write in the selected file without counting or reporting the independent template
- **AND** this regression does not change the fixed graph shared with the historical CLI

#### Scenario: Compare a historical implementation

- **WHEN** a contributor explicitly requests the historical study
- **THEN** the built CLI and the pinned historical CLI receive the same explicit paths under the same working directory, strict rule profile and equivalent stopping policy in at least five alternating pairs of fresh processes
- **AND** the study records versions, medians and variability with each implementation's actual reporting conventions and coverage limits
- **AND** a missing historical installation fails that study alone and the historical data does not influence paired revision verdicts

### Requirement: Median-only timing decisions

The shared paired runner SHALL classify timing independently for each operation using paired session medians alone. It SHALL retain the existing absolute and relative filters, dispersion checks, minimum pair count and direction agreement. Only a non-stable median decision or independent memory decision SHALL trigger automatic confirmation. Correctness checks and evidence validation remain mandatory.

#### Scenario: An isolated tail increase

- **WHEN** a pooled p95 rises above both filters and all median and memory decisions are stable
- **THEN** the scenario finishes after one series with stable timing even if all eligible session pairs show the tail increase
- **AND** the raw observations, p95 change and available support remain reviewable

#### Scenario: An independent repeat

- **WHEN** any median or memory decision requires confirmation
- **THEN** repeat the scenario once and evaluate the same operation independently in each series
- **AND** a directional timing verdict requires matching qualified median changes in both series, even if p95 disagrees
- **AND** noise, insufficient pair agreement, conflicting directions or a change in only one series leaves that operation inconclusive
- **AND** other operations with stable medians in both series remain stable regardless of their tails

#### Scenario: A rare stall and a broken reuse invariant

- **WHEN** an injected intermittent delay changes only p95 while a controlled fixture also observes unnecessary reindexing of unaffected files
- **THEN** the timing verdict stays stable and the independent work assertion fails
- **AND** a raw counter difference without a specified invariant is descriptive only
