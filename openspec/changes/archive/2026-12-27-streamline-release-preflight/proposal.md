# Proposal

## Why

The release job measures a single revision, so its timings cannot establish a regression. The first alpha tarballs also include source maps with embedded sources and private CLI declarations.

## What Changes

- Keep functional and artifact checks in Release. Leave comparisons to the existing performance workflows.
- Restrict npm archives to distribution files and remove references to omitted maps from npm and VSIX outputs.

## Capabilities

### Modified Capabilities

- `release-publishing` defines the preflight checks and allowed candidate contents.

## Impact

This updates the release preflight proposed in [#46](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/46). Versions, public exports, approvals and recovery stay the same.
