# Design

## Context

A direct `ref` call can absorb a primitive alternative into its structurally empty result type. The element check therefore examines the original arms. The existing declaration path filter rejects a different Lit installation but cannot distinguish two unique symbols declared in the same module.

## Goals / Non-Goals

Recognize only genuine `nothing` and `noChange` alternatives in this proof. Apply this decision when an existing helper such as `guard` or `ifDefined` passes the conditional to the same element check. Keep the existing rules for helper recognition, standalone value classification, ordinary values and installed directives. Preserve both host contracts.

## Decisions

1. Keep the inexpensive name and path checks. Use the same binding context and checker to compare the original unique symbol with the module export. Read a property of the module's value type and resolve its alias. This supports a local declaration later exported by name without admitting type-only exports, including through a re-export. When both supported declaration modules occur in the captured program, the canonical `lit-html.d.ts` export decides whether a symbol declared in its `index.d.ts` sibling qualifies. A re-export of the same symbol works in either direction. A standalone `index.d.ts` can establish its own exports. Do not search the filesystem or follow a second project.
2. Require the original reference to lead to that value. Named imports, real namespace paths with property access or a static string key, re-exports and immutable aliases of proven values can supply it. Before trusting a resolved alias, check the use-site import declaration and the imported name on the module value type. A named re-export or star export restricted to types cannot supply a value, even when the checker still exposes the same unique-symbol type at the use site. Check namespace origins before sharing any member proof. A borrowed namespace, a computed key without a literal, a type assertion or an ambient declaration with only a `typeof` annotation does not prove the initializer. This use-site check applies to the conditional proof. Keep the existing guard declaration check for the callback and its additional `noChange` result.
3. When identity is unproven, decline the special proof and use the existing general outcome path. An absorbed alternative leaves the wrapper opaque. An explicit union retains its ordinary independent outcomes. Keep rule reporting and source ranges outside this helper. The analyzer does not request or duplicate TypeScript diagnostics for invalid imports.
4. Exercise a nested declaration and genuine aliases in both orders. Compare edits against a fresh session to catch accidental retention of the old symbol. The new check needs no projection, additional snapshot, persistent cache or discovery changes.

## Risks / Trade-offs

- A module with incomplete export information may lose the specialized proof. Retaining uncertainty is safer than accepting a different symbol.
- Limit checker work to candidate sentinel arms. Compare requests for one and many occurrences. Share repeated export lookups only inside a single binding context, retaining a distinct proof for each original reference. Measure repeated analysis and an update in addition to the general paired controls.
