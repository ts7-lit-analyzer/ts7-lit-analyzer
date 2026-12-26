# Proposal

## Why

[Issue #112](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/112) shows that the editor can describe attributes which built-in diagnostics reject. A second recognition list gates the shared HTML data delivered in #129.

## What Changes

- Recognize applicable built-in names from the shared vocabulary with the receiver's namespace and tag.
- Separate attribute case folding, reflected property spellings and conversion. Retain proven supplemental platform names when generated data is incomplete.
- Compare diagnostic, coverage and editor results with a typo and a wrong receiver as controls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-binding-rules` requires consistent scoped recognition for native HTML attributes across analysis and editor queries.

## Impact

The implementation belongs to core target resolution and HTML evidence. Existing component and session metadata, SVG rules, CLI selection, editor scheduling and the separate data-attribute policy in #108 retain their current owners.
