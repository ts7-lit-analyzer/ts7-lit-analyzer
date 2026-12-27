# Design

## Context

The dispatcher already gives a matching rule precedence when muted. Its directive visitor also receives a syntactic argument count that has drifted from Lit's declarations. For example, `ref()` accepts no argument.

## Goals / Non-Goals

Give a placement rule enough information to check each binding. Keep rendering evidence, placement and call checking separate. Future custom placement can reuse the same constraints after resolving a configured export. No settings format or plugin loading is introduced.

## Decisions

- Verify export origins in core. Reuse resolved tag declarations from extraction and checker identities for calls. Check the owning package and the chain of namespace accesses in the same program. Keep explicit language settings, static tags and the neutral discovery contract intact. Allow optional calls on definite Lit exports.
- Establish the supported repeat declaration before interpreting its callback. Keep uncertainty when compiler settings erase an optional renderer. Pass directly nested helper expressions through the existing child resolver.
- Retain the visitor and its precedence. Match canonical exports against declarative restrictions for part kind, attribute name and interpolation structure. Keep unlisted directives unrestricted by this rule. Use declaration identity to avoid matching unrelated functions.
- TypeScript checks the call. Remove the parallel signature table and the text payload comparison for `unsafeHTML`, `unsafeSVG` and `unsafeMathML`. Preserve shape guards for evidence recovery and safe Quick Fix edits. Preserve the checker comparison against a receiving property for `live`.
- Follow the selected Lit signature and reuse the map callback evidence for `repeat`. With an absent or undefined third argument Lit renders the second callback. With a definite third callback it renders that callback and uses the second only for keys. Keep unresolved cases incomplete. Use the same snapshot and avoid evaluating user code.

## Risks / Trade-offs

- A borrowed namespace can expose the real export's type. Verify direct references before reporting placement and keep uncertain evidence visible.
- Users running only the Lit CLI will see fewer errors for invalid calls. Document which checks belong to TypeScript. Preserve the separate coverage channel and the existing failure flag.
- Additional checker calls for repeated content can affect response time. Compare paired runs and verify Catalog and synthetic examples.
