## ADDED Requirements

### Requirement: Explicit unknown sources in direct property assignments

For a single expression-only property binding, core SHALL preserve the current non-error unknown type as a checker operand when the expression directly references a unique variable, parameter, field or property signature annotated with the unknown keyword. This includes parentheses, a named property access and a simple object binding to an explicitly annotated field of a typed initializer without rest or a default. Both operands MUST come from the same captured project and snapshot.

#### Scenario: Explicit sources and flow

- **WHEN** a variable, parameter, named field or simple destructured field supplies such an unknown to a numeric property
- **THEN** the checker rejects the write and core has complete evidence
- **AND** narrowing the same source to number before the write or changing its declaration to number makes it compatible in both incremental and fresh analysis

#### Scenario: Named and destructured fields on a typed record

- **WHEN** `type Action = {img: unknown}`, `action: Action` and `config: Record<string, Action>` supply `action.img` and `img` from `const {img} = config[key]` to separate image `.src` writes
- **THEN** each write has one error on `src` and neither write is incomplete

#### Scenario: Effective target

- **WHEN** an explicit unknown is written to a property accepting unknown or any, including through a setter whose getter returns a number
- **THEN** the checker accepts it with complete coverage
- **AND** a numeric setter rejects the source even with a broader getter, while an unresolved, erroneous or unavailable write type stays incomplete

#### Scenario: No inference from lost information

- **WHEN** an expression type is unavailable, erroneous or inferred as unknown without the supported declaration evidence, including contextual call results, an unconstrained helper or a directive argument
- **THEN** it remains incomplete without a speculative assignment diagnostic
- **AND** a direct Lit `live(raw)` with unknown input stays incomplete while `live(42)` still fails against a string property
- **AND** unknown child, listener, toggle and ordinary attribute values keep their existing coverage policies
