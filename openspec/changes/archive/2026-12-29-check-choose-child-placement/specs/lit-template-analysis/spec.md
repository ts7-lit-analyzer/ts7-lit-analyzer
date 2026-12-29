# Spec Delta

## ADDED Requirements

### Requirement: First-match selection in a Lit choose child

Core SHALL use the verified Lit export and checked call evidence to determine reachable callback outcomes for an inline `choose` child over finite primitive literal alternatives. It MUST NOT execute template code or infer directive identity from a wrapper type.

#### Scenario: Selection order and fallback

- **WHEN** a checked string, number or Boolean literal input or finite union is compared to an ordered list of literal case pairs
- **THEN** each input selects only the first strictly equal key and the fallback is reachable only if at least one input remains unmatched
- **AND** an omitted fallback contributes undefined for unmatched inputs and does not create an issue

#### Scenario: Unsupported or uncertain evidence

- **WHEN** a lookalike, changed signature, dynamic table, spread, unproven key or open input domain prevents proof
- **THEN** core preserves ordinary checker analysis without claiming placement from those callbacks

#### Scenario: Mixed outcomes and narrowed inputs

- **WHEN** a reachable misplaced directive is paired with an opaque or unknown callback in either order
- **THEN** exactly one original-range coverage issue for the uncertain callback accompanies placement, even if the inferred result collapses to a shared wrapper or unknown
- **AND** when flow narrows the input to a single key with a clean first match, a duplicate or fallback supplying either result contributes neither a finding nor an issue
