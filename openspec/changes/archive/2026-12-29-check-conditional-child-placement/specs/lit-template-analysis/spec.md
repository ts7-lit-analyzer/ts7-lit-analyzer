# Spec Delta

## ADDED Requirements

### Requirement: Placement evidence with a supplied conditional fallback

For a verified Lit `when` child call with a supplied fallback, core SHALL preserve the checker result and supplement it with direct directive provenance from proven reachable inline callbacks. It MUST NOT infer placement from a wrapper type, a local lookalike or a callback that cannot run.

#### Scenario: Either branch carries a directive

- **WHEN** a checked boolean condition selects between a direct inline `ref` result and a template in either order
- **THEN** the reachable directive has placement evidence and the template retains ordinary checker analysis with no residual coverage issue
- **AND** two templates remain complete and an independent opaque callback remains incomplete even if its wrapper equals the known result

#### Scenario: A reachable result loses its type

- **WHEN** a verified direct `ref` callback is paired in either order with a callback returning `unknown` or an opaque value typed as the same directive wrapper
- **THEN** the reachable placement violation remains visible alongside exactly one `binding-type-unavailable` or `unsupported-lit-binding-value` respectively, even when the ordinary result collapses to a single type
- **AND** fallback edits and rule suppression preserve the independent issue for as long as that branch remains reachable

#### Scenario: Reachability and identity

- **WHEN** a checked condition rules out a branch or the selected function is a local copy of the signature
- **THEN** that branch or local call supplies no directive placement evidence
- **AND** aliases of verified exports work while unresolved calls, optional or spread arguments, and unverified callbacks retain existing uncertainty policies
