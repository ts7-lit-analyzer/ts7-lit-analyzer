# Design

## Context

The editor already bounds acquisition retries for open buffers and external changes. Run acceptance validates project ownership and input revisions before reporting errors. Native Preview owns the server shared by projects in the window.

## Goals / Non-Goals

Offer recovery for persistent source lag without delaying analysis. Leave standalone stylesheet handling, the upstream bug, compiler state and retry policy outside this change.

## Decisions

- Distinguish exhaustion with a typed error from the end of the project retry loop. Notify only through the current failure path. Keep existing logs and project state.
- Scope suppression to one coordinator per connection and set it before starting asynchronous UI work. Check freshness again before a restart. Navigation opens only the fixed upstream URL and makes no assertion about the cause.
- Run the Native Preview restart command and rely on normal reinitialization. Handle rejected actions without retrying or changing analysis results. Use the actual extension host with controlled choices to avoid restarting a user's session or opening a browser in tests.

## Risks / Trade-offs

Dismissing the warning suppresses later prompts on that connection, including failures in another project. Output remains available. A restart affects all projects using the shared server, so the warning states that scope.
