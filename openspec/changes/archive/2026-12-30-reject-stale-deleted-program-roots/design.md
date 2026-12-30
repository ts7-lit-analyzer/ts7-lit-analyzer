# Design

## Context

An editor refresh observes file removal independently of the TypeScript server. A captured candidate can omit the source text and program member while retaining the path in parsed roots. The latter are still supplied to discovery. Failing there converts temporary lag into a terminal graph error.

## Goals / Non-Goals

Keep the synchronization decision in the server adapter, using only existing candidate evidence and the host's explicit absence set. Preserve the current retry budget, the public error type, publication guards, transport semantics and server ownership.

## Decisions

1. Check absence on the canonical candidate after host input inspection and before discovery. Compare membership using the current program's file-name rules. A stale list is a veto, and empty lists do not replace the required source and config checks.
2. Use the existing source synchronization failure for mismatches. Reuse ordinary candidate disposal, cancellation, retries and final validation. Do not retry associations, suppress missing roots, parse configurations again or load a deleted path.
3. Do no extra membership work on an ordinary edit. Bound deletion work to one comparison pass over each captured list and the set of removed paths. Keep path normalization independent of on-disk existence.

## Risks / Trade-offs

- A root explicitly retained by configuration may never disappear. Preserve bounded unavailability while the host requires its absence. Never invent membership or substitute a different program.
- A file can be replaced, renamed or change case. Exercise the candidate’s own case policy, preserve unrelated paths, and verify recovery after a failed refresh using the same server project.
- Server delivery may lag past the retry bound under load. Separate failures to synchronize from incorrectly admitting partial evidence. Validate the real editor without extending timing budgets.
