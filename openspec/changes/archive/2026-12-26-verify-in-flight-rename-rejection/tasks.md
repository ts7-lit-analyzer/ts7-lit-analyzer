# Tasks

## 1. Locate the failed assertion

- [x] 1.1 Match the Linux failure to the provider test, the earlier disk mutation and the current rename contract. Record what the log did and did not establish.
  - At `94a1d29`, [Linux job 160813190132](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/actions/runs/52010999853/job/160813190132) reported two files instead of zero at the third `reject()` in `e2e/rename.ts` (new consumer). A delayed notification after restoring `second.ts` could interrupt the map-key claim. The log identified neither the provider nor the participants and did not establish a claim or a completed mutation. A partial edit after a claim would violate the rename contract.
- [x] 1.2 In the extension test only, establish the preconditions for each case with current project ownership, accepted prior disk reconciliation and an exact Lit map-key claim.

## 2. Verify the in-flight failures

- [x] 2.1 Preserve all three command-level zero-edit assertions. Correlate the single actual command with the registered Lit provider, check the order of successful validation, mutation and settlement in both cases outside the intercepted methods, improve failure context and assert all current participants after recovery.
- [x] 2.2 Verify the focused editor behavior in the supported test setup. Include a control that would expose a skipped mutation or a leaked partial answer. Check the original file and native-symbol cases.
  - Five independent macOS hosts passed. Disposable controls failed on a skipped write, a skipped write with an empty answer and a recorded write phase, a partial Lit response and a partial command response. In a separate reproduction using the former test, a notification during preparation led to two map edits without entering Lit's edit callback. The original Linux log did not identify its participants.

## 3. Check integration

- [x] 3.1 Complete independent implementation and package-boundary review, run the focused real-host and relevant static checks, and distinguish the post-push Linux gate in the release evidence.

After publication, record the updated head SHA and the [Linux editor run](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/pull/139/checks) separately from the local results. A failed Linux rerun remains a release blocker.
