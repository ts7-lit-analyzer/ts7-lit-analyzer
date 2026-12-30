# Design

## Context

TypeScript rejects assignment to a readonly field and to a getter without a setter. In a compiled Lit probe a readonly field updated, a decorated getter kept its value, and a getter with noAccessor threw. A custom converter transformed the same attribute input again. A verified setter already supplies an independent checker target, but source discovery currently scans only field decorators.

## Goals / Non-Goals

Recover facts for supported legacy accessors, demonstrate which conclusions survive compilation, and protect unrelated findings. Standard decorators, arbitrary emit recovery, execution of analyzed code and a new readonly-write diagnostic are out of scope.

## Decisions

1. Keep syntactic screening, change tracking and decorator collection in the Lit strategy. Confirm legacy mode from the owning program. Accept literal instance names on implemented accessors, preserve source identities and treat a canonical Lit decorator combined with another decorator on the descriptor as an unresolved write to that member. Arbitrary decorators can change the descriptor or replace Lit settings. A nearer uncertain write must hide a displaced base mapping. Reuse existing option handling and visibility gates.
2. Use existing binding rules and registry write references from the final checker. Conversion alone neither establishes a public setter nor proves the target accepts its result. Number can produce NaN without throwing. Apply numeric-input policy on verified writable targets and retain incomplete coverage elsewhere.
3. Use the existing registry write query for an own accessor with inbound configuration in `no-incompatible-property-type`. Use the source of the decorator for visibility and ranges, even when a static declaration has the same name. Keep the existing field checks. A confirmed getter alone cannot establish inbound type incompatibility.
4. Mark a public getter with a private or protected setter as readonly in the manifest. Restrict property suggestions to public declarations, since framework metadata can also describe hidden fields. Preserve separate attribute evidence and the read type.
5. Use a controlled fixture compiled with the workspace TypeScript with `experimentalDecorators: true` and `useDefineForClassFields: false`. Compare direct assignments with separate fresh Lit instances for property and attribute writes. Explicitly dispatch observed attribute callbacks under the Node DOM shim. Compare source, installed declarations with emitted JS and declarations alone. Remove implementation evidence only from the static analysis case.

## Risks / Trade-offs

- The Node shim does not model browser scheduling or the VS Code host. Check the real framework update cycle and published editor APIs separately and record any live checks still required.
- A previously unrecognized name may become a known name with incomplete conversion. Do not count this as resolved type coverage.
