# Spec Delta

## ADDED Requirements

### Requirement: Resolve canonical navigation targets in core

The server-backed core SHALL resolve an existing ordered definition through local declaration maps using only host-authorized file evidence and isolated source verification. It SHALL retain the full UTF-16 range and exact identifier of each verified destination or its own current canonical fallback. Map evidence MUST NOT create a binding, authorize a read, change the canonical index or introduce files into a TypeScript program.

#### Scenario: Resolution starts at a current point definition

- **WHEN** a caller navigates through another project sharing the same declaration file or after an alias has disappeared from the new generation
- **THEN** the resolver uses only that project's fresh point definition and never consumes a saved definition or identifier from another view
- **AND** if the current query has no verified binding it returns no links before any request for a map or mapped source
- **AND** the canonical point and index APIs retain their existing data contracts

#### Scenario: An inherited alias and property reach one field

- **WHEN** a linked or copied package maps the canonical declaration of `Base.variant` used through both `.variant` and `appearance`
- **THEN** both queries resolve to the original field, including its decorators, selecting exactly `variant` even after CRLF and non-BMP text
- **AND** changing only an unbuilt decorator cannot introduce a new binding, while a renamed field with a decoy on another class preserves the declaration fallback

#### Scenario: Map failure affects one target

- **WHEN** a direct or documented definition has several verified canonical targets and one local map, segment, owner or source is unsupported, missing, unsafe, ambiguous, stale or exceeds the navigation budget
- **THEN** that target keeps its canonical declaration and other verified destinations remain in their original order, deduplicated by final file and identifier range
- **AND** named documentation without an exact name segment requires both exact block boundaries and unique syntax verification on the same owner, while an invalid explicit segment cannot use the block alternative

#### Scenario: Shared and warm candidates

- **WHEN** several targets use one physical map or original source
- **THEN** the request shares the read, decoding and isolated syntax verification for that file where applicable
- **AND** subsequent unchanged lookups validate retained evidence before reuse without another full map or original-source read, decode, syntax parse or TypeScript project
- **AND** misses and invalidations permit a current request to recover after repair, including the same text at a different file identity

#### Scenario: Freshness at delivery

- **WHEN** only a map or mapped source changes between preparation and delivery
- **THEN** core revalidates within the budget or keeps that target's valid canonical fallback
- **WHEN** the request is cancelled, the current project view is lost or canonical declaration evidence becomes invalid before delivery
- **THEN** no destination survives for that request, including fallback, and an abandoned request cannot publish an obsolete cache entry or alter a newer response
- **AND** a cancelled or obsolete verification still releases any acquired syntax resource exactly once
- **AND** if the current request completes before an older verification of a replaced map, the next unchanged lookup can still reuse the current result with current authorization
