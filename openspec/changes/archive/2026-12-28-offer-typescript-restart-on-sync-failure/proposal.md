# Offer TypeScript restart after synchronization retries

## Why

During the [TypeScript 7.1.2 upgrade](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/93), a new registration shared by two projects could remain missing in one program. [TypeScript #66082](https://github.com/microsoft/TypeScript/issues/66082) reproduces one cause. Users currently have to find recovery guidance in Output.

## What Changes

Show a non-modal warning once per server connection after a current Lit project exhausts its source synchronization retries. Offer an explicit server restart and a link to the related upstream report. Keep dismissal silent.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `editor-host-orchestration` gains user-directed recovery after source synchronization exhaustion.

## Impact

Only the VS Code host and its tests and usage guide change. The shared server restarts only on explicit request. The CLI, core, retry schedules, SDK requirement and analysis results stay unchanged.
