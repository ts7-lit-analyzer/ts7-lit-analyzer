# Proposal

## Why

[Issue #46](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46) requires a repeatable distribution process for the first alpha. The repository can build and test its packages, but all versions are still `0.0.0`, the npm packages are private, and no workflow can verify a release candidate, stage npm packages or publish the tested VSIX.

## What Changes

- Require the separate `rename-cem-analyzer` change to land first so discovery is already `@ts7-lit-analyzer/cem-analyzer` and performance comparisons support both revision-specific package paths before release automation begins.
- Put discovery, core, CLI and the VS Code extension into one pnpm `versioning.fixed` group. Prepare `1.0.0-alpha.0` in a reviewed release commit and keep subsequent version changes in release pull requests rather than changing source during publication.
- Keep the exported discovery and core version constants, CLI `--version`, extension API and package manifests synchronized. Update package tests to assert the manifest-selected version instead of requiring `0.0.0`.
- Dispatch one release on `main` with no manual version, SHA or run identifiers. Use the checked-in version and dispatch SHA throughout. Require GitHub approval before staging and again after npm approval, before publishing the GitHub prerelease. Allow ordinary merges and block changes under `.github/workflows/` during release.
- Keep one root `CHANGELOG.md` in Keep a Changelog 2.0.0 format. Curate notable changes in release pull requests, use linked versions and the six standard change types, and derive GitHub Release notes from the version section with installation, prerequisites and migration guidance. Do not maintain per-package changelogs.
- Run the complete functional and current performance preflight once per candidate in the first job. Build the three npm tarballs and the VSIX, verify their versions and SHA-256 digests, install exactly the three npm archives in a clean consumer while preserving the four-package local packaging test, exercise the exact VSIX separately in the real editor, and retain the candidate for staging to reuse without rebuilding.
- Publish only `@ts7-lit-analyzer/cem-analyzer`, `@ts7-lit-analyzer/analyzer-core` and `@ts7-lit-analyzer/analyzer-cli` to npm under the `alpha` dist-tag. Keep the workspace root and VS Code extension out of npm and Marketplace publication out of scope.
- Make each npm package usable from its registry page. Add package metadata, start with registry installation, provide concise verified quick starts and working external links, create the missing discovery README, and move deep API and contributor material out of the published core README.
- Stage the exact tested tarballs for maintainer review and 2FA approval. Record every upload attempt and stage ID independently, require manual reconciliation for unknown registry outcomes, and allow only one active candidate per prerelease channel. Support the first release with a protected stage-only credential, then use per-package OIDC Trusted Publishing restricted to staging. Never enable direct token publication in the release workflow.
- Reserve the channel with a draft before uploading to npm, then attach the exact tested VSIX, checksums, prerequisites and installation guidance. Keep expected hashes in an independent approved-staging record, validate every draft attachment against it, download and hash all published npm tarballs, and finalize only after all bytes match. Then make the release and its tag immutable.
- Document preflight, rejection, partial approval, same-version retry, first-release credential removal and subsequent OIDC-only releases. Do not rebuild or replace an artifact under a version that has already been published.

## Capabilities

### New Capabilities

- `release-publishing`: Defines synchronized workspace versions, reviewed release candidates, staged npm publication, safe retries and immutable GitHub Releases with artifact identity.

### Modified Capabilities

- `package-testing`: Package version assertions SHALL follow the synchronized manifests instead of requiring `0.0.0`, while preserving the existing public API, CLI, installed consumer and VSIX contracts.

## Impact

The change touches pnpm workspace configuration, package manifests and version constants, package and offline consumer tests, GitHub Actions and contributor/release documentation. It adds release-specific helpers and tests without adding dependencies or changing analyzer diagnostics. Publication affects npm and GitHub Releases only after an explicit manual staging run and maintainer approval.
