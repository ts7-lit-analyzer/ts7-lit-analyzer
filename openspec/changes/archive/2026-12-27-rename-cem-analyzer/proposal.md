# Proposal

## Why

As a prerequisite for [issue #46](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46), we will rename discovery before the first publication. The discovery name `@ts7-lit-analyzer/cem-analyzer-ts7` repeats the TypeScript generation already present in its scope. Renaming it now avoids a public migration later, but a directory and package rename must not make performance comparisons seek the new path in an older revision or weaken dependency-graph verification.

## What Changes

- Move `packages/cem-analyzer-ts7` to `packages/cem-analyzer` and rename the public package to `@ts7-lit-analyzer/cem-analyzer`.
- Update the workspace lockfile, current source imports, package filters, CI, tests, performance helpers and current documentation. Preserve `openspec/changes/archive/` and `docs/research/` as historical records.
- Give each comparison revision its own discovery directory, package name, manifest and workspace-link mapping. Normalize only the intended discovery identity change for cross-revision comparison; never apply the new path or package name to the old revision.
- Prove equivalent external resolutions, compiler inputs and workspace links in both comparison directions. Actual third-party dependency, integrity, peer, build-tool or transitive-graph changes continue to block comparison.
- Verify the complete workspace and the installed discovery root and `./embedded` exports under the new name. Land this change before `automate-workspace-releases`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `package-testing`: Adds revision-specific discovery identity and bidirectional rename-comparison requirements while preserving the existing dependency and workspace-resolution contracts.

## Impact

The change mechanically renames the discovery directory and public package across current code and documentation, plus the performance comparison runner and its tests. No analyzer behavior or public API shape changes. Historical archives remain untouched, and no npm compatibility alias is needed because the package has not been published.
