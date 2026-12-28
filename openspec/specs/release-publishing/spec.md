# release-publishing Specification

## Purpose

Provides reviewed, reproducible publication of synchronized analyzer packages and the VS Code extension while preserving artifact identity, explicit maintainer approval and safe recovery from partial release outcomes.

## Requirements

### Requirement: Discovery rename prerequisite

The separate `rename-cem-analyzer` change SHALL land before release automation. It SHALL leave discovery at `packages/cem-analyzer` and `@ts7-lit-analyzer/cem-analyzer` and prove bidirectional performance comparisons across both package paths without weakening dependency-change rejection.

#### Scenario: Start release automation after the rename

- **WHEN** the release candidate is prepared
- **THEN** discovery resolves under its new name and the prerequisite has verified old-to-new and new-to-old comparisons with equivalent graph evidence

### Requirement: Synchronized release versions

Discovery, core, CLI and the VS Code extension SHALL use one fixed version in a release commit. The npm release set SHALL contain only discovery, core and CLI. Public version exports, CLI `--version`, the extension API, manifests and the `v<version>` tag SHALL agree.

#### Scenario: Prepare the first alpha

- **WHEN** a maintainer prepares the `1.0.0-alpha.0` release pull request
- **THEN** all four package manifests and public version reports use `1.0.0-alpha.0`, the three npm packages are publishable, and the workspace root and extension are excluded from npm

#### Scenario: Reject version drift

- **WHEN** any manifest, exported constant, CLI response, extension report, requested version or prospective tag disagrees
- **THEN** validation fails before staging or release publication

#### Scenario: Validate a normal pull request

- **WHEN** a full pull request check runs
- **THEN** pnpm checks the fixed group and package tests exercise the public version reports without requiring a curated release section until release preflight

### Requirement: Curated changelog and release notes

A single root `CHANGELOG.md` SHALL follow Keep a Changelog 2.0.0 and record notable changes for each coordinated release. GitHub Release notes SHALL be drawn from its version section and MAY add installation, prerequisites and migration guidance. Per-package changelogs SHALL NOT be required.

#### Scenario: Curate a release

- **WHEN** a maintainer prepares a release pull request
- **THEN** the root file retains an `Unreleased` section and preamble, adds the newest linked version with an ISO date and substantive entries under the six standard change types, and receives human review

#### Scenario: Omit mechanical package changes

- **WHEN** a package has no notable change beyond the synchronized version bump
- **THEN** the changelog contains no package-specific boilerplate for it

#### Scenario: Mark a breaking change

- **WHEN** a release changes a stable interface incompatibly
- **THEN** its entry stays within the applicable change type, starts with `**Breaking:**`, identifies the affected interface and links to substantial migration guidance when needed

#### Scenario: Reject an incomplete release record

- **WHEN** the current version section is missing, empty, dated incorrectly, lacks its version link or contains placeholder content
- **THEN** candidate validation fails before npm staging

### Requirement: Reviewed release candidate

One manual dispatch on `main` SHALL derive the version from the synchronized manifests and use the event SHA for every checkout, npm provenance and the release tag. Only a writer may dispatch. The protected `release` environment SHALL gate staging and final publication separately.

#### Scenario: Verify a candidate

- **WHEN** a writer starts the release without inputs
- **THEN** one read-only preflight builds, packs, runs all functional checks without benchmarking, and retains the candidate without publishing

#### Scenario: Require two approvals

- **WHEN** preflight passes
- **THEN** the first approval permits draft reservation and staging, and only a subsequent approval after draft preparation permits final verification and publication
- **AND** failed validation or missing approval prevents the corresponding privileged operation

#### Scenario: Approve routine jobs without comments

- **WHEN** the reviewer approves staging and later finalization through the protected GitHub environment without entering comments
- **THEN** each job proceeds after its own approval and verifies the expected artifact digests independently

#### Scenario: Merge unrelated changes

- **WHEN** main advances without changing the workflows directory
- **THEN** the release continues from the original commit and archives, including when manifests or release scripts changed on main

#### Scenario: Change workflow files

- **WHEN** the current main tree under `.github/workflows/` differs from the event revision or its history no longer includes that commit
- **THEN** block staging or publication before further writes, preserve live versions and require recovery or explicit cancellation

#### Scenario: Retry a failed job

- **WHEN** a maintainer re-runs failed jobs on the same workflow run
- **THEN** successful prerequisites supply their exact attempt identities and artifacts, and later failures cannot invalidate successful attempts or reopen a published release

### Requirement: Exact tested artifacts

The release SHALL stage the same three npm tarballs validated in a clean consumer and attach the same VSIX exercised in the real installed-extension host. Each artifact SHALL have a recorded SHA-256 digest. Artifact substitution MUST fail verification.

#### Scenario: Preserve package and editor evidence

- **WHEN** candidate packaging completes
- **THEN** the installed CLI resolves its production dependency chain and runs correctly, public library clients work, the exact VSIX passes installed-extension checks, and all versions and digests are retained as evidence

#### Scenario: Separate local and release packaging inputs

- **WHEN** the ordinary offline consumer runs locally or the release candidate is assembled
- **THEN** the local mode checks all four packed packages, while release mode accepts exactly three npm tarballs and validates the VSIX separately

#### Scenario: Validate distribution files

- **WHEN** preflight checks the archives
- **THEN** each npm archive contains only its manifest, README, license, production JavaScript and declarations for the libraries or just the root declaration for the CLI
- **AND** unexpected or missing output, source maps and references to omitted maps in the npm packages or VSIX fail validation
- **AND** local builds retain their debugging maps

#### Scenario: Reuse preflight

- **WHEN** the protected staging job starts
- **THEN** it downloads the successful preflight artifact for this run, verifies the source, attempt, version and digests, and stages without rebuilding

#### Scenario: Keep expected hashes outside the draft

- **WHEN** the approved staging job finishes
- **THEN** an independent record bound to that run and its environment approval retains every expected artifact digest, and finalization validates all draft attachments against it

#### Scenario: Detect changed or unavailable evidence before any version is live

- **WHEN** a tarball or VSIX differs from the tested bytes, the preflight failed, evidence is ambiguous or artifacts are unavailable before any version is live
- **THEN** the workflow rejects the candidate and requires a new preflight instead of silently rebuilding or substituting content

#### Scenario: Lose authoritative evidence after a version becomes live

- **WHEN** the authoritative staging record is missing or corrupted after any npm version becomes live
- **THEN** rebuilding and finalization are prohibited, and the release aborts explicitly while recording live versions and releasing the channel without overwriting them

#### Scenario: Verify published npm bytes

- **WHEN** finalization or staging recovery finds an exact package version already live in npm
- **THEN** it downloads that registry tarball and compares its SHA-256 with the approved candidate, refusing every mismatch even when version and dist-tag agree

### Requirement: Staged npm publication with maintainer approval

CI SHALL upload release tarballs only to npm staging under the selected prerelease dist-tag. A maintainer SHALL approve staged versions with 2FA before they become installable. Subsequent releases SHALL use OIDC Trusted Publishing restricted to staging and dist-tag management; direct publication MUST NOT be enabled.

#### Scenario: Bootstrap the first release

- **WHEN** the three npm packages do not yet exist
- **THEN** a protected stage-only credential can create their staged candidates, approval requires maintainer 2FA, and the workflow never requests direct-publish authorization

#### Scenario: Publish a subsequent release

- **WHEN** per-package Trusted Publishers are configured for the exact repository, release workflow and protected environment
- **THEN** CI stages packages with short-lived OIDC identity and provenance without an npm token, and direct publication remains disabled

#### Scenario: Persist intent before every registry request

- **WHEN** a package transitions from `pending` to `uploading`
- **THEN** that intent is persisted before any registry request, followed by `staged` or `live` only after a corresponding response or registry verification

#### Scenario: Preserve receipt history without overwrite

- **WHEN** a package records `pending`, `uploading`, `staged` or `live`
- **THEN** each state is stored as a separate immutable Actions artifact with overwrite disabled and 90-day retention, so interruption between records leaves the earlier state available

#### Scenario: Recover each staging operation independently

- **WHEN** staging stops after any package upload attempt, response or receipt write
- **THEN** the workflow persists that package's outcome immediately and resumes only operations with a verified pending state and identical bytes

#### Scenario: Reconcile an unknown registry outcome

- **WHEN** a response is lost after an upload attempt, an `uploading` receipt remains unfinished, or registry acceptance cannot be determined
- **THEN** that package is marked `unknown`, no blind retry occurs, and a maintainer reconciles it through an authenticated interactive stage listing or an exact live-tarball comparison before continuation
- **AND** if the version is not live, only a designated reviewer's staging approval comment for the current run and retry attempt can supply the verified stage ID or confirm that the upload is still pending

#### Scenario: Complete credential migration

- **WHEN** the first staged versions are approved
- **THEN** the maintainer revokes the bootstrap credential, disallows tokens and schedules all three Trusted Publishers for activation within their initial validation window

### Requirement: One active candidate per channel

Each prerelease channel SHALL have at most one unfinished candidate. Staging SHALL reject a different candidate while another has staged packages, an unpublished draft or pending finalization. Identical candidate recovery MAY continue.

#### Scenario: Reject a competing release

- **WHEN** a staging job requests `alpha.1` while `alpha.0` remains unfinished
- **THEN** it fails before registry mutation and identifies the active candidate that must be finalized or rejected first

#### Scenario: Serialize workflow execution and completion

- **WHEN** release actions overlap or another candidate starts after a workflow ends
- **THEN** per-channel workflow serialization and persistent draft, staging and finalization checks prevent a competing dist-tag update

### Requirement: Explicit rejection and safe retry

Rejection, failure and partial approval SHALL preserve a recoverable candidate record. A retry SHALL reuse the same version, reviewed SHA and artifact bytes. A version already present in npm MUST NOT receive different content.

#### Scenario: Reject a candidate

- **WHEN** a maintainer rejects the staged packages before any approval
- **THEN** no npm candidate version or GitHub Release goes live, and the documentation identifies how to discard the draft and prepare a new candidate

#### Scenario: Recover from partial approval

- **WHEN** only some dependency-ordered staged versions are approved or finalization fails afterward
- **THEN** the release record identifies completed and remaining work, and a retry verifies existing versions and resumes only the missing operations with identical artifacts

#### Scenario: Recover an interrupted draft upload

- **WHEN** a failed upload leaves an empty `starter` asset under an expected name in the approved unpublished draft
- **THEN** a retry may remove only that placeholder and upload the verified bytes again
- **AND** a completed asset with a mismatched digest blocks publication and is never replaced

### Requirement: Immutable GitHub prerelease

The workflow SHALL prepare a draft prerelease with the tested VSIX, checksums, release notes, prerequisites and installation guidance. The workflow SHALL attach only the tested VSIX and `SHA256SUMS` and retain `candidate.json` in the independent Actions artifact. It SHALL publish the draft only after all corresponding npm versions are available. Published tags and assets SHALL be immutable.

#### Scenario: Finalize a complete release

- **WHEN** every staged npm version is live and the VSIX still matches its tested digest
- **THEN** finalization publishes the draft at the reviewed SHA with the matching `v<version>` tag and all required assets

#### Scenario: Refuse an existing tag on another commit

- **WHEN** the release tag already exists before finalization
- **THEN** its actual commit is resolved and must equal the product SHA, and any mismatch leaves the draft unpublished without using `target_commitish` as evidence

#### Scenario: Withhold an incomplete or substituted release

- **WHEN** any npm version is missing, a published tarball differs, every draft attachment is replaced together, artifact verification fails or release evidence is incomplete
- **THEN** the independent approved-staging record detects the mismatch, the draft remains unpublished and no tag is finalized

#### Scenario: Keep staging evidence in Actions

- **WHEN** a new draft is prepared, retried or finalized
- **THEN** the workflow checks the VSIX and `SHA256SUMS` against the approved Actions record, rejects unexpected attachments and never uploads `candidate.json` to the release

### Requirement: Published package documentation

Each npm package SHALL provide a self-contained registry page with description, repository, license, installation, a verified quick start and working links. Published README content SHALL address package users; deep contributor and agent instructions SHALL live outside it.

#### Scenario: Install the CLI from its registry page

- **WHEN** a user follows the CLI README or the GitHub release installation instructions
- **THEN** both guides show `pnpm add -D @ts7-lit-analyzer/analyzer-cli` without an explicit tag or version so npm's `latest` tag selects the CLI version
- **AND** the user can run `pnpm exec ts7-lit-analyzer` to check a clean Lit project successfully without linking or building the repository

#### Scenario: Use core through the installed package

- **WHEN** a host developer follows the core README
- **THEN** a concise installed-package example covers analysis, diagnostics versus issues, disposal and markup indexing, with deep API and contributor material available through separate guides

#### Scenario: Discover components through the installed package

- **WHEN** a developer follows the discovery README
- **THEN** it demonstrates standalone installation and discovery, registry lookup, completeness issues and disposal without requiring Lit, VS Code or repository fixtures

#### Scenario: Validate published documentation

- **WHEN** release documentation is checked from packed artifacts
- **THEN** every package has the required metadata and README, documented examples execute successfully, external links use public absolute URLs, and contributor-only instructions are absent from the published README

### Requirement: Reproducible release operations

Contributor and maintainer guidance SHALL describe local validation, job order, manual approval, rejection, retries, credential migration and checks that remain local. Evidence SHALL identify the source SHA, version, run attempt, artifacts and external outcomes without exposing credentials.

#### Scenario: Replay a release operation

- **WHEN** a maintainer inspects a preflight, staging or finalization result
- **THEN** the summary and retained evidence provide the exact inputs, digests, stage or release outcome and the command or UI action needed to reproduce or safely continue it

### Requirement: Promote the verified alpha to latest

The protected finalizer SHALL promote all three packages to `latest` in dependency order after verifying every approved npm tarball, `alpha` tag, draft attachment and Git tag target. It SHALL verify both npm tags before publishing the immutable GitHub prerelease.

#### Scenario: Promote the release

- **WHEN** the approved draft and all three published packages match the evidence
- **THEN** unqualified installs and explicit `alpha` installs resolve to the approved version and the release outcome records both tags

#### Scenario: Reject conflicting tags

- **WHEN** any `alpha` differs or a default points to a newer alpha or another channel
- **THEN** the finalizer refuses promotion before the first write and leaves the draft unpublished

#### Scenario: Retry a partial promotion

- **WHEN** a tag update fails or both tags cannot be confirmed
- **THEN** the draft remains unpublished and retrying the original job verifies the candidate again and skips already promoted packages
- **AND** a retry after publication never writes tags

#### Scenario: Detect changes during promotion

- **WHEN** the workflow or a pending package's tags change during promotion
- **THEN** the finalizer rechecks the source and Git tag target before each write and skips an already completed update or stops on conflict
- **AND** the finalizer checks the mutable draft and all approved asset digests again after promotion before making the prerelease immutable

#### Scenario: Check the registry before any tag write

- **WHEN** package metadata is stale or a package appears to be already promoted
- **THEN** the finalizer reads the dedicated dist-tag endpoint for every package before the first write and bases the update plan on those replies
- **AND** an unavailable endpoint or conflicting tag blocks every write

#### Scenario: Report an interrupted promotion

- **WHEN** a tag update loses its response or finalization stops after partial promotion
- **THEN** the failed job reports the last confirmed, unconfirmed and unattempted operations per package in the job summary and retains a failure outcome with instructions to retry the same run
- **AND** the report excludes credentials and raw error responses, and a failed promotion prevents GitHub publication
