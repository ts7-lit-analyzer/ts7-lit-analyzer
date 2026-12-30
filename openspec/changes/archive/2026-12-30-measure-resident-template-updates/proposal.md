# Proposal

## Why

[Issue #94](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/94) asks why updating a single template in a long-lived configured project can be much slower than repeating the same analysis. The existing large in-memory control combines different work and does not isolate a disk-backed consumer update, reanalysis and a private contextual write.

## What Changes

- Add a named core workload for a configured project on disk at two fixed sizes, using the existing registry in both performance commands.
- Separate time spent updating the registry from time spent analyzing the selected dashboard. Verify stable input, template-only edits, contextual literals and a real dependency change against clean results.
- Collect per-operation work and child layer evidence in a separate process. Document the diagnosis and its limits without committing machine-specific timings.
- Let the native SDK retain unchanged source inputs for a compatible owned overlay update. Reuse neutral registration evidence only for a proven isolated expression change. Continue to verify graph roots and edges and analyze against the successor.
- In ordinary reconciliation, also refresh a destination that gains a registration through a redirected import.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `package-testing` — Specify a reproducible resident consumer workload with independent measurements and correctness controls.
- `ts7-component-discovery` — Specify when an owned lazy session can avoid a project-wide registration pass.

## Impact

Owned discovery snapshot creation and registration refresh, performance drivers, focused regression tests and research documentation. Keep the existing default controls, public product APIs, verification guarantees and editor behavior unchanged.
