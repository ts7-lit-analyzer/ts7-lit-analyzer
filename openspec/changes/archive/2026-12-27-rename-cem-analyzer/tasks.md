# Tasks

## 1. Mechanical discovery rename

- [x] 1.1 Move `packages/cem-analyzer-ts7` to `packages/cem-analyzer` and rename the package to `@ts7-lit-analyzer/cem-analyzer`, updating the lockfile, current imports, package filters and source tests. Run focused discovery and core tests plus the installed root and `./embedded` export checks.
- [x] 1.2 Update CI selection, current documentation and release references without changing `openspec/changes/archive/` or `docs/research/`. Verify current links and confirm the old name remains only in historical records and the pre-rename comparison adapter and its fixtures.

## 2. Revision-safe performance comparisons

- [x] 2.1 Introduce revision-specific discovery descriptors for product materialization, manifests, workspace links, builds and installed graph validation. Add old-to-new and new-to-old fixtures proving each endpoint uses only its own directory and package name.
- [x] 2.2 Normalize only the validated discovery rename during compatibility checks and retain the original values for provenance. Add negative fixtures for third-party integrity, peer, build-tool, transitive, unrelated workspace, missing, ambiguous and substituted inputs; verify each still fails without a relative verdict.
- [x] 2.3 Document the revision-specific comparison contract in the performance guide and verify the affected selections preserve their existing coverage.

## 3. Integrated verification

- [x] 3.1 Run `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm exec openspec validate --all --strict`, then compare the implementation against every delta scenario.
- [x] 3.2 Run the complete functional suite, including discovery, core, CLI, real editor and installed package checks, and verify both comparison directions and third-party change rejection through functional fixtures. Keep timing evidence outside version control.
- [x] 3.3 Verify `automate-workspace-releases` starts only after the new name, all current references and the bidirectional graph evidence are complete, with no archive edits or npm compatibility alias.

Local verification covers graph compatibility and scenario selection. Full benchmark timings in both directions were excluded from this run.

## Workflow follow-up

- Sync the package-testing delta after implementation and validation, then archive this prerequisite before release automation.
- Verify the archived requirement and continue `automate-workspace-releases` with `@ts7-lit-analyzer/cem-analyzer`.
