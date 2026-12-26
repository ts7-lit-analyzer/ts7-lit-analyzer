# Spec Delta

## ADDED Requirements

### Requirement: Navigation owned by the server project

Core SHALL expose mapped point navigation through the server project that owns the template query. The server entry point SHALL retain exactly its connection factory and synchronization error as runtime exports. Clients SHALL be able to describe the host input and result types through public declarations, without a new runtime helper, an editor dependency or any access to a compiler handle.

#### Scenario: An installed client requests a definition

- **WHEN** a client loads the packaged server entry point and uses a project from its connection
- **THEN** the only runtime names are `connectToServer` and `ServerSynchronizationError`
- **AND** the client can typecheck a request using a filename, UTF-16 position, authorized inputs and cancellation and consume the verified result at delivery
- **AND** a previously saved definition cannot be substituted for an origin query

#### Scenario: Resolution stays with the current project

- **WHEN** two projects share a declaration path or a prepared result outlives its project
- **THEN** each request uses its own current canonical targets and host evidence, and no obsolete result can be delivered
- **AND** warm verified reuse, per-target fallback and source verification remain subject to the same bounds and invalidation as ordinary mapped navigation
