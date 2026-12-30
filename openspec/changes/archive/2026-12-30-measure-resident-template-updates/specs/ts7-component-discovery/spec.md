# Spec Delta

## ADDED Requirements

### Requirement: Registration reuse on isolated owned overlay edits

An owned lazy discovery session SHALL avoid retransferring all unchanged indexed sources and repeating the registration scan for an isolated change inside an expression in an independent TypeScript root module under a compatible native program update. It MUST use a distinct successor snapshot and verify current membership, resolution, source and registration inputs. A stable project identifier alone MUST NOT authorize reuse.

#### Scenario: An independent consumer changes a local value

- **WHEN** a configured lazy consumer changes a literal or array inside a top-level initializer with no registration input, evidence owner, reverse dependency or ambient effect and the native project retains all other indexed sources
- **THEN** the engine rechecks the changed importer's resolution and the new expression with the current project, without a new project-wide registration scan or transfers of all unchanged indexed sources
- **AND** registrations, enriched records, diagnostics and original ranges agree with fresh discovery and analysis while the old view and active readers stay isolated

#### Scenario: The proof does not cover an update

- **WHEN** an edit can change a registration, declaration, consuming reference, framework identity, global augmentation, metadata input, root, module edge or program membership, or the SDK cannot establish the expected source or project continuity
- **THEN** the session performs ordinary reconciliation or rebuilds the uncertain facts before publishing and retries unresolved dependencies
- **AND** additions, removals, redirects and imported member changes agree with fresh results without retaining unsupported evidence

#### Scenario: An existing candidate starts to register a component

- **WHEN** a dynamic tag passed to an existing registration becomes a constant or a new candidate occurs inside the changed expression
- **THEN** the absence of earlier registration evidence does not authorize reuse and the new tag is visible at its current range

#### Scenario: A successor is not independent

- **WHEN** an owned update returns its parent, loses the requested project, fails validation or is cancelled before publication
- **THEN** no tentative state is published or released as the parent and the session retains its previous valid view until an independent candidate commits
- **AND** supplied program updates, private file layers, eager discovery and stale reference handling retain their existing contracts

#### Scenario: An import reassigns an existing registration

- **WHEN** a module registers an alias for one of two independently registered classes and an import redirects the alias to the other class or back
- **THEN** the new view removes the previous assignment and exposes all current registrations on their correct owners in both indexed and enriched results
- **AND** neither the earlier view nor an unrelated registration changes
