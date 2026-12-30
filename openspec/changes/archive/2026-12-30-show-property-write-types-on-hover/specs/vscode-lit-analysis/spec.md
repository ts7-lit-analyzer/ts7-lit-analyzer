# Spec Delta

## MODIFIED Requirements

### Requirement: Property language features

For tracked project sources the extension SHALL expose completion, hover and definition from current core property results. It SHALL preserve case, source positions and canonical target evidence. It MUST NOT supply speculative results for unrelated positions, cancelled requests, stale state or unavailable evidence.

#### Scenario: Complete an unfinished property name

- **WHEN** a user invokes completion after `.co` inside an unfinished `<counter-element` start tag
- **THEN** accepting `count` replaces only the property-name prefix and leaves exactly one leading dot
- **AND** an existing binding on that element is excluded while the same binding on a different element does not suppress the candidate

#### Scenario: Hover and navigate to the property

- **WHEN** the user hovers over `count` and requests definition in the counter fixture
- **THEN** the hover covers only the property name and presents its current checker write type when available, otherwise its available read type, with untrusted documentation
- **AND** navigation links the name to the declaring property, including an inherited base property, using its verified mapped location when available and its canonical declaration URI and range otherwise

#### Scenario: Hover on an asymmetric or read-only property binding

- **WHEN** the current editor requests hover on a native or component property binding before or after a TypeScript server restart
- **THEN** the extension renders the current core result, including a confirmed read-only indication, without deciding write eligibility
- **AND** an asymmetric setter takes precedence, a read fallback cannot change diagnostics and an unresolved generic setter alone is not marked read-only
- **AND** ordinary attribute and expression hovers keep their existing behavior

#### Scenario: No applicable result

- **WHEN** the cursor is outside a recognized binding, the tag is unresolved, static markup is uncertain or the operation loses its current version before returning
- **THEN** this extension contributes no unsupported item, hover or target and leaves other providers available
