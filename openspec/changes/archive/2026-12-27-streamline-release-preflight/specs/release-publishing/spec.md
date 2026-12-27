## MODIFIED Requirements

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
