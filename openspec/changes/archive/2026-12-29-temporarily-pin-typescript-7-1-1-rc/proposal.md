# Proposal

## Why

[Issue #93](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/93) targets TypeScript 7.1.2. Until the SDK and its native packages clear the standard fourteen-day quarantine, use 7.1.1-rc across both workspaces.

## What Changes

- Pin TypeScript 7.1.1-rc in every current consumer and remove both release-age exception lists.
- Lower the active SDK floor temporarily. Keep the API handshake, connection lifecycle and recovery checks.
- Align release guidance, tests, performance drivers and installed products with the temporary SDK.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `editor-host-orchestration` accepts a compatible server starting at 7.1.1-rc.
- `package-testing` verifies the exact RC in a real editor and tests older SDK rejection.

## Impact

The CLI, discovery, core, VSIX, root tooling and reference project share the RC. The legacy fixture keeps its independent compiler. Restoring 7.1.2 after quarantine remains part of #93.
