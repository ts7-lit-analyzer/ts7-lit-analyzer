# Proposal

## Why

[Issue #93](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/93) tracks the upgrade to TypeScript 7.1.2. The stable API client sends project handles that the beta server cannot resolve. Opening a pipe succeeds, yet project queries fail. A matching client and SDK passed the same real editor probe.

## What Changes

- Pin the workspace, core, discovery, extension and independent reference fixture to 7.1.2. The CLI obtains TypeScript through its production dependencies.
- **BREAKING** Require an active TypeScript SDK of at least 7.1.2 in VS Code. Reject older SDKs before connecting and recover on a compatible initialization.
- Verify the packaged CLI, VSIX, editor and discovery results with the stable client.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `editor-host-orchestration` raises the minimum active SDK to 7.1.2.
- `package-testing` pins the real editor verification to 7.1.2.

## Impact

Both dependency locks, the SDK admission check, user guidance, editor test drivers, packaging assertions and the recorded discovery fixture change together. Native Preview and VS Code pins stay fixed. No user settings are modified.
