# Spec Delta

## ADDED Requirements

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
