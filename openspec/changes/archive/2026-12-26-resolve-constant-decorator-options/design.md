## Context

The Lit strategy already recognizes the decorator and compiled helper. Its option reader treats a bare identifier as unresolved. That uncertainty correctly blocks negative attribute diagnostics and hides any older mapping. Discovery needs evidence about the local value before it enters the existing reader.

## Goals / Non-Goals

Support earlier same-file object constants, including `as const`, used directly in one or more verified Lit property decorators. Apply the same rule to the corresponding JavaScript in the existing supplementary program. Keep unresolved options and the property write type independent.

Exclude imported objects, chains of aliases, function evaluation, deriving keys from type annotations, new helper formats, changes to static maps and a general-purpose constant evaluator.

## Decisions

1. Resolve the argument only during full Lit collection and only after decorator identity is established. Use the current checker and source file to prove a single earlier local constant declaration, the direct object initializer and safe uses. Transparent syntax may be unwrapped without interpreting a value. A matching name alone cannot establish identity.
2. A constant binding does not freeze its value. Allow only the declaration and direct arguments of verified property decorators. Restrict compiled references to the verified supplementary helper path. A call matching the name of a candidate helper alone supplies no proof, even as another use. Reject mutation, escapes, ambiguous ordering and other unproved uses conservatively. Avoid a per-member whole-program walk. Keep any shared lookup local to the relevant source and snapshot.
3. Pass the proven object to the existing option reader. Retain the decorator as member evidence, individual initializer ranges as option evidence and the argument itself as the fallback for an unresolved reference. Keep existing handling of spreads, conversion references and write order. Use the same supplementary verification and declaration precedence as inline options.
4. Account for all uses when deciding if evidence survives a refresh, including previously rejected candidates. A body-only edit or simple template substitution can now affect a mapping. The Lit strategy supplies the stability proof and discovery checks its neutral dependency or veto before reusing local facts in both observed and unobserved updates. Unrelated records and established static template reuse stay independent. Keep Lit syntax out of session code.
5. Exercise the existing consumers without adapter-specific exceptions. Compare the pinned legacy CLI and the current CLI on both forms and verify inherited completion in the real extension host. Check regenerated results against retained views on edits.

## Risks / Trade-offs

A conservative use check can leave a safe but unsupported escape incomplete. This is preferable to presenting a stale alias or warning about a valid attribute. Whole-file scans per decorator would penalize large libraries, so collect only the evidence needed by actual candidates and share work within the scan. Collision and mutation controls must fail closed even when a value has a literal type.

## Migration Plan

No public shape or configuration changes. Reverting the discovery change restores the prior incomplete mapping. Keep the unresolved regression and the exact host expectations with the accepted behavior.
