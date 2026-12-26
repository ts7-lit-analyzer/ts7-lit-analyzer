## Why

[Issue #10](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10) calls for a public replacement for the legacy HTML reference iterator. Today a client needs to enumerate names and issue separate point queries, possibly across different registry generations. The pre-implementation compatibility audit for #10 identified the need for serializable file results with current source and target ranges.

## What Changes

- Add an asynchronous `indexFile` operation to the core template session and export its result types from the package root. Return static markup references from one verified file view, in original source order.
- Use the existing markup definition policy for tags and binding names. Keep the distinction between property, attribute, toggle and event references. Preserve namespace and additional targets.
- Document migration from the classic `indexFile(SourceFile)` iterator, supported evidence and limits. Verify the public declarations and runtime in an installed consumer.
- Leave registration indexing, new discovery strategies, workspace rename, code actions, source map navigation and other editor operations outside this change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` gains a file reference query sharing the existing target resolution and snapshot checks.
- `package-testing` covers the installed index consumer and the documented migration.

## Impact

The core template session, package root, shared markup definition code, tests, package guide and parity report change. There is no new runtime dependency, checker, CLI flag or VS Code provider. Callers constructing a structural test double of the full template session will need the new operation.
