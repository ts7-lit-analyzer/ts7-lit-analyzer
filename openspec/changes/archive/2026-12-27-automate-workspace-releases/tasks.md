# Tasks

## 1. Synchronized versions

- [x] 1.1 Configure the four-package fixed group and add a typed `release:version` helper that applies an explicit semver, updates both public version constants and rejects an unexpected package set. Cover valid and invalid inputs with `tests/ci/` unit tests and run `pnpm change check`.
- [x] 1.2 Prepare `1.0.0-alpha.0` in all four manifests, remove `private` only from the three npm packages and update package, CLI, extension and offline-consumer assertions to read manifest versions. Verify focused package tests, CLI `--version` and the extension API in the real host.
- [x] 1.3 Document fixed-version release pull requests, `workspace:*` publication and the `release:version` command in `docs/release.md` and contributor guidance. Verify the documented local version check and `pnpm change check`.
- [x] 1.4 Create one root `CHANGELOG.md` using Keep a Changelog 2.0.0 with its preamble, `Unreleased`, linked versions, ISO dates and six change types. Add release validation for the current section, substantive entries, breaking markers and reference links, and derive release notes from that section without creating per-package changelogs.
- [ ] 1.5 Verify that the separate `rename-cem-analyzer` change landed first with bidirectional performance comparisons and equivalent graph evidence. Confirm the release workspace resolves only `packages/cem-analyzer` and `@ts7-lit-analyzer/cem-analyzer` and that actual third-party dependency changes still block comparisons.
- [x] 1.6 Keep fixed-group checks on full PRs, test notes with fixtures, and reserve current changelog validation for release preparation. Leave per-package changelog storage unset.

## 2. Candidate evidence and packaged products

- [x] 2.1 Bind the typed candidate to the dispatch SHA, version, run ID and preflight attempt. Test identity and digest checks.
- [x] 2.2 Add optional prepacked archives to the offline consumer while preserving its default four-package packing and extension checks. Verify that release mode accepts exactly three npm tarballs through the existing clean-install, public API and CLI checks, excludes extension installation and validates the VSIX separately, including rejection of missing, unexpected or modified inputs.
- [x] 2.3 Pass one versioned VSIX and its digest through packaging, staging and finalization inputs. Exercise that exact archive in the installed-extension host and verify mismatched bytes fail before publication.
- [x] 2.4 Document candidate records, artifact digests and the local reproduction commands in `docs/release.md`; verify each command against the implemented helper.

## 3. Registry documentation

- [x] 3.1 Add `description`, `repository` and `license` to the three npm manifests and revise the CLI README to begin with prerelease registry installation and a successful project check. Verify the documented commands and package metadata from the packed CLI.
- [x] 3.2 Replace the core README with a concise installed-package guide for analysis, diagnostics versus issues, overlays, cancellation, disposal and markup indexing. Move deep API and rule-development material into separate guides, update inbound links, and execute the quick start through the installed consumer.
- [x] 3.3 Create the discovery README for `@ts7-lit-analyzer/cem-analyzer` with standalone installation, `createDiscoverySession`, registry lookup, completeness issues and disposal. Execute its example through the renamed installed package without Lit, VS Code, repository fixtures or the former package name.
- [x] 3.4 Add packed-documentation checks for required metadata and README content, public absolute external links and the absence of contributor-only sections. Run the checks against every release tarball and verify the remaining deep-guide links.

## 4. Release workflow

- [x] 4.1 Replace the three dispatches with one input-free main run, pinned checkout, read-only preflight, two protected approvals and same-run artifact downloads.
- [x] 4.2 Validate ancestry and workflow tree stability while allowing ordinary merges. Test both outcomes and failed-job retries.
- [x] 4.3 Reserve the channel before npm staging, retain independent upload receipts and reconcile ambiguous attempts. Test partial staging and competing drafts.
- [x] 4.4 Bind draft and finalization to the successful staging attempt. Verify live bytes, alpha tags, assets, immutable publication and idempotent retries.
- [x] 4.5 Document the approval sequence, branch policy, retry, abort and credential transition.
- [x] 4.6 Use native GitHub approvals without comments. Document and test attempt-specific reconciliation for unknown npm uploads.
- [x] 4.7 Recover empty starter assets in the approved draft after a failed upload. Test retries and preservation of completed assets.

## 5. Integrated verification and rollout

- [x] 5.1 Run `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm exec openspec validate --all --strict`; compare the diff with every affected `release-publishing` and `package-testing` scenario.
- [ ] 5.2 Run the complete functional suite and exact-artifact checks, including the clean installed CLI, public library clients, real Extension Development Host and installed VSIX. Run the current full performance suite and retain its report outside version control for the staging reviewer.
- [ ] 5.3 Exercise dispatch, preflight failure, approval and retry on the merged workflow.
- [ ] 5.4 Verify both protected jobs, npm approvals, registry tags and immutable publication for the first alpha.
- [ ] 5.5 Exercise hosted artifact retrieval, interrupted uploads, cancellation and competing candidates against isolated release targets.
- [ ] 5.6 Revoke the bootstrap credential and verify the next release with all three stage-only Trusted Publishers.

## Local verification

- Simulated routine staging and finalization without reading review history. With a lost npm response, a stale comment left the retry blocked, a verified stage ID skipped the upload and `pending` retried the original archive. Hosted environment approvals remain unverified.
- Simulated a 502 during VSIX upload. The retry recovered the empty starter, preserved completed assets and rejected substituted bytes.

- Both functional queues passed using the new preflight commands with the three packed npm archives and installed VSIX. The runner-only JUnit scenario passed separately with the Actions flag. The hidden editor skipped focus-dependent suggestion acceptance. Performance measurements and hosted release operations remain outstanding.
- The single-run workflow passed local graph, source, permission, retry, receipt and artifact tests. Isolated GitHub and npm simulations used the current packed files and covered a competing draft, interrupted upload, reconciliation, partial publication, a changed workflow tree, wrong tag, substituted attachments and idempotent finalization on a later attempt. No remote release operation ran.
- The prerequisite is committed as `b147d5d`. Functional fixtures cover both graph directions and non-equivalent dependencies. Full paired benchmark runs and the full local performance suite are outside this review. Tasks 1.5 and 5.2 retain their measurement requirements.
- Before the single-run change, both the ordinary four-package suite and the prepacked release suite passed, including the installed desktop host. Local registry and Actions simulations covered the exact upload bytes, lost responses, interrupted receipts, repeated finalization, replaced attachments, a mismatched tag and abort with one or three live versions. No package or release was published.
- The repository environment and a previous Actions artifact digest were checked read-only. Actual release approvals, hosted runs and the bootstrap-to-OIDC transition remain rollout steps.

## Workflow follow-up

- The archived specification records the release contract. Tasks 1.5 and 5.2–5.6 remain open for measurements and hosted validation. Archiving does not establish that a release has run.
- Record the remaining evidence in [#46](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46) before closing the release portion. Keep independent PR checks in `add-ci-checks` visible.
