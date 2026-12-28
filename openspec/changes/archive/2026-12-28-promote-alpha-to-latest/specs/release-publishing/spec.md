## MODIFIED Requirements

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

## ADDED Requirements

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
