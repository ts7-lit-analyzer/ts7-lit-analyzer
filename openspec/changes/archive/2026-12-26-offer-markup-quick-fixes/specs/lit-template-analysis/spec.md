# Spec Delta

## ADDED Requirements

### Requirement: Verified quick fixes for markup diagnostics

Core SHALL offer deterministic on-demand actions for supported, unsuppressed findings on the current analysis. Each action SHALL identify the rule, original diagnostic range and title and supply one all-or-nothing batch of exact file-local UTF-16 edits. Calculating or discarding an action MUST NOT alter the source, findings, coverage or suppression.

#### Scenario: An unambiguous misspelling

- **WHEN** a supported unknown tag, property, attribute, toggle name, event or explicit direct-child slot has one verified nearby spelling for that kind, receiver and namespace
- **THEN** the action corrects the name or static slot value with the canonical spelling and preserves modifiers, surrounding quotes and expressions
- **AND** a paired tag such as `<x-crad>${child}</x-crad>` gets a single action correcting both occurrences to `x-card` if that is the only supported candidate

#### Scenario: The binding needs a different modifier

- **WHEN** an expression-only ordinary binding supplies a proven boolean to a presence attribute such as `disabled`, or a toggle supplies a valid plain string to an unconstrained string attribute such as `title`
- **THEN** a correction adds or removes only the toggle modifier
- **WHEN** a complex value is incorrectly assigned through an ordinary component attribute with a proven alias and a compatible writable field
- **THEN** the correction uses the actual property name with the property modifier, preserving the original value

#### Scenario: A misplaced canonical map directive

- **WHEN** a single, direct one-argument Lit `classMap` or `styleMap` call is reported for placement on the wrong named part and can use the corresponding ordinary attribute
- **THEN** the correction changes only the binding head to `class` or `style`, including for a verified import alias
- **AND** an unrelated function of the same name, a nested or mixed result, uncertain identity, a wrong argument count or a child-only directive does not authorize this edit

#### Scenario: No reliable correction exists

- **WHEN** a candidate is ambiguous, speculative, provisional, duplicated on the element, in a different namespace, supplied only by a display hint or unsupported for its receiver
- **THEN** no edit to that candidate is returned
- **AND** dynamic or recovered names, uncertain pairs, unsafe markup transformations, protected spans, an invalid request range or unsuccessful projection cannot yield partial or guessed edits
- **AND** a modifier correction requires positive evidence for the source and destination even if a related rule is disabled

#### Scenario: Independent current actions

- **WHEN** the caller requests a caret or selection in a file with several findings, including suppressed or disabled rules
- **THEN** only intersecting, eligible diagnostic instances contribute actions, with identical behavior in eager and lazy views
- **AND** cancellation or supersession rejects the query without returning stale results, including when there are no actions
- **AND** edits into a supported nested template preserve its outer structure, CRLF, unrelated source escapes and non-BMP characters
