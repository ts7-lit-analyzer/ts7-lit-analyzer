# Design

## Context

The existing imported route uses decorated fields as witnesses. Those witnesses are absent for helpers adding only instance behavior. The local constructor proof handles a different emit and must keep its narrow contract.

## Goals / Non-Goals

Verify the receiver independently with the existing isolated artifact reader, without attempting general evaluation, inferring reactive options from a signature, synthesizing a type, or trusting a file name alone.

## Decisions

1. Limit the new route to nested relative imported factories paired with unique declarations and stable installed implementations. Require each direct, undecorated returned class to extend its single input. Reject replacement, static configuration, ambiguous instance keys and unsupported constructor shapes.
2. Walk from the sole declared base to the outer factory. Match each added instance by checker identity to its emitted intersection part. Test the next constraint against the previous declared return type, never against the final intersection. Insufficient generic evidence stays unresolved.
3. Use the existing same-package barrel checks for a direct base import. Treat an unloaded barrel as evidence only and track all consulted artifacts with the usual budgets.
4. Use the existing own-decorator filter. Exclude competing implementation or declaration members from the eligible names. Require one own public field or both public accessors of the same symbol on this exact class. Preserve explicit disablement and effective overrides.
5. A missing nested implementation must not fall through to broad receiver recovery. Keep the existing independent single-factory override proof and verified decorated contributions separate. Check a missing outer implementation whose declared constraint would also accept the original base. For a nested decorated override, retain only the concrete replacement of a uniquely paired declaration member, without restoring any missing helper contribution. Present plain helpers still exclude their own surface names and instance writes.
6. Read the order of each constructor intersection from that factory's preserved parameter. Verify the input and the added type independently. Require a stable base value in the installed leaf and withhold the new route for unverified external imports.
7. Limit constructor writes to explicit plain assignments after argument forwarding. The Web Components platform call `this.attachInternals()` requires a default-library declaration and no competing helper, prototype write or installed class member. A merged platform symbol may repeat the same zero-argument method if all call signatures have the same checker return type. Unknown calls can mutate unrelated fields and are not evidence.

## Risks / Trade-offs

- A generic return may erase information about the concrete base. Withhold the mapping if the checker cannot verify the next constraint.
- A base declaration may be structurally interchangeable with another constructor. Verify identity through current resolution and the paired implementation, including redirected barrels.
- Imported decorated fields and local helpers use separate existing proofs. Keep those routes intact and avoid extra work on ordinary single calls.
