# Design

## Context

Verification of a factory is shared across calls in a single binding context. A new warm analysis creates a new context and can repeat the entire proof even when the program, installed sources and binding are unchanged. Owned lazy discovery deliberately advances the generation on repeated admission of the same scope. A registry view alone is therefore too short-lived for this semantic fact.

## Goals / Non-Goals

Eliminate avoidable warm semantic work. Leave the first proof, uncertain inputs, branch classification, placement, diagnostic policy, project ownership and the program lifetime unchanged. Do not retain native types, complete results of a file check or the private state of a discovery publication.

## Decisions

1. Create a detached empty identity when the project context installs its active source evidence. A program, its resolved package graph and the installed source set form one unit. Give embedded readers only the marker under a valid lease. A file path, implementation text or registry layout cannot capture all three inputs. Keep the existing rules for generation changes, admission and enrichment.
2. Use weak keys for the exact source identity and original expression node. An equally spelled import or a position in a reused parsed template cannot stand in for the expression. A change to the registry generation alone may preserve this input proof. It never allows a feature or a batch to skip its own generation checks.
3. Keep only a completed positive classification consisting of primitive markers for the call and, if present, its sentinel alternative. The initial checker proof remains the sole source. Ordinary alternatives still require independent evaluation. Keep concurrent promises local to the current binding context.
4. Stage new proofs only within one analysis batch, on its final view after enrichment. Check the lease and cancellation on access. Publish the primitive results synchronously beside current results only after sibling reads and contextual checks succeed, pending name requests settle under their existing error handling, and the final view check succeeds. A cancelled, failed or superseded batch discards its pending proofs. Readers never share pending promises. Continue to run the ordinary semantic and rule pipeline.

## Risks / Trade-offs

- An edit may leave the text unchanged and redirect a package. Exercise a removed implementation guard and a repaired dependency, and compare with freshly opened sessions.
- A cache can conceal errors for another part or conditional arm. Use the same factory in an element, a property and a genuinely invalid conditional, and keep the original UTF-16 locations.
- Extra key lookups can outweigh the benefit. Count native module resolution and mode checks separately using the installed factory fixture, with positive and inconclusive cases in different files. Compare cold, repeated and edited workloads. Keep ordinary resident updates as controls and measure the cost of checking separately from the cost of updating the registry.
