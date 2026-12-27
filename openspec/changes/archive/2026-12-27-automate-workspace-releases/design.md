# Design

## Context

The workspace pins Node 26 and pnpm 12.14.0, uses `workspace:*` for internal runtime dependencies and already tests packed packages and an installed VSIX. Three npm packages are private and all four product versions are `0.0.0`; discovery and core also export that literal. The accepted package-testing specification repeats it. Pull-request workflows execute candidate code read-only, while release credentials must never reach those jobs.

The maintainer has configured a protected `release` environment limited to `main`, with required review and a stage-only `NPM_TOKEN` for the first release. Immutable releases are enabled. The first npm packages cannot have Trusted Publishers until they exist. Subsequent releases can use OIDC restricted to staging.

## Goals / Non-Goals

**Goals:**

- Use native pnpm fixed-group versioning and preserve one version in manifests and public runtime reports.
- Make one manually dispatched workflow produce auditable preflight, staging and finalization outcomes.
- Keep the build read-only and restrict OIDC to approved staging.
- Stage and publish exactly the bytes covered by package and editor checks.
- Make first-release bootstrap and all later OIDC-only releases explicit and recoverable.

**Non-Goals:**

- No change-intent requirement for feature pull requests, automatic version bump during publication, direct npm publication, Marketplace publishing or release from a tag/PR event.
- No new dependency, analyzer behavior change or relaxation of existing installed-product checks.
- No replacement of an approved npm version or immutable GitHub asset. Fixes after approval require another version.

## Decisions

### Require the discovery rename first

Complete `rename-cem-analyzer` before this change. Its revision-specific performance inputs must prove equivalent graph evidence in both comparison directions while retaining rejection of actual third-party dependency changes. Release automation then uses only `packages/cem-analyzer` and `@ts7-lit-analyzer/cem-analyzer`; the rename itself is outside this change's implementation scope.

### Prepare versions in the release pull request

Configure one `versioning.fixed` group containing the three npm packages and `ts7-lit-extension`. Keep one manually curated root changelog. Leave pnpm per-package changelog storage unset. Add `pnpm change check` to Static CI to reject version drift without requiring change-intent files. Check the actual release notes in release preflight only. Ordinary PRs exercise the parser on fixtures and verify runtime reports through package tests.

Use a typed release helper behind a root `release:version` command. For this change it applies `pnpm version -r 1.0.0-alpha.0`, updates the two exported version literals and verifies the complete package set. Later maintainers can pass another explicit semver. `workspace:*` remains unchanged in source; pnpm supplies the concrete internal versions when packing. Remove `private` only from the three npm packages and stage them with `--access public --tag alpha`.

Package, CLI, extension and offline-consumer tests read the expected version from the relevant manifest. This preserves useful assertions at `0.0.0`, the alpha and later versions without editing test expectations each release.

### Keep one curated changelog

Maintain one root `CHANGELOG.md` following Keep a Changelog 2.0.0, with its preamble, `Unreleased`, newest-first linked versions, ISO dates and the six standard change types. Prefix entries with the affected package where useful, but omit mechanical version-only changes. Do not create per-package changelogs.

Contributors may record notable changes in `Unreleased`, while the release pull request curates and moves them into the coordinated version. Do not require a changelog edit on every pull request. Mark incompatible changes with `**Breaking:**`, identify the affected interface and link to substantial migration guidance.

The release helper validates the current version heading, date, substantive content and reference links. GitHub Release notes start from that section and add installation, prerequisites and migration instructions where needed. The root file remains canonical; host-generated text is not independently maintained.

### Treat registry documentation as a release artifact

Add `description`, `homepage`, `repository` and `license` to all three npm manifests. Their README files must work without a repository checkout:

- CLI starts with `pnpm add -D @ts7-lit-analyzer/analyzer-cli@alpha` and `pnpm exec ts7-lit-analyzer`, retaining its current rule, CI and migration guidance while moving repository-specific setup out of the primary path.
- Core keeps a short installed-package analysis example, diagnostics versus issues, overlays, cancellation, disposal and markup indexing. Move specialized API material to `docs/analyzer-core-api.md` and rule-development instructions to the contributor/agent guide, updating every inbound link.
- Discovery gains a standalone README covering installation, `createDiscoverySession`, registry lookup, completeness issues and disposal, with no Lit or VS Code prerequisite.

Use public absolute GitHub links for documentation outside each package. Add documentation checks that inspect packed metadata and README files, reject repository-relative external links and contributor-only sections, and execute the documented quick starts through the existing installed-consumer harness. Keep deeper guidance available without publishing it as the package's landing page.

### One run and one source revision

A repository writer dispatches Release on main without inputs. Check out the event SHA with credentials disabled in every job. Read the alpha version from that revision. Run the full preflight once, retain the exact tested archives and pass the successful job attempt through job outputs. Use native Actions downloads by exact name and run ID. The workflow never accepts a caller-selected historical revision or a candidate from another run.

Ordinary merges can continue. Check ancestry and compare the entire `.github/workflows/` tree against current main before staging and publication. GitHub may deny a release targeting a commit with different workflow files. Pause workflow edits during release. A blocked run can resume once the tree is restored. Never retarget an existing release.

### Two approvals and a persistent reservation

GitHub enforces approval for each protected job. Routine approvals need no comment. Consult the run's review history only to resolve an unknown npm upload. Accept a single `reconcile` comment from an approved release reviewer for the current run and attempt. Require a verified stage ID or explicit confirmation that no upload exists. Keep artifact digest checks independent of reviewer comments.

Use the existing protected `release` environment twice, with a completed draft between approvals. Enforce required reviewers and disabled administrator bypass. The unprivileged preflight receives no npm credential. After approval, staging needs push access to see all drafts and reserve the channel before the first upload. Restrict its GitHub token to repository operations and its bootstrap credential to the upload step. Only staging requests OIDC. These jobs run pinned tools and checked-in scripts without installing project dependencies.

Use workflow concurrency plus an unpublished alpha draft bound to the run, commit and candidate digest. Another run must stop even if the previous run failed. A matching draft permits recovery within the same run. Persist immutable per-package intent and result artifacts separately for 90 days. A failed upload with no definitive receipt requires explicit maintainer reconciliation or an exact live match. Reject remaining npm stages before deleting an abandoned draft. Record live versions and the decision in the release issue. Never reuse a live version.

### Reuse verified artifacts

Keep scripts in `scripts/release/` and tests in `tests/ci/`. Bind preflight evidence to the run, successful attempt, version, SHA and SHA-256 values. A successful stage retains an independent record covering candidate bytes and receipts. Check the draft, its attachments, tag target, registry tarballs and alpha tags against that record before publishing. Retrying failed jobs keeps successful upstream artifacts. Never infer release state from the latest workflow conclusion. Missing evidence blocks publication. If any npm version is live, an abandoned candidate needs a new version.

## Risks / Trade-offs

- A staging job with both draft access and OIDC must run only trusted code. Keep project installation, builds and tests outside it. Use a short-lived stage-only token solely for the first alpha. Revoke it and configure each stage-only Trusted Publisher close to its first use.
- Require npm approval with 2FA between the GitHub approvals. An early final approval fails when a version is missing. Retry failed jobs after correcting the registry state.
- Verify the two environment prompts, cancellation, recovery and immutable publication on GitHub after merge. Keep timing reports out of version control.
