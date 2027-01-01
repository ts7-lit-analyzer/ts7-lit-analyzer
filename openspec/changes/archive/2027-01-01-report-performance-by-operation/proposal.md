## Why

[Issue #98](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/98) tracks comparisons that hide useful changes behind a single scenario verdict. Short sessions also give unstable tail estimates. Reviewers need operation counts, absolute values and a reason for uncertainty.

## What Changes

- Confirm changes in paired medians independently for each timing operation. Keep p95 and memory evidence separate.
- Present each operation once across compatible series and preserve historical report decisions.
- Verify editor recovery and incremental work on the candidate independently of relative timings.

## Capabilities

### Modified Capabilities

- `package-testing` covers the paired runner and editor controls.
- `performance-review` covers trusted replay, reporting and approval decisions.

## Impact

The comparison tools, editor check and PR comment change. [CI rollout](../../add-ci-checks/tasks.md), hosted calibration and isolated dependency upgrades remain open. Enforcement stays off.
