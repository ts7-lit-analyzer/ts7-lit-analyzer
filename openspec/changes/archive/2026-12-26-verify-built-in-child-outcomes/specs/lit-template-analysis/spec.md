# Spec Delta

## ADDED Requirements

### Requirement: Proven outcomes of built-in rendering helpers

Core SHALL use the captured checker and verified Lit export to classify direct `map`, `cache`, `keyed` and `until` calls in child parts. It MUST retain every reachable uncertain outcome and preserve existing behavior for other parts, opaque directives and ordinary iterables. It MUST NOT execute template code or infer behavior from a name, borrowed namespace type, wrapper type or rendered type text alone.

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
