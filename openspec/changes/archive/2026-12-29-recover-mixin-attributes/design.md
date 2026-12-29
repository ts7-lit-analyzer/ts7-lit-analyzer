# Design

## Context

The existing mixin proof preserves fields declared on the supplied base. In #96 the public field comes from an additional constructor in an intersection. The decorator lives on a local class inside the factory. A shared surface may describe multiple components with different effective configurations.

## Goals / Non-Goals

Recover the verified field configuration without broadening the standalone checker API or adding consumer-specific decisions to discovery. Arbitrary higher-order code, executing package helpers and guessing from file names are outside scope.

## Decisions

1. Start at the concrete heritage expression. Resolve the factory and single supplied constructor. Verify the preserved type parameter, its constraint, the added instance declaration and the effective public property with the captured checker. Require an unambiguous returned class extending that parameter. Structural assignability to the constraint alone cannot identify the field.
2. For source use current symbols and the existing Lit strategy for the returned class. For installed packages use the trusted resolution graph, declaration export and paired JS binding. Match the emitted constructor intersection to the factory contribution, including package instance and resolution mode. Use the bounded supplementary JS program for runtime identity and transfer only detached configuration and origin evidence after validating the route. Keep all declaration and assignability checks on the consumer checker. Reuse verified decorator handling on the exact returned class and prototype within the factory's lexical scope. Preserve helper checks and artifact budgets.
3. Select mappings per concrete component. Preserve the actual configuration writer separately from the receiver and canonical field declaration. Identify the local class by factory scope and declaration location, retaining verified installed origin. A file and class name alone can collide. Do not mutate a shared surface. Apply existing override and alias precedence before publication. An independently verified subclass decorator can supply a replacement alias even if the inherited proof is withheld. Keep conflicts local to affected fields.
4. Track positive and negative resolution inputs, source declarations, augmentations and installed artifacts through existing dependency tracking. Recheck identity after relevant changes and reuse parsed artifacts on unrelated edits. Native objects stay within their captured checker lifetime.

## Risks / Trade-offs

- A structurally identical export, shadowed decorator or substituted return could introduce a false mapping → test each against independent properties and reject unsupported factory bodies.
- Multiple layers could hide a replacement → require proof through each relevant layer and leave uncertain mappings incomplete.
- A package rebuild can leave the declaration unchanged → compare refreshed and fresh records after JS-only changes, deletion and restoration, with work counters on unrelated edits.
