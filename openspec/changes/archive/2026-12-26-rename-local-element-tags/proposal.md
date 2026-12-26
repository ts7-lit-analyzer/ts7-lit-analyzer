## Why

[Issue #10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) needs an editor rename that keeps a custom element's registration, global type map and Lit consumers consistent. A point definition or a list of markup references cannot prove that a project-wide replacement is sound. In a two-file control, Native Preview rejected a request on the opening tag and offered just the map key from a different starting point.

## What Changes

- Prepare an explicit rename on a verified static Lit tag or its direct local registration. Return one deterministic edit plan covering the supported local registration, matching global `HTMLElementTagNameMap` keys and both ends of all matching static Lit elements in the configured project.
- Expose the operation in the real editor, including requests from a verified map key in an eligible implementation source. An authored local declaration file can be an edit target but never starts an analysis or a Lit rename. Reject unsafe edits as a whole. Preserve native TypeScript operations on other symbols.
- Document the boundary, test cancellation, incomplete or stale evidence, undo and provider interaction, and compare the packaged feature with the pinned analyzer.
- Leave property and attribute rename, dynamic references, arbitrary strings, JSX, stylesheet selectors, cross-project rewrites and changes to installed or generated artifacts outside this feature.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — permit transient inspection of closed project sources only for the explicit rename plan, verify a local registration and collect exact tag edits on one current project view.
- `editor-host-orchestration` — admit deliberate rename requests at direct source declarations as well as static markup without widening automatic provider work.
- `vscode-lit-analysis` — expose one current, workspace-local Rename Symbol result for a supported tag and preserve ordinary TypeScript behavior.

## Impact

Core uses the current project's discovery, checker and markup documents. The extension owns provider participation, document and disk freshness, local edit authority and the VS Code workspace edit. No CLI, rule policy, persisted project index, new compiler, settings or dependency changes are required.
