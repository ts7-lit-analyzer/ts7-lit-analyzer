# Design

## Context

The performance runner currently exports one shared package directory list, uses it for product materialization and lockfile validation, and expects workspace dependency links to use the same name on both revisions. Replacing that list with `cem-analyzer` would make a pre-rename revision unreadable and would change the workspace-resolution evidence that `package-testing` protects.

The rename is still unpublished, so no npm alias or user migration is required. Historical OpenSpec changes and research must retain their original names.

## Goals / Non-Goals

**Goals:**

- Perform a complete mechanical rename without changing analyzer behavior or public API shape.
- Materialize each revision from its own discovery identity and validate its own lockfile before comparison.
- Permit only the proven discovery rename and preserve rejection of every unrelated graph change.
- Run the full product suite and bidirectional comparison regressions before release automation starts.

**Non-Goals:**

- No edits to `openspec/changes/archive/` or `docs/research/`, compatibility alias, semantic change or release workflow implementation.
- No blanket dependency-difference allowlist, source-path substitution in older revisions or reduced performance coverage.

## Decisions

### Land one mechanical rename

Move the directory and change the public name in the same commit. Update current imports, workspace filters, lockfile entries, test expectations, CI selection, performance helpers and current documentation, including the release change's prerequisite and discovery README references. Preserve historical archives and research unchanged.

Keep the existing discovery APIs, package version constant and dependency behavior. Verify root and `./embedded` imports through the installed package under the new name.

### Resolve a logical discovery product per revision

Replace the single directory string with a small revision-specific descriptor containing the discovery directory and public package name. Each materialized endpoint determines that descriptor from its own manifest and lockfile, allowing either supported pair:

| Revision      | Directory                   | Package name                         |
| ------------- | --------------------------- | ------------------------------------ |
| Before rename | `packages/cem-analyzer-ts7` | `@ts7-lit-analyzer/cem-analyzer-ts7` |
| After rename  | `packages/cem-analyzer`     | `@ts7-lit-analyzer/cem-analyzer`     |

Product input enumeration includes the descriptor's directory only when it exists in that endpoint; the other historical path is not required. Core manifests, workspace links, build scripts and package filters resolve the descriptor local to that revision. The current checkout and installed lockfile receive the same treatment before any cross-revision normalization.

### Normalize only after validating each graph independently

First validate every endpoint's manifest, importer and workspace links against its own descriptor. Then map the discovery directory, package name and corresponding link endpoints to one logical `discovery` role solely for `requireCompatible` comparison. The original values remain available for error messages and provenance.

The rename exception is accepted only when the complete differing key set is explained by that mapping and all external resolutions, integrity, peer contexts, compiler inputs and remaining workspace links are identical. An actual third-party or unrelated workspace change still fails. No alternate path, test-only package or transitive dependency can satisfy the discovery input.

### Test both directions and negative controls

Add descriptor fixtures for old-to-new and new-to-old comparisons. Verify materialization with only the historical directory present, installed graph equivalence, and rejection of missing, ambiguous or substituted discovery inputs. Add independent cases showing that an actual third-party integrity, peer, build-tool, transitive or unrelated workspace change still blocks comparison.

Run discovery, core, CLI and editor suites, the offline installed root and `./embedded` checks, and the affected performance comparisons in both directions. Preserve existing functional expectations and keep timings outside version control.

## Risks / Trade-offs

- **A shared package list could remain in an untested path** → Audit all product materialization, graph, build and selection call sites and run both comparison directions with the old directory absent in the new revision and vice versa.
- **Rename normalization could hide a real graph change** → Compare complete differing key sets and require exact equality for every external and unrelated input before allowing the exception.
- **A broad rename could obscure release changes** → Use a dedicated mechanical commit and prerequisite change, then start release automation only after full regression and independent review.

## Migration Plan

1. Land the mechanical rename and revision-specific comparison support in `rename-cem-analyzer`.
2. Run full functional checks and both rename-direction performance comparisons, including actual dependency-change rejection.
3. Sync and archive the change after validation and review.
4. Start `automate-workspace-releases` with only the new public discovery name; historical records require no migration.
