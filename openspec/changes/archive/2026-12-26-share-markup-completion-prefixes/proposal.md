## Why

[BD-10, #132](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/132) identifies two sources of Lit completion syntax. The host can restart an event as a property after an internal dot, miss a value after one quote or schedule a retry that core will reject if their recognition diverges. [#91](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/91) assigns shared language semantics to core.

## What Changes

- Expose synchronous recognition of binding starts, continuation text and empty value positions in core using text and UTF-16 offsets. Preserve the existing bare-name API.
- Have the VS Code host consume the syntax hints while retaining all responsibility for editing events, pending requests, automatic preferences, retries, cancellation and presenting a checked list.
- Verify actual insertion, exact ranges and absence of late or duplicate lists during rapid typing in a focused real editor. Check the installed core exports separately.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` gains a host-neutral syntax contract for completion prefixes.
- `vscode-lit-analysis` specifies the handoff for a dotted event and the two lone quote styles during a pending request.

## Impact

Affects the public core entry point, completion syntax helpers, the VS Code host and public consumer and editor checks. Startup admission in #127, semantic candidates, replacement ranges, discovery, CLI reports and diagnostics keep their current contracts. No new dependency or server request is needed.
