# Design

## Context

Current recovery treats every single helper as a source of inherited contributions or as a supported forwarding operation. The existing nested path can establish a narrower claim about the concrete field by matching the returned subclass with the consumer intersection, then checking both routes to the base. This case needs the same proof at depth one.

## Goals / Non-Goals

Support only direct, plain, relative, verified factories and matching base exports in the selected installed package. Keep runtime side effects, inherited configuration and completeness separate. No general evaluation of JavaScript and no assumption from member names or type text.

## Decisions

1. Route one flattened relative input through the existing imported-decorator verification. Reject missing or forwarded helpers, conflicting configuration, competing instance shapes, unstable bindings and incompatible checker evidence. Do not retry an uncertain input as a different ownership claim.
2. Require the shared flattened-base verifier to match the value export on both sides. A skipped barrel is verification evidence only. Preserve the existing path for a supported bare side-effect import. Any direct static import or re-export of the barrel in the emitted module, including a named, default or namespace binding or star export, disqualifies this fallback. Compare direct relative references by observed physical file identity inside the existing trusted package and artifact budget. Reject missing, denied, escaping and unresolvable paths. Track retargeted links on updates. Do not fetch or parse unrelated module contents. Keep the existing loaded route separate. This check makes no global claim about execution of transitive modules.
3. Even when the earlier single-call declaration check finds the base, the new proof supplies no general inheritance or static spreading authority. Do not register its base as verified for that purpose. Keep missing-helper recovery confined to its established matching-import case.
4. Preserve declaration-side checker identity and existing resource, cache and invalidation boundaries. Confirm aliases, disabled options and coverage in fresh and edited views.

## Risks / Trade-offs

- Redirects or a factory that merely has the right shape could otherwise grant a false mapping. Regress module and constructor identity separately.
- An extra read is justified only to prove the skipped route. Limit inspection to the established package boundary and measure cold, cached and edit costs.
