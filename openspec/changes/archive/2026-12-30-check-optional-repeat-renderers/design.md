# Design

## Context

Lit checks `template === undefined` before assigning the second callback as the renderer. The current direct helper path rejects a union before consulting that fallback. The resolved non-union ItemTemplate declaration proof in #80 remains a prerequisite.

## Goals / Non-Goals

Expose both alternatives for a verified optional renderer. Keep knowledge of Lit in shared semantics. Preserve existing behavior for other rendering helpers, borrowed signatures and calls without verified evidence.

## Decisions

1. Use the selected overload and verify the iterable once. With strict null checks, validate the entire argument against its parameter before separating an undefined branch from the callback. Check each distinct callable constituent of the third argument independently. A union of two supported callbacks differs from one callback with competing signatures, which stays uncertain. Require a proven undefined constituent for a fallback.
2. Collect outcomes independently. Retain the expression node only when an existing proof links it to the inferred callback return. Do not recover erased alternatives from names, text or a new type projection.
3. With null checks disabled, keep the current definite callback guard. Use the existing placement visitor and policy for reports and suppression.

## Risks / Trade-offs

- A key is not normally child content. Require positive evidence for the absent branch before checking it as a renderer.
- Uncertainty must not hide an independent violation. Test each ordering, policy and the built command.
