# Spec Delta

## MODIFIED Requirements

### Requirement: Current and bounded navigation inputs

The host SHALL authorize and bound local navigation reads and supply current file evidence to core only for eligible targets. It SHALL validate the declaration, map and source inputs through final delivery, including live editor identities and versions. Core SHALL bound map decoding and retained navigation data. Navigation MUST NOT fetch remote resources, execute package code, expand the consumer program or affect accepted analysis history.

#### Scenario: An open source has unsaved edits

- **WHEN** the saved source matches the mapped location but an open file-backed buffer has moved the member and invalidated that location
- **THEN** a current request preserves the declaration link and never returns a stale range from disk
- **AND** restoring the original text permits source navigation again without restarting, even after close and reopen with a repeated version number

#### Scenario: Only the map or source changes

- **WHEN** a map is created, replaced, removed or restored, or its source changes with identical declaration bytes
- **THEN** the next request uses current evidence, including recovery from a previous miss
- **AND** a cached source location cannot survive a changed mapping, different package resolution or redirected link

#### Scenario: A request becomes obsolete

- **WHEN** the origin changes, the user cancels, the accepted project or server is replaced, or the request is superseded during navigation
- **THEN** the obsolete request returns no links, including fallback links
- **AND** late completion cannot alter a newer response, Problems or coverage history

#### Scenario: A navigation input changes during verification

- **WHEN** a source or map changes during a request whose origin and canonical evidence remain current
- **THEN** the host verifies the current candidate again within its budget or preserves the canonical declaration link
- **AND** unrelated targets keep their independently verified locations

#### Scenario: An input would require an unsafe or excessive read

- **WHEN** a map or source refers to a remote resource, a non-file device, an escaping symlink outside permitted roots or data exceeding the documented limits
- **THEN** the host declines the unsafe read and retains the valid declaration link
- **AND** it never opens a document or launches a dependency project to inspect that candidate

#### Scenario: Several consumers share a dependency

- **WHEN** consumers alternate diagnostics, hover, completion and definition on the same installed library
- **THEN** only definition may require navigation inputs and repeated targets within a request share reads and parsing
- **AND** unchanged warm lookups reuse validated results without repeated full reads, parsing or new TypeScript projects

#### Scenario: A declaration changes while another target is resolving

- **WHEN** a canonical declaration changes before delivery while another mapping is pending, including when the first target has no usable map
- **THEN** the obsolete request returns no links and a fresh request can use the current declaration
- **AND** a map path, cached result or symlink cannot broaden the allowed roots on a new request
