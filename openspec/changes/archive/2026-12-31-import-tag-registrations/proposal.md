# Import custom element registrations

## Why

[Issue #82](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/82) closes the gap between finding a tag and loading its registration. After [#110](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/110), a user can discover `ui-button` and see its package, but must still identify and insert the correct import manually.

## What Changes

- Prepare one file-local side-effect import on demand using existing tag lookup and registration evidence. Handle local ESM modules and the declaring package's public entries, including dependencies already in the TypeScript program.
- Attach a single-use command to eligible opening-tag suggestions even with diagnostics off. Share lazy resolution with preview. Disclose the source and possible inference before acceptance.
- Offer an explicit Quick Fix for a current `no-missing-import` with confirmed registration. Keep manifest-only and labelled type inference exclusive to completion.
- Recheck the accepted tag and current route before adding a side-effect import. Give the import its own Undo step. Revalidate Quick Fix at application.
- Withhold a confirmed package import when a dynamic argument can name its provider according to the current TS7 checker. Keep unrelated and unconstrained loaders from vetoing that route.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — prepare local and package registration edits for an individual tag or diagnostic.
- `editor-host-orchestration` — check completion freshness at command execution and Quick Fix freshness at execution.
- `vscode-lit-analysis` — import after native completion, preserve typing and apply the registration Quick Fix.

## Impact

Core prepares edits. The extension validates editor context. VS Code owns completion acceptance and Undo. Discovery and the registry remain sources of evidence. No additional index, CLI edits, rule changes, new dependencies or speculative TS program roots are required. Update the editor guide and parity matrix after verification.
