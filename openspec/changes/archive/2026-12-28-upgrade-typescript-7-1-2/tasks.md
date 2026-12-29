# Tasks

## 1. Align SDKs and dependencies

- [x] 1.1 Verify the publication age and integrity of every 7.1.2 distribution. Update workspace and reference pins, check both frozen installs and leave all other dependency protections in place. Check that unrelated packages and 7.1.3 remain covered.
- [x] 1.2 Inspect eager discovery differences, refresh only verified order changes and confirm repeatable output against the ordered baseline.

## 2. Require the stable editor SDK

- [x] 2.1 Update the minimum and guidance. Cover beta, previous patches, prereleases, build metadata, newer versions, malformed versions, rejection before connection, stale pending lookups on downgrade and recovery.
- [x] 2.2 Pin editor tests, performance drivers and VSIX verification to the stable SDK. Update installation and release guidance.

## 3. Verify both products

- [x] 3.1 Run build, type checks, lint, formatting and strict OpenSpec validation.
- [x] 3.2 Run the workspace tests and real editor suites including old SDK rejection, restart, installed VSIX and CLI consistency.
- [x] 3.3 Verify the packed CLI, compare diagnostics on saved projects and measure cold CLI and warm analysis scenarios. Report the SDK mismatch as incompatible with paired comparisons and give no relative speed verdict.
