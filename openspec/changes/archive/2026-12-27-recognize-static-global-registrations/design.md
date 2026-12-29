# Design

## Context

Vanilla discovery checks receiver spelling and requires a literal. The core registration visitor separately requires a literal and compares the receiver symbol with the global variable. The property on window can have a different symbol. See proposal.md and #84.

## Goals / Non-Goals

Keep one definition of supported DOM calls in the captured TypeScript program. Preserve decorated registrations, scoped registries, installed metadata boundaries and safe rename eligibility. Exclude general constant evaluation, registry aliases, computed access and new rename operations.

## Decisions

- Share narrow recognition helpers via discovery's embedded entry. Verify the receiver binding against the program's DOM global and the property origin for window. Structural assignability alone could accept a shadow or lookalike. Avoid fresh program creation and keep cached facts checker-local.
- For an identifier use its uniquely resolved local const declaration, with a preceding direct string literal initializer in the same file. Reject imports, aliases, mutable bindings and computed expressions even if their type is a single string. Never execute an initializer.
- Keep discovery evidence on the call and rule diagnostics on the use-site argument. Continue to require literal text and the existing direct receiver for rename. Leave direct custom registry matching independent.
- Retain the narrow trailing literal edit optimization. Other registration edits must refresh evidence, with incremental tests comparing current tags to fresh collection.

## Risks / Trade-offs

- Global checks can add checker traffic. Filter syntax first, batch candidates and measure discovery before and after.
- A declaration with the right spelling can be unrelated. Exercise shadowed parameters and fake objects alongside true DOM and scoped receivers.
- Static recognition does not predict whether a call will execute. Restrict proof to the supported declarations and leave dynamic names unresolved.
