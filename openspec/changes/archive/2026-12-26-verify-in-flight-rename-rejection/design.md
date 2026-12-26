# Design

## Context

The third rejection in the Linux run at `94a1d29` received a two-file edit. A full initial Lit edit has four files. The stack points to the new-consumer case. Neither the participants nor the point at which the request became stale were recorded. A previous write to a closed file and its immediate restoration can leave an outstanding notification. The current readiness check uses the opening tag and only drains work already known to the host. A request at the map key can reach Native Preview if the Lit provider cannot claim it.

## Goals / Non-Goals

- Demonstrate a claimed rename, a specific reason to reject, zero partial edits and recovery in a real host.
- Keep the existing command, file permissions, actual mutations, cancellation, ordinary TypeScript rename and editor recovery controls. Leave provider eligibility and production scheduling alone.

## Decisions

1. Reconcile only the setup and cleanup from prior operations. An explicit notification through the established test coordinator followed by accepted work can establish a known disk state even on filesystems that omit mode events. Deliver any prior setup or restoration through the existing coordinator's external-file notification and wait for orchestration to settle. Check the owning runtime has accepted its current revision, its saved input agrees with the restored bytes or mode and the owning project is still current. Idle alone cannot acknowledge a future notification. Require a bounded wait for readiness and verify the exact range and placeholder with the Lit provider's `prepareRename`. The built-in prepare command could succeed via another provider.
2. Use the existing test-only `host.testing.renames` instance registered with VS Code. Observe the actual invocation of `provideRenameEdits` for the expected document, key and replacement. Preserve the receiver and return value, and restore the original in cleanup. A missing invocation or a delegated answer fails setup. Check both the provider result and the exact command result outside the provider. Any nonempty answer after a claim fails the test. The operation under assertion runs once.
3. Intercept the current server project's `verifyProjectInputs` only for the two in-flight checks as in the existing test. Await its successful verification and complete a synchronous disk write before releasing its result. Require the exact order of a valid plan, completed mutation and settled Lit response. Record that order and verify the effect on disk outside the provider, where the provider cannot swallow an assertion failure. Deliver no manual notifications between verification and the response. Report the case and returned participants on failure.
4. Check all participants and expected occurrences after recovery. Keep native controls and closing-tag behavior unchanged. Out-of-order setup delivery can be reproduced with a controlled notification through the existing test surface.

## Risks / Trade-offs

- A notification arriving while preparing the key can prevent the claim. A waiting condition may establish readiness. It cannot turn a nonempty edit or an unexecuted mutation into a pass.
- If the reproduced command returns a partial result after a proved claim, stop and investigate the provider. The test must not hide a production failure by draining the target change first.
