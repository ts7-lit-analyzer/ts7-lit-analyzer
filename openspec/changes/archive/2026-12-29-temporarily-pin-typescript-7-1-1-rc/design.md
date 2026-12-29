# Design

## Context

The extension uses an independently selected Native Preview server. The CLI starts its own SDK. A passing version check alone cannot establish protocol compatibility.

## Goals / Non-Goals

Use one RC throughout current products and verify the actual editor connection. Preserve the legacy comparison fixture, retry limits, existing diagnostics and user settings.

## Decisions

- Keep strict fourteen-day quarantine, trust and build policies in both workspaces. Regenerate locks with pnpm. Verify frozen installs and each native distribution.
- Use SemVer precedence for prereleases and ignore build metadata when comparing versions. Keep the existing project handshake for every version that qualifies.
- After all stable distributions clear quarantine, restore the stable pins, minimum, documentation and probes together, regenerate locks without exceptions and rerun validation.

## Risks / Trade-offs

Compiler differences can affect discovery order and the server protocol. Check ordered discovery output, CLI diagnostics and the installed VSIX. Treat the two SDKs as independent performance runs.

## Verification

The full suite ran against the pinned client and server in VS Code 1.140.0 with Native Preview 1.0.2. The real host rejected the bundled 7.0.2 SDK and verified initialization and restart with 7.1.1-rc. The installed VSIX passed its editor checks. A separate isolated probe using the RC client and a 7.1.2 server passed project routing, cross-document edits and restart. This probe covers those operations only. The pending-lookup downgrade and recovery test uses controlled SDK events.
