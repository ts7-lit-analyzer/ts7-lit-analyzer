## Why

[#10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) asks for code actions at Lit diagnostics. Today the user must find the intended name or binding syntax, make the change and sometimes fix the other end of the element manually. The [compatibility audit](../2026-12-26-retire-legacy-rule-aliases/audit.md) preserves shared rule decisions and the editor's existing publication and trigger policy.

## What Changes

- Expose an on-demand core query for a verified correction of a supported name, modifier or directive placement. Reuse the accepted diagnostic, markup, targets, directive provenance and exact edit projection.
- Offer individual quick fixes for those diagnostics in VS Code. Only apply the edits to the same current source and project. A stale action or a cancelled request must make no changes.
- Verify both package entry points and actual editor application. Document the supported cases and omissions. Module import actions require separate proof of public paths in a subsequent part of #10.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` defines projected corrections for current markup diagnostics.
- `vscode-lit-analysis` covers presentation, selection and guarded application of Lit quick fixes.

## Impact

Changes analyzer-core, the extension and their tests and documentation. Diagnostics, rule defaults, suppression, metadata precedence, configuration, CLI behavior and existing public contracts remain compatible. No new resolver, workspace rewrite, general rename, automatic save-time fix or external service is introduced.
