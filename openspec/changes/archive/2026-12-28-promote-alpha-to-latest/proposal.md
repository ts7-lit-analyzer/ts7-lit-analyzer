## Why

After the first staged release, unqualified npm installs selected the staging placeholder until a maintainer moved `latest` manually. Each new alpha would otherwise leave those installs behind.

## What Changes

- Promote the verified alpha to `latest` during protected finalization for all three packages.
- Give the Trusted Publisher permission to manage tags while keeping direct publication disabled.
- Keep the staging record in Actions and attach only the VSIX and checksums to the GitHub release.
- Retry failed native editor E2E scenarios twice in CI.

## Capabilities

### Modified Capabilities

- `release-publishing` covers OIDC permissions, verification, promotion and recovery.
- `package-testing` covers retries in fresh editor processes.

## Impact

[Issue #46](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46) covers the release workflow and CI tests. Prepare the synchronized 1.0.0-alpha.1 release. No analyzer behavior changes.
