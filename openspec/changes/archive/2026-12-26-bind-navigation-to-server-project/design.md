## Context

The public entry at `@ts7-lit-analyzer/analyzer-core/server` constructs a connection with projects. The connection factory and synchronization error are its two runtime exports in the accepted [packaging scenario](../../../specs/package-testing/spec.md#scenario-the-host-and-core-share-markup-name-syntax). [Issue #133](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/133) introduced project-backed navigation in this branch. A free export added during that work broke the packaging contract even though its modified assertion passed.

## Goals / Non-Goals

Restore that boundary while keeping the existing map implementation, editor integration and data contracts. Do not edit the active CI proposal or weaken the packaging invariant. No transition alias, new entry point or fallback resolution path is necessary.

## Decisions

1. **Keep the operation with its owner.** Add `resolveDefinition(fileName, offset, host, signal)` to `ServerProject`. Delegate to the existing implementation with the actual owning project object captured by the factory. Preserve project identity even for a detached or rebound method. No new server, snapshot or host-owned resolver. Keep the existing public types on the server entry as type-only exports. Do not expose the standalone function elsewhere.
2. **Preserve behavior at the call site.** Update the editor adapter to request resolution from its current project. Keep the guards around the final synchronous delivery, cancellation signal, per-request local authority, cache domain and original-source verification unchanged. Use the same path for real project regression tests. Internal algorithm tests with synthetic hosts can exercise the internal routine through a package-local import, provided genuine project ownership and delivery are covered separately.
3. **Prove the installed contract.** Assert exactly the two approved runtime names in the packed consumer. Typecheck the method and host contracts with the deployed package, including rejection of an old definition object as input. Keep the alias, fallback, cancellation, disposal, two-owner and warm-cache controls and check the new call in a real Native Preview host and installed extension. Test-double signatures must still match the public interface and reject unplanned work.

## Risks / Trade-offs

The new method is required on project implementations, including test doubles. An accidental runtime type import could introduce a cycle. Check direct built and isolated installed entry points. Treat the intermediate named export as unreleased branch work and update all branch callers together. Preserve previous grouped navigation and work controls for the final comparison.
