# Proposal

## Why

[Issue #110](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/110) covers the first use of a component from an installed dependency. Importing `@example/ui/icon.js` makes `ui-icon` discoverable, yet typing `<ui-` can omit `ui-button` until another file imports it.

## What Changes

- Combine existing project registrations with source-labelled names from direct dependencies. Keep external names separate from checker-backed member information.
- Distinguish an unknown tag from a known registration with a missing static import path. Keep the unknown-tag warning for external metadata alone. Retain uncertainty when a runtime path cannot be checked.
- Expose public component exports and direct definitions on demand. Offer only the declaring package. Exclude incidental imports from route selection. Share syntax extraction with recovery. A unique route inferred from a package's global tag map is available only to completion.
- Refresh results as dependencies change without importing the library into the user's project.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-diagnostics` — report large package indexes and preserve the incomplete coverage policy.

- `ts7-component-discovery` — discover names and public routes outside the current program with and without manifests.
- `component-registry` — expose one consistent lookup across both sources and retain semantic boundaries.
- `lit-binding-rules` — classify external tags and check static registration paths per consumer.
- `lit-template-analysis` — complete dependency tag names and describe routes independently of diagnostics.
- `editor-host-orchestration` — publish current dependency results and recheck affected consumers.
- `vscode-lit-analysis` — show sources and distinguish type-derived suggestions.

## Impact

Discovery, core, the CLI's shared diagnostics and VS Code consume the same evidence. The editor must keep initial documentation responsive. [Issue #82](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/82) owns import edits on completion acceptance and Quick Fix, including final validation and Undo. This change makes no edits outside the tag and adds no virtual imports.
