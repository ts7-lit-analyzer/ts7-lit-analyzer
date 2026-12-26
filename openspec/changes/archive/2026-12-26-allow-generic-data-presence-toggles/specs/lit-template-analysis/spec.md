# Spec Delta

## ADDED Requirements

### Requirement: Generic data attribute presence evidence

A generic `data-*` attribute with a nonempty suffix SHALL carry independent evidence for presence and ordinary text. Core SHALL apply this only through existing namespace-aware generic attribute resolution. Explicit component aliases and session vocabulary SHALL retain their own conversion and uncertainty. A generic name MUST NOT create a property, member type, boolean text converter or inferred list of names.

#### Scenario: HTML and SVG presence

- **WHEN** a recognized generic data name occurs on an HTML element, a custom element without that alias, or an available SVG element
- **THEN** a toggle can express presence while an ordinary binding remains a text attribute
- **AND** HTML case normalization stays within HTML, with no new evidence for a bare `data-`, an unrelated string attribute or an unavailable SVG receiver

#### Scenario: Missing platform or receiver

- **WHEN** a generic data toggle on native HTML lacks the project's DOM library, the HTML or SVG receiver is unavailable, or the registration is ambiguous
- **THEN** its assignment evidence stays incomplete and neither a boolean nor a string source produces a speculative toggle diagnosis
- **AND** independent attribute spelling and ordinary text evidence are preserved, and a known registered component does not require an additional tag map entry

#### Scenario: Explicit alias and session evidence

- **WHEN** a reactive component explicitly maps a data attribute to a string, a boolean or an unavailable converter, or HTML data declares its own text choices or boolean presence
- **THEN** that explicit evidence retains its existing target behavior, including incomplete conversion evidence, without falling through to generic presence
- **AND** the same spelling on another receiver or in another session retains its own evidence
