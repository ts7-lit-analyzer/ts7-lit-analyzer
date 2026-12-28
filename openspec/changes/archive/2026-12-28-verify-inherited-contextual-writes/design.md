## Context

The #52 check currently requires the member parent to be the receiver class. Removing that guard alone would map both spans through the receiver file, even for an imported base. A different declaration at the same offsets could then appear valid.

## Goals / Non-Goals

Support inherited annotated class fields and setters, including the class surface of a mixin constructor intersection. Keep the existing named non-generic component, fixed Lit tag, assignment, suppression and same-snapshot checks. Leave generic substitution, structural signatures, unannotated members and caches outside this change.

## Decisions

1. Ask the checker for the effective member of the concrete receiver. Require a unique field or setter on a non-generic class and verify its annotation against the write target in each snapshot. Reject competing declarations including structural signatures, allowing a paired getter from the same class. A base search by name could bypass an override. The mixin factory itself can be generic when the exposed declaration and receiver are concrete.
2. Store separate source identities for receiver and member. Compare file name, exact expected text and independently remapped spans after projection. Use the existing verified element map or local receiver and the actual assignment in the private layer. Keep native types inside their own program.
3. Preserve the existing request batch and cancellation guards. Avoid additional lookups on successful writes. Measure first admitted file and extra files separately from steady state and compare production results with a baseline.

## Risks / Trade-offs

More eligible files may require additional semantic diagnostics. An inherited write must never make a rejected assignment disappear. Exercise separate files with offsets shifted by different projections, setter asymmetry, shadowing, ambiguous and generic declarations, and compare refreshed sessions to fresh ones. If evidence is insufficient, keep the mismatch. Reverting this change restores the prior eligibility restriction.
