# Proposal

## Why

[Issue #10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) asks for HTML formatting alongside TypeScript in the editor. Native Preview formats the surrounding script but leaves template indentation to the author. A control on the older analyzer changed meaningful text and lost the boundary of a multiline interpolation. A formatting command should preserve both.

## What Changes

- Format the indentation of existing HTML tag lines, attribute continuations and closing delimiters in recognized Lit templates. Honor the requested indentation settings and source selection.
- Combine safe edits with Native Preview's document and range formatting. Keep the existing formatter choice, ordinary script edits and cancellation behavior.
- Document and test the supported layout. Line wrapping, prose reflow, automatic line breaks, formatting inside expressions, CSS and SVG formatting are outside this change. Preserve the current diagnostic and analysis policies.

## Capabilities

### New Capabilities

### Modified Capabilities

- `lit-template-analysis` supplies projected indentation edits for current HTML templates.
- `vscode-lit-analysis` combines eligible HTML and TypeScript formatting in one response.

## Impact

Core uses existing markup, mappings and project evidence. The extension owns the formatter connection and converts ranges and settings. The change touches those packages, their checks, editor guidance and the parity matrix. No CLI, discovery, dependency graph or configuration change is planned.
