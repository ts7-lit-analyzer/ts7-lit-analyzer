# Proposal

## Why

[Issue #120](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/120) tracks a registration import that preserved 180 of 181 graph edges but discarded both tracked component records and triggered two framework passes across 92 files. The [invalidation audit](../../../../docs/research/2026-12-31-invalidation-audit.md) also found paths where retaining the index still requires checking every source.

## What Changes

- Preserve unaffected registration, implementation, documentation and enrichment evidence across verified changes in package reachability, including an independent addition to the global tag map.
- Reconcile removals, restored overlays, scope growth and verified disk changes according to their actual effects. Retain conservative verification when observation or semantic evidence is insufficient.
- Make incremental work measurable through the first subsequent enrichment and editor request. Check identity, correctness and scaling independently of latency.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` will bound repeated work for verified reachability and owned-session transitions.
- `editor-host-orchestration` will preserve verifiable disk change evidence across a live project refresh.
- `performance-review` will require deterministic checks of unaffected work and separate comparable editor measurements.

## Impact

Changes affect discovery, the internal core-to-editor refresh boundary and test instrumentation. Public registry APIs, checker lifetimes, diagnostics, CLI selection and editor commands retain their existing contracts. No new runtime dependency is planned.

Cold catalog strategies remain in #112, unchanged tab transitions in #51 and reporting policy in #98. Residency settings and stylesheet scheduling can be addressed independently.
