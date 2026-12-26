## Why

[#10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) includes automatic closing of tags. Classic [ts-lit-plugin](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/ts-lit-plugin/src/ts-lit-plugin/ts-lit-plugin.ts#L103-L108) answered a TypeScript JSX closing request for HTML templates. Native Preview provides a response middleware API. The installed SDK and extension advertise auto-insert, and real editing must confirm its behavior.

## What Changes

- Recognize a safe static opening tag in a verified Lit template and return its closing text and exact insertion point. Prefer the actual spelling of an unmatched owner when completing an empty closing name after `</`.
- Use the existing Native Preview auto-insert path for `>` and the editor's completion feature for an explicit close. Retain the native result for JSX and respect the user's settings.
- Verify editing, cancellation, settings and installation in a real host. Document differences from legacy and conditions where no tag is inserted.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` defines safe closing text and name completion for an explicit close.
- `vscode-lit-analysis` defines the current editor request, response and insertion contract.

## Impact

Affects the shared markup query, the VS Code package, tests and user guidance. No change to rule decisions, project ownership, TypeScript or JSX parsing, editor settings defaults, version requirements or CLI behavior. The [compatibility audit](../2026-12-26-retire-legacy-rule-aliases/audit.md) remains applicable.
