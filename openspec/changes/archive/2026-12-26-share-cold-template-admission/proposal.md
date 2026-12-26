## Why

[BD-5, #127](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/127) identifies a TypeScript token scanner in the VS Code host. A restored document can receive its first request before Native Preview has a usable program. Other hosts need the same inexpensive distinction between plausible template text and ordinary TypeScript. Only verified evidence can supply a feature.

## What Changes

- Expose a synchronous, text-only core query for a potential template position. Move the cold scanner behind it and remove direct runtime TypeScript scanner dependencies from the editor host.
- Keep the startup deadline, cancellation, tab tracking, first publication, save policy and final validation in the host.
- Exercise completion and definition independently through real window restores as well as a warm control. Guard the package boundary and the production distribution.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` owns the cold lexical query with UTF-16 offsets.
- `editor-host-orchestration` joins current work for eligible cold requests under a bounded wait.

## Impact

Core gains one additive host-neutral export. The extension consumes it during admission. This preserves current provisional documentation and navigation requirements in `vscode-lit-analysis`, existing packaging and restored window checks in `package-testing`, and the CLI, registry and standalone discovery contracts. The architecture and evidence follow [#91](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/91).
