# Spec Delta

## ADDED Requirements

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
