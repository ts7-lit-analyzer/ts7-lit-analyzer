# Spec Delta

## ADDED Requirements

### Requirement: Priority for installed value routes over erased named exports

Discovery SHALL process ordinary implementation paths before a relative named type-only re-export whose public name is absent from the supported named export table of a successfully inspected JavaScript module. It MUST retain the consumer declaration graph and all independent registration and type evidence. It MUST NOT increase the traversal limits or grant a type-only path authority over runtime metadata.

#### Scenario: An installed value follows many erased types

- **WHEN** an installed declaration entry forwards more named types than the declaration visit limit to distinct files and a verified component follows them in the same or another entry
- **AND** the JavaScript exports the component but omits those names
- **THEN** eager and lazy analysis recover the same component alias, Boolean conversion and checker-backed write diagnostics as when the component comes first
- **AND** discovery reads no extra implementations for the omitted type names

#### Scenario: Named visits reach their limit independently

- **WHEN** more distinct type-only names than the named visit limit are re-exported from a single declaration and a value follows
- **THEN** the value retains its verified alias and conversion and deferred work stays bounded
- **AND** a present JavaScript name with a different target retains its existing treatment

#### Scenario: A declaration-only path is the sole source of a class

- **WHEN** a module exposes a class only through an erased named export and no independent value route reaches that class
- **THEN** a global tag declaration and its property types remain available, unresolved attributes stay incomplete and the omitted path cannot introduce a runtime registration
- **AND** this remains true when the pending work or traversal limits are reached

#### Scenario: A separate value route reaches the same class

- **WHEN** a loaded JavaScript import, value re-export or inheritance relationship independently identifies the class behind a type-only export
- **THEN** the ordinary identity, heritage, override and uncertainty rules apply to that evidence regardless of import order
- **AND** a missing JavaScript module, a type-only import used in declared heritage and existing manifest recovery retain their established behavior

#### Scenario: The forwarding declaration changes

- **WHEN** the installed entry changes between a type-only export without a runtime counterpart and a matching declaration and JavaScript value export
- **THEN** subsequent owned updates agree with fresh analysis in both directions
- **AND** repeated unchanged analysis does not read or parse more installed JavaScript

#### Scenario: An erased declaration is displaced by a value route

- **WHEN** a global component is declared in a deferred file beyond the visit cap and is analyzed either directly or through a local derived class
- **THEN** the absent runtime owner keeps inherited aliases incomplete and checker diagnostics on declared properties remain available
- **AND** an owned update after a change to that declaration agrees with fresh analysis, falling back to rebuilding when the revision cannot be tracked within budget
- **AND** removing and restoring the declaration or issuing multiple updates before the next query cannot lose that fallback for an unobserved input
- **AND** a complete fresh baseline after dropping the last affected package restores ordinary isolated-edit reuse

#### Scenario: The active template scope is smaller than the configured project

- **WHEN** a configured but unopened source is the only importer, scope expansion replaces recovery, or metadata reads are denied for several affected packages
- **THEN** the full configured graph and existing declaration observations determine whether a displaced dependency can still affect later updates
- **AND** unrelated imports, including unresolved ones, do not by themselves keep ordinary affected roots active after their last importer leaves
