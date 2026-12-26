# Spec Delta

## ADDED Requirements

### Requirement: Context for fresh property literals

Core SHALL check the whole write first. After an ordinary mismatch, it SHALL recover a supported direct array or object literal, including an inline const assertion, when TypeScript accepts a verified in-place contextual write. Named values retain their actual type. A rejected or unverifiable assignment SHALL preserve the original diagnostic.

#### Scenario: Fresh and stored arrays

- **WHEN** the mutable array property permits `'back' | 'search'` and receives the eight writes in [#105](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/105)
- **THEN** the singleton, matching pair, explicitly typed array, inline const assertion and satisfying expression pass
- **AND** the typo, mixed pair and stored widened array fail, each with a single `no-incompatible-type-binding` on the original property name without the dot

#### Scenario: Mutability and element sources

- **WHEN** the source is a stored readonly tuple, a fresh array, or an array spreading a typed or widened array followed by a valid literal
- **THEN** a mutable destination rejects the stored readonly tuple and widened spread but accepts the fresh array and compatible spread
- **AND** a readonly array accepts both the stored matching tuple and fresh array

#### Scenario: Closed tuple and record destinations

- **WHEN** a fixed pair receives two matching icons or just one, a plain record requires a left or right side, and an array requires records with an icon name
- **THEN** the matching pair, valid side and valid name pass, while a short pair, invalid side and invalid nested name fail
- **AND** the contextual check cannot ignore extra, missing or duplicate keys or treat a numeric index signature or an intersection as an array

#### Scenario: Correlated container choices

- **WHEN** a property requires an array of only back icons or an array of only search icons, a union of homogeneous pairs, or an array of records whose two fields must agree
- **THEN** a mixed literal rejected by the checker stays rejected even though each value participates in one alternative
- **AND** contextual recovery cannot merge container alternatives at any depth

#### Scenario: Eligibility and isolation

- **WHEN** an enabled and unsuppressed property rule rejects a single direct literal under a verified fixed-result Lit HTML tag with a proven non-generic field or setter
- **THEN** the program checks the original expression, preserving parentheses, spreads and assertions
- **AND** successful comparisons, disabled or suppressed diagnostics, unrelated parts, named values, directive outcomes, ambiguous receivers, custom tags and unresolved targets do not request contextual checks

#### Scenario: Inadequate proof

- **WHEN** the apparent receiver is shadowed, a project disables checking, suppression hides an error, a literal contains unresolved code or duplicate fields, or the layer cannot establish the write
- **THEN** a matching name, silence or partial compatibility cannot remove the analyzer mismatch
- **AND** no TypeScript diagnostic from the layer appears in host results

#### Scenario: Ownership and editing

- **WHEN** an icon is edited from valid to invalid and back, followed by narrowing the target to exclude it
- **THEN** the editor adds, removes and restores the one error at the current property name and the CLI agrees for the same saved inputs
- **AND** disabling the property rule produces no substitute diagnostic and does not change listener, toggle or attribute behavior
