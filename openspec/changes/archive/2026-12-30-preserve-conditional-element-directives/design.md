# Design

## Context

A direct `ref` receives placement checks from the shared rule visitor. Splitting a conditional union currently discards the original call and leaves a `DirectiveResult` from a built-in directive with opaque output.

## Goals / Non-Goals

Keep both alternatives verifiable in this common element binding. General control flow, custom asynchronous directive effects and new settings are out of scope.

## Decisions

1. Use the existing TypeScript expression node and checker only for a conditional in element position. Unwrap parentheses and verify the two branch types cover the checker result. The public `DirectiveResult` can be structurally empty. TypeScript can return just the wrapper even when the other arm is a sentinel or a number. Allow that precise reduction if the wrapper matches and the checker confirms the other arm is assignable to it. Require one direct canonical `ref` with a checked `DirectiveResult` for the module’s exported `RefDirective` class and either a recognized Lit sentinel or a checked ordinary primitive chosen by a broad boolean condition. Exclude inferred ordinary failures when a condition has narrowed or has uncertain reachability. Retain the usual handling of spreads and unavailable types.
2. Use the existing export resolution and part outcomes. Match the selected signature and wrapper using the captured checker before dispatching placement to the rule visitor. Keep ordinary union processing as the fallback, so an unrelated call with an identical wrapper or an erased branch cannot receive credit.
3. Exercise both directions with aliases and unknown alternatives in eager and lazy analysis, plus a built CLI example. Compare edits with a fresh project.

## Risks / Trade-offs

- Narrowed conditions, uncertain branches and overlapping unions must never turn opaque values into proven reference directives. Preserve existing outcomes outside the verified forms.
- Limit extra checker calls to candidate element conditionals. No projection, second snapshot or cross-request cache is needed.
