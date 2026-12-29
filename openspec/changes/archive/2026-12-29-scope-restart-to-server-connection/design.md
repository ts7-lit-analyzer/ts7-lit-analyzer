# Design

## Context

The host creates a coordinator for each active connection. Native Preview owns the server shared by all projects in the window. A warning can remain in the notification center after the project changes or a new connection replaces the old one.

## Goals / Non-Goals

Honor explicit restarts on the same connection. Preserve the existing checks before displaying a warning, the once-per-connection limit and the normal recovery path. Leave analysis acceptance, automatic retries and the upstream synchronization race unchanged.

## Decisions

- Validate project ownership, run freshness, candidate inputs and live documents synchronously before offering recovery. Keep the warning allowance available when this check fails.
- Use the existing host connection identity check immediately before executing the restart command. A replacement can use the same SDK. Release the check on connection teardown and when the UI settles.
- Remove pending dependency tracking. The notification needs no project state or document versions after it appears. Keep the issue link independent of connection identity.

## Risks / Trade-offs

A user can intentionally restart after the project recovers. The warning explains that the action affects all projects in the window. A late click after connection replacement gives feedback without affecting the new server.
