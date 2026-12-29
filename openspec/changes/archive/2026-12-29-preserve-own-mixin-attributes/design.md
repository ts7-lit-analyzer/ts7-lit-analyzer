# Design

## Context

Installed discovery currently treats a missing single-call base proof as ambiguity for the whole class. A two-layer declaration emits one intersection of added constructors followed by a single type query. Both helpers in #100 are local and return undecorated subclasses.

## Goals / Non-Goals

Preserve independently verified own decorators in both discovery modes. Leave mixed or opaque chains, arbitrary control flow and new inherited mappings outside this change. Preserve the existing single-call and returned-class checks.

## Decisions

1. Reuse bounded syntax inspection and the local helper integrity checks. Require nested direct one-argument calls, a single matching base import, stable bindings and an unambiguous emitted constructor intersection. Inspect the JS subclass, constructor forwarding and plain initializers for safe behavior. Independently validate the declaration constructors in the consumer checker. Reject collisions and unsupported shapes without comparing JS and declaration fields or types. Avoid executing helpers or admitting JS into the consumer.
2. Keep the receiver's export, class and prototype checks independent of decorator selection. Only a verified compiler helper on this class and a corresponding own public declaration may establish its configuration. Keep this result separate from verified base forwarding. Retain the heritage gap for inherited facts and static maps, and admit only decorators with a unique public declaration directly on the concrete class. Verify this again after augmentations. Preserve existing alias, disabling and property policies.
3. Reuse the installed artifact and checker invalidation path. Exercise negative and positive transitions on unchanged consumers without mutating earlier records.

## Risks / Trade-offs

- Matching only a field spelling could transfer a decorator to the wrong class. Require exact class and member ownership, including on declaration edits.
- Broader helper scanning could weaken existing proofs. Retain the existing single-call exclusions and test rebinding, replacements, conflicting additions and unrelated receivers.
