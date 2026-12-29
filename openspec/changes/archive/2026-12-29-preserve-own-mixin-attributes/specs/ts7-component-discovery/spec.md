# Spec Delta

## ADDED Requirements

### Requirement: Own decorators above nested local mixins

For an installed component whose verified nested local constructor calls add disjoint plain fields to a single declared base, discovery SHALL preserve a verified compiled Lit decorator on the component's own public field. The declaration SHALL retain type authority. This proof MUST NOT establish reactive configuration for unrelated or inherited members.

#### Scenario: An installed Boolean field

- **WHEN** two nested local helpers return subclasses of their single inputs and the concrete component declares a Boolean `checked` field with a verified property decorator
- **THEN** eager and lazy records expose the `checked` attribute backed by the concrete class's `checked` declaration and verified Boolean conversion
- **AND** neither helper's plain fields acquire attributes

#### Scenario: Replaced, disabled and uncertain mappings

- **WHEN** the installed JS changes the field's alias, disables the mapping or restores the original decorator
- **THEN** an unchanged consumer sees only the effective mapping in both modes and fresh analysis agrees with the updated view
- **AND** an ambiguous class, conflicting base, replaced prototype, unknown decorator helper, field declared only on an added or inherited surface or missing implementation cannot authorize an attribute, while independent property checks survive

#### Scenario: Declaration authority and refresh

- **WHEN** an independent plain member changes type in a declaration, or an augmentation introduces and later removes a conflict
- **THEN** the independent member keeps its current declaration type and unrelated type edits preserve the verified own mapping
- **AND** ambiguous ownership prevents a mapping until a fresh proof succeeds, without comparing JavaScript and declaration shape
