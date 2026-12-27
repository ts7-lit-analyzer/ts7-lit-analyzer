## MODIFIED Requirements

### Requirement: Proven outcomes of built-in rendering helpers

Core SHALL use the captured checker and verified Lit export to classify direct `map`, `repeat`, `cache`, `keyed` and `until` calls in child parts. It MUST retain every reachable uncertain outcome and apply placement restrictions in other parts and preserve existing behavior for opaque directives and ordinary iterables. It MUST NOT execute template code or infer behavior from a name, borrowed namespace type, wrapper type or rendered type text alone.

#### Scenario: An iterable retains the callback result

- **WHEN** a caller uses Lit's `map` with a supported iterable and an unambiguous callback whose checked result is a template, text or another supported child
- **THEN** the yielded values have complete child coverage even when the generator declaration exposes `unknown`
- **AND** an unknown callback result, indeterminate callable or unrelated generator with an unknown yield remains incomplete

#### Scenario: An absent input cannot yield callback results

- **WHEN** a verified Lit `map` call receives an input whose checker type is definitely `undefined` and a callback that would return an unknown value or an element-only directive
- **THEN** no child outcome, incomplete check or placement finding originates from that unreachable callback result
- **AND** an iterable input that can also be `undefined` still requires checking possible callback outcomes

#### Scenario: Cached or keyed content

- **WHEN** a verified `cache(view)` or `keyed(key, view)` appears in a child
- **THEN** the original view is checked as child content, including its nested directives, and the key supplies no rendered outcome
- **AND** an opaque directive or uncertain view remains incomplete

#### Scenario: A pending value has earlier or later alternatives

- **WHEN** `until` receives one or more promises and a synchronous placeholder
- **THEN** each reachable fulfillment and the first certain synchronous fallback contribute their child outcomes, and pending work without a fallback may preserve existing content
- **AND** uncertainty in any reachable outcome stays visible even alongside a known template
- **AND** a later argument cannot introduce a finding once a definite synchronous fallback has won

#### Scenario: Provenance follows the exported value

- **WHEN** a helper comes through a named alias, a namespace import or a re-export of the original Lit declaration
- **THEN** direct calls use the same verified evidence as the original import in both eager and lazy modes
- **AND** unrelated local helpers and borrowed module signatures retain their ordinary results, including incomplete coverage when their effect is unknown

#### Scenario: Repeated content comes from the item renderer

- **WHEN** a verified Lit `repeat` call has a two-argument renderer or an explicitly undefined third argument
- **THEN** the second argument supplies the rendered result
- **AND** when a third callback is present only its result supplies content and the key supplies none
- **AND** known template results remain supported, a directly returned element-only directive fails placement and an unknown renderer result produces incomplete coverage on the original child expression
- **AND** nested templates retain their independent binding checks

#### Scenario: Reachable repeated outcomes

- **WHEN** a third renderer may be undefined, including with strict null checks disabled
- **THEN** a possible unknown second renderer keeps coverage incomplete
- **AND** a definite third renderer still excludes the key
- **AND** an altered declaration without the supported renderer contract cannot prove a rendered value

#### Scenario: Nested renderer expressions

- **WHEN** an inferred arrow directly returns another verified repeat call
- **THEN** a renderable inner result yields complete coverage and an element-only directive fails placement on the original child range
- **AND** arbitrary unknown values remain incomplete

## ADDED Requirements

### Requirement: Shared Lit export provenance

Core SHALL use the same project and snapshot to verify package ownership and value provenance for automatic HTML, SVG and CSS selection and built-in directive semantics. It MUST NOT infer a genuine export from a borrowed namespace type or file name alone. Explicit language selections SHALL remain independent of this proof.

#### Scenario: Namespace chains and borrowed objects

- **WHEN** nested namespace exports supply Lit tags or directives
- **THEN** they retain the behavior of direct imports including static markup safety
- **AND** a local object typed as the module cannot select an automatic language or supply a built-in directive
- **AND** explicitly configured wrapper tags retain their configured language

#### Scenario: Immutable namespace aliases and dynamic imports

- **WHEN** a tag or directive receiver resolves through constant aliases, parentheses, non-null assertions or `satisfies` to a namespace import or an awaited literal dynamic import
- **THEN** automatic HTML, SVG and CSS selection and directive checks preserve the diagnostics and source ranges of direct namespace access
- **AND** mutable aliases, cycles, borrowed namespace types and unresolved imports cannot establish that origin
