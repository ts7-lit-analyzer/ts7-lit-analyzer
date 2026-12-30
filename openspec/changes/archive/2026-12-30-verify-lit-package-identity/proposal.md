# Proposal

## Why

[Issue #81](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/81) shows a false placement error on an ordinary string function when a package with a different name occupies the `lit-html` installation directory. The location of its manifest cannot disprove the conflict.

## What Changes

- Check available package identity evidence for the actual declaration in automatic template recognition and directive semantics.
- Keep explicit tag selections, genuine exports, namespace evidence and ordinary checked results for unrelated functions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — offer neutral resolved package identities within an embedded read lease.
- `lit-template-analysis` — reject conflicting owners during automatic language and static tag recognition.
- `lit-binding-rules` — reject built-in directive placement when the resolved declaration belongs to a different package.

## Impact

Shared export recognition in core. Use evidence from the captured project. Reuse the incoming edge index through the embedded snapshot access. Keep the root analyzer and discovery APIs and host contracts unchanged.
