# Spec Delta

## ADDED Requirements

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
