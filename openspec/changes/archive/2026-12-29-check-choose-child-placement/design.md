# Design

## Context

Lit compares each key to the input with strict equality and invokes only the first matching callback. If nothing matches it invokes the optional fallback, otherwise it returns undefined. The published declaration has one shared result parameter, so a wrapper alone cannot identify its originating call.

## Goals / Non-Goals

Prove selection for finite string, number and Boolean literal inputs, inline tuples and synchronous inline results. Exclude open input domains, indirect tables, computed keys, spreads, optional dispatch and arbitrary control flow. Do not execute code or reimplement TypeScript assignability.

## Decisions

1. Reuse shared canonical export and selected signature checks. Verify the input, pair, callback and result relationships of the installed declaration in the captured checker. Reject local lookalikes and altered declarations with additional outcomes.
2. Use the flow type at the input expression, independent of generic widening. Use checker literal values for the input and unambiguous inline keys. Remove matched values in source order using JavaScript primitive equality. Duplicate keys, impossible cases and covered fallbacks do not supply placement evidence. Only inspect the fallback for remaining values. Missing fallback contributes undefined.
3. Reuse verified inline child result handling with the same rule and range. Require checker evidence for each selected callback and preserve separate opaque or unavailable outcomes, including identical directive wrapper types. Unsupported shapes follow ordinary analysis without speculative findings.
4. Keep selection evidence within the captured analysis operation. Recompute it on a later request. Publishing results independently would break atomic batch publication when a sibling fails or is cancelled. Measure repeated selection separately to make the cost of the new checks visible.

## Risks / Trade-offs

- A callback's inferred result can be broader than its body. Do not recover placement through assertions, annotations or a borrowed signature.
- Literal reachability and type compatibility have different jobs. Never use textual type representations or assignability as a substitute for runtime first-match equality.
- Avoid new checker work outside candidate helper calls.
