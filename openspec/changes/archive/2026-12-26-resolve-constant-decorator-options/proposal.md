## Why

[Issue #99](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/99) shows that extracting literal Lit property options into a local constant loses the alias and makes nearby typos uncheckable. The same gap removes an inherited completion from a compiled dependency.

## What Changes

- Recognize a proven same-file constant object passed to a verified Lit property decorator in source or supported compiled code. Use the existing option reader and preserve the declaration and option locations.
- Keep ambiguous references, unsafe uses and unresolved writes incomplete. Invalidate affected facts when an edit outside the initializer changes a use. Preserve member types and the effective subclass override order.
- Exercise the issue and the installed reference component through eager and lazy registry queries, strict CLI diagnostics and VS Code completion. Update the comparison with the pinned legacy CLI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` will establish when a referenced decorator argument has the same evidence as an inline object.

## Impact

The Lit strategy in the discovery package owns reference resolution. Existing registry views, binding decisions, CLI output and editor providers consume the resulting facts without API changes. This change excludes application execution, imported configuration, static map expansion and general constant evaluation.
