## Why

[#10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) calls for an analysis command. Users currently need to infer from Problems and Output whether the active file has been checked and whether a pending edit can be analyzed yet. The [compatibility audit](../2026-12-26-retire-legacy-rule-aliases/audit.md) preserves the editor's separate scheduling preferences and shared project rule profile.

## What Changes

- Expose **TypeScript 7 Lit Analyzer: Analyze Active File** in the Command Palette for supported local JS and TS documents.
- Join or promote an eligible check and give a brief summary of the accepted result. Distinguish deferred work and unavailable analysis from zero findings. Keep project coverage separate from file diagnostics.
- Verify invocation and recovery in real VS Code, including a packaged installation. Document the command, trigger behavior and evidence.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vscode-lit-analysis` adds a user command for analysis of the current file.
- `editor-host-orchestration` defines how this command shares admission, work and freshness with editor analysis.

## Impact

Only the VS Code package, its desktop scenarios and editor guidance change. Core owns the rule decisions. Existing public session contracts, configuration, automatic triggers and the CLI stay unchanged.
