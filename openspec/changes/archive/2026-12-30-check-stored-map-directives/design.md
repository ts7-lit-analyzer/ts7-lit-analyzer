# Design

## Context

A DirectiveResult type alone cannot distinguish a genuine map call from an opaque wrapper. For a directly interpolated local binding the consumer checker can resolve the declaration and its original initializer in the current snapshot.

## Goals / Non-Goals

Recover the exact non-escaping local case. Keep complex aliases, mutable object graphs, class methods and other directive families outside this change.

## Decisions

1. Use the existing wrapper classification as the entry point, so ordinary identifiers incur no declaration lookup. Require a unique same-file constant, a direct interpolation after its declaration and no exports or uses that can mutate or leak the wrapper. Verify all consuming tags through canonical Lit exports even for explicitly configured tags. Reject unsupported uses or dynamic scope. Restrict reference work to proven wrapper candidates and reuse syntax checks within a captured analysis.
2. Verify the original helper export, selected signature, matching result type and backing directive class in the same checker. Check the non-generic input signature, argument, render input and update tuple with TypeScript, the string render result, and the update result consisting of string and the canonical noChange from this installation. A changed class cannot authorize placement from a wrapper alone. Keep explicit widening, optional calls, spread and borrowed namespaces outside the proof.
3. Apply placement at the use site through the existing rule callback and keep the normal string comparison. Direct-call repair requirements remain unchanged. Keep any memoization within the file analysis.

## Risks / Trade-offs

- A constant reference alone cannot prove that the stored object was never mutated. Reject unsupported uses, including assignment through an alias, and check repeated template uses independently. The analysis trusts canonical Lit to consume direct interpolations. It does not track later mutations through another object such as a returned template’s values array.
- An initializer edit or a second use can invalidate a previously valid proof. Compare repeated analysis with a new session and check the common path separately.
