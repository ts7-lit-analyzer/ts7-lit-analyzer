# Design

## Context

TypeScript permits a function returning a value where a callback returning `void` is expected. The helper can ignore that value. A syntax check on `ItemTemplate<T>` does not tell which behavior the program declared.

## Goals / Non-Goals

Preserve the existing overload, package and call checks. Resolve the generic renderer before selecting a result. Optional renderer reachability is separate work in #79.

## Decisions

1. Verify the type of the referenced item template in the original overload declaration, including the two-argument path through an optional third parameter. Reject unions before counting signatures, since a synthesized return can hide an incompatible branch. Require one non-generic call signature with two required parameters, the overload's item type, a number index and the exact unknown result.
2. Keep checks within core and use only the captured checker. Do not query project diagnostics, create projections, invoke callbacks or rely on text equality for type identity. Preserve the checker result for an unsupported call.
3. Exercise declaration edits and both discovery modes. Use a separate fixture with no independent property error to confirm CLI ranges and the incomplete policy.

## Risks / Trade-offs

- A permissive callback check can mistakenly accept `void`, `any` or the wrong type parameter. Include explicit negative controls and a real Lit control.
- Limit extra work to selected repeat calls. A repeated-use probe showed redundant queries on the same declaration. Share its verification by type node for one file check only. Never cache the chosen renderer, argument types or callback results.
