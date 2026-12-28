## Decisions

Keep the existing approvals. Staging uses `alpha` and maintainer 2FA. Only after verifying all live archives, the draft and the Git tag target can the protected finalizer run `npm dist-tag add`. Use the npm CLI shipped with Node 26.15.0 (npm 11.21.3) for [OIDC support](https://docs.npmjs.com/trusted-publishers/#managing-dist-tags-with-trusted-publishing). Both protected jobs share one publisher identity, so its tag permission applies to both. Keep draft preparation and preflight without OIDC.

## Release assets

Keep `candidate.json` in the independent `approved-<run>.<attempt>` Actions artifact for 90 days. The draft and finalizer use its digest to check the approved record and verify both public attachments. Removing the duplicate release attachment keeps staging receipts out of the release and leaves earlier immutable releases unchanged.

## Recovery

npm updates one package at a time. Use package metadata to verify the approved archives. Check each dedicated dist-tag endpoint before promotion, skip completed writes and confirm both tags before publishing the draft. Never roll back or overwrite a newer or non-alpha default. Keep the existing channel lock, avoid concurrent manual edits and resume failed jobs with the same evidence. Replaying a published release cannot move tags. Mark each attempted update as unconfirmed until a registry read verifies both tags. On failure retain the last observations for diagnosis. Retries always read npm again.

## Editor checks

Use Vitest retry on native scenarios only. The existing driver owns an isolated profile per attempt. Keep the single attempt for packaging and cross-host checks.
