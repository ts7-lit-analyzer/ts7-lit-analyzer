# Publish an alpha

Publish three npm packages under `alpha` and `latest` and attach the VSIX to a GitHub prerelease. Marketplace publication is out of scope.

<details>
<summary>Configure GitHub and npm</summary>

- **GitHub.** Enable immutable releases and 90-day artifact retention. Restrict the `release` environment to `main`, configure only individual users as required reviewers and disable admin bypass.
- **First release only.** Set `NPM_TOKEN` in that environment to a short-lived, stage-only token scoped to the three packages. Require [npm approval with 2FA](https://docs.npmjs.com/cli/v11/commands/npm-stage/).
- **After the first release.** Revoke the token, delete the secret and require 2FA with tokens disallowed. Use OIDC only from then on.
- **Subsequent releases.** Configure a Trusted Publisher on each package for `ts7-lit-analyzer/ts7-lit-analyzer`, workflow `release.yml`, environment `release`. Allow staging and [npm dist-tag](https://docs.npmjs.com/trusted-publishers/#managing-dist-tags-with-trusted-publishing). Keep direct `npm publish` disabled. Schedule the first use within [npm’s two-day validation window](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry).

</details>

## Prepare the release PR

1. Run `pnpm release:version 1.0.0-alpha.1` with your target version. Review all four packages together. Keep `workspace:*` so pnpm packs exact versions.
2. Move notable changes from Unreleased into a dated, linked [changelog entry](../CHANGELOG.md). Update the comparison link. Use the **Breaking:** prefix and link migration steps for incompatible changes. Review the [installation notes](release-install.md).
3. Run `pnpm test` and follow the [local verification guide](release-verification.md). Merge into `main`.

<details>
<summary>Reproduce the candidate locally</summary>

Use Node 26 and pnpm 12.14.0 at the repository root. On Linux, run desktop tests under Xvfb.

```sh
pnpm install --frozen-lockfile
pnpm change check
pnpm release:version --check
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm exec openspec validate --all --strict
candidate=$(mktemp -d)
pnpm release:pack "$candidate"
LIT_RELEASE_DIR="$candidate" pnpm test
cat "$candidate/SHA256SUMS"
```

`pnpm build` prepares distribution files. After debugging with F5 or `pnpm build:dev`, run `pnpm build` again before packing. The release script runs `pnpm pack` using each package’s `files` list. Keep the archives, checksums, `hashes.json` and `notes.md` together.

</details>

## Publish from GitHub Actions

Preflight builds once and runs static and functional checks against the release revision. It tests the packed CLI, libraries and installed VSIX. Benchmarks run [separately](performance.md). To rehearse without writing to npm or creating a draft, download the candidate and cancel the run before approving `stage`.

1. **Start once.** With Write access, select **Actions → Release → Run workflow** on `main`. The workflow reads the version from the checked-out commit. Other changes can merge during the release. Hold changes to `.github/workflows/` until publication.
2. **Approve staging.** Review the commit, functional test results and checksums. Approve `stage` in GitHub without a comment. It reserves a GitHub draft and stages the three tested archives. Wait for `draft` to finish.
3. **Approve on npm.** Compare the draft VSIX, `SHA256SUMS` and notes with `candidate.json` in the `approved-<run>.<attempt>` Actions artifact. Actions retains this record for 90 days. Check each stage with `npm stage view <stage-id>` and `npm stage download <stage-id>`. Verify provenance, version and SHA-256. Run `npm stage approve <stage-id>` with 2FA in order — `cem-analyzer`, `analyzer-core`, `analyzer-cli`.
4. **Approve publication.** Once all three versions have the `alpha` tag, approve `finalize` in GitHub without a comment. It verifies registry bytes, draft attachments and the Git tag target, then updates `latest` in dependency order. It confirms both npm tags before publishing the immutable prerelease.

[Smoke-test the VSIX](release-verification.md#smoke-check). Record the run link, decisions, stage IDs, hashes and outcome in the release issue. Keep credentials and one-time codes private.

## Troubleshooting

- **Partial tag update.** The job summary and `outcome-<run>.<attempt>` show each package’s status, including earlier confirmation if a final check failed. A lost response can leave a tag updated but unconfirmed. Check `npm dist-tag ls @ts7-lit-analyzer/<package>` for all three packages. Confirm **Allow npm dist-tag** on each Trusted Publisher. If the connection was created with staging alone, [recreate it](https://docs.npmjs.com/trusted-publishers/#limitations-and-future-improvements) with tag access. Re-run failed jobs in the original run. Finalization skips completed updates and refuses to replace a newer alpha or a different channel. Avoid manual tag changes during finalization.
- **Failed job or early final approval.** Fix the cause and choose **Re-run failed jobs** in the original run. Preserve its artifacts and draft. For an unknown npm upload, [check the registry first](#recover-an-interrupted-npm-upload).
- **Workflow files changed.** Restore the original `.github/workflows/` tree on `main` before retrying or abandon the release. Never move a tag to a different commit.
- **Draft upload interrupted.** Re-run failed jobs. The workflow clears only empty `starter` placeholders in the approved draft and retries missing uploads. A completed file with the wrong hash blocks publication.
- **Abort or missing evidence.** Cancel the run. Reject every unpublished stage with `npm stage reject <stage-id>`, confirm none remain, then delete only the matching unpublished draft. Record live versions and the decision. Start a new run with a new version if any package is live. Never rebuild a live version or replace a mismatched attachment.

### Recover an interrupted npm upload

Only use a comment if `stage` lost the result of an npm upload.

1. As an npm maintainer, run `npm stage list`. Look for the affected package and exact version. If already live, retry without a comment. The workflow verifies the registry bytes.
2. If staged, check `npm stage view <stage-id>` and `npm stage download <stage-id>`. Compare the version, provenance and downloaded tarball's SHA-256 with the original preflight record. Stop if anything differs or the result is uncertain.
3. Choose **Re-run failed jobs** in the original run. When approving `stage`, enter one of the comments below. Replace `123456` with the run ID from the Actions URL, `2` with the **new** attempt number, and `analyzer-core` with the affected package directory.

If the staged archive matches, substitute its actual stage ID to reuse it.

```text
reconcile 123456.2 {"analyzer-core":"<stage-id>"}
```

Only if you confirmed the version is neither staged nor live, allow another upload of the same archive.

```text
reconcile 123456.2 {"analyzer-core":"pending"}
```

Wait for `draft` to finish, then continue with npm approval and `finalize` as usual. Never put tokens or 2FA codes in comments.
