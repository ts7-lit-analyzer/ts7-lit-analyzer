## Why

[BD-11, #133](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/133) identifies an editor-specific implementation of declaration map decoding and fallback. An additional host would have to reproduce it to navigate an inherited field or a documented event. [#91](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/91) assigns shared language features to core and live inputs to hosts.

## What Changes

- Give the server-backed core a host-neutral operation for resolving canonical targets to verified original declarations, with independent canonical fallback. Keep the existing isolated syntax check and canonical definition and index APIs.
- Keep local read authorization, limits, live buffers and the final editor publication gate in VS Code. Verify every request against current evidence, including changes while a different target is being checked.
- Maintain bounded reuse for unchanged inputs and share reads, decoding and syntax work. Exercise linked, copied and declaration-only packages in desktop, packaged and independent consumer checks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `component-registry` adds server-backed resolution of already verified declaration targets.
- `editor-host-orchestration` clarifies the host's input and validation boundary.
- `vscode-lit-analysis` delegates map interpretation and per-target fallback to core while preserving the navigation contract.

## Impact

Affects the core server entry point, VS Code navigation adapter, dependency ownership, tests and documentation. Keep the existing pinned codec, installed consumer, VSIX notices and comparable navigation instrumentation. No new project, discovery fact, filesystem permission, network access or change to binding behavior.
