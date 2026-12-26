## Why

[Issue #10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) calls for folding within Lit markup. Native Preview can fold an enclosing function or template literal without exposing the individual sections and components inside it. A reader should be able to collapse one element while keeping the surrounding structure visible.

## What Changes

- Derive source bounds for folding the contents of verified paired elements in recognized HTML and SVG templates.
- Contribute whole-line ranges in the editor alongside native TypeScript ranges. Use only the current accepted document and refresh ranges as analysis is published or withdrawn.
- Exercise this with the installed extension, including deferred edits, nested templates and native folding. Record the differences from legacy outlining.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — map explicit paired element bodies to exact source bounds without speculative closing tags.
- `vscode-lit-analysis` — offer current multiline markup folds without advancing project work or displacing existing providers.

## Impact

Core owns projection and markup eligibility. The VS Code extension owns the line-based folding API, document lifetime and notifications. No new dependency, configuration, CLI behavior, CSS folding or additional project analysis is needed.
