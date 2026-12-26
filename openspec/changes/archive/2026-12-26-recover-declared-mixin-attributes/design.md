# Design

## Context

The #113 reproduction emits a private constructor intersection and a local function with one parameter. That function declares a class extending the parameter and returns that class. Its signature is absent from the declaration file. The existing mixin verifier follows imported signatures and therefore cannot establish this route. The installed JavaScript program already has a verified heritage path for forwarding a base.

## Goals / Non-Goals

Prove the local route using bounded, static evidence. Preserve direct and imported base verification, including the imported helper's constraint and export checks. Leave arbitrary function execution, unrelated mixin declaration output and inference from consumers outside scope.

## Decisions

1. Reuse the canonical declaration intersection and verified module and export association. Require a single class base and a constructible additional contribution that cannot displace the relevant base members. A single `typeof` token alone cannot prove inheritance.
2. Restrict the local proof to an unambiguous module binding with a direct single-argument call and an unmodified class extending its parameter and returned unchanged. Support the actual TS7 emit for simple additional instance fields. Reject unsafe rebinding, replacements, shadowing, metadata mutation, unsupported control flow and conflicting contributions. Use the existing installed syntax and isolated checker boundary. Do not compare symbols from different programs.
3. Feed the proven relationship to the existing heritage and evidence pipeline. Key the relationship by the receiving class so two calls to one helper can retain different bases. Preserve owner provenance, effective overrides, explicit disablement and current artifact dependencies. A separate Lit-specific metadata merge in core would bypass standalone discovery and hide ambiguous evidence.
4. Record the declaration and checker dependencies of local proof attempts, including rejections, through the same invalidation mechanism as imported helpers. A consumer augmentation can change member collisions without an artifact change. Keep the existing fast path for verified unrelated edits.

## Risks / Trade-offs

- Declarations can be stale. Use the selected implementation and verify both directions of an alias-only rebuild against fresh analysis.
- A permissive helper match can assign metadata to the wrong class. Exercise contradictory emitted files, hostile lookalikes and incomplete declaration-only inputs independently.
- Keep the extra work local to matching candidates and reuse the artifact traversal budgets. Check metadata, eager and lazy measurements and existing imported mixin controls.
