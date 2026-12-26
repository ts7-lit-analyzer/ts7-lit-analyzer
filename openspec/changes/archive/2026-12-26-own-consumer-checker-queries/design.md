# Design

## Context

`RegistrySession` forwards three consumer operations to discovery. Lit's binding context already queries native nodes directly. Both packages share the program exposed by a synchronous capture in `ProjectContext.read`. Extraction registers nodes while it walks templates. Lazy sessions may have no scope yet.

## Goals / Non-Goals

Preserve relative paths, deepest-node position semantics, whole-expression ranges and existing eager and lazy API results. Keep extraction and its node index in place until #123. No contextual retyping, display-type reconstruction, new projects or changes to mixin constraints belong here.

## Decisions

1. Capture the active snapshot and its project directory synchronously through an embedded read, independently of registry view publication. Eager initialization commits a program before it publishes a result. A lazy session first needs an active scope. Share the existing lease and retention machinery with view-bound reads and keep their identity checks. Check cancellation before work and after settling. An overtake can finish under that lease. A second capture between operands could silently mix snapshots.
2. Select the expression in core. Use the existing exact-range node index, including its extraction fast path. For a position, walk the containing path in the captured source. Prefer a shared pure traversal primitive over two copies of that algorithm. Apply the same checker error filtering as the binding context.
3. Keep reference interning on the existing snapshot store. The embedded operation must derive its type from a node selected in the captured program. Bind the reference operation to the selected node or verify node ownership against that program before asking its checker. Reuse the registered range evidence when available. Accepting a caller-supplied native type is unsafe because TS7 type IDs are local to the checker. A second handle table in core would also separate expression and member lifetimes. Retain standalone operations on the discovery session.
4. Resolve both operands through the lease with the existing kind and origin checks. Finish native work before releasing the lease. Preserve the member lookup and distinction between read and write access. Compare with the captured checker, never a printed type.

## Risks / Trade-offs

- A fallback file scan can mask a lost registration. Assert the extraction-first path separately from a cold lookup.
- A lazy caller without scope must retain the existing failure. Check relative names in spawned and server-owned contexts.
- Equal primitives can conceal mistaken reference reuse. Exercise a stale expression alongside a retained member, a changed member and a second session.

## Migration Plan

Ship the embedded support and core consumer together. Existing callers need no changes. Reverting the pair restores the former delegation without changing persisted data.
