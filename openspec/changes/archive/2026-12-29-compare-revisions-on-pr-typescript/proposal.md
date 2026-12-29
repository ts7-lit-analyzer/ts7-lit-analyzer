# Proposal

## Why

[PR #97](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/pull/97) updates TypeScript for [#93](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/93). All six benchmark groups stop before measuring because the declared compiler versions differ. The checks in [#46](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46) need a paired source comparison on one SDK.

## What Changes

- Allow both revisions to use the verified head SDK when only the direct TypeScript pins and matching native distributions differ.
- Require the same package owners, native platforms and remaining product and build inputs. Keep the existing strict checks for installed packages, equal SDK versions and unsupported differences.
- Report the declared pins, effective SDK and scope of the comparison.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `package-testing` — define the narrow shared SDK case for isolated product builds.
- `performance-review` — identify the shared SDK in machine-readable and rendered evidence.

## Impact

Changes affect paired benchmark preparation, tests, reporting and documentation. No production dependencies, workflow permissions, measurements or verdict thresholds change.
