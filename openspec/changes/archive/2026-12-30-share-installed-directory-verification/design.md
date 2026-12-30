# Design

## Context

On repeated large-project registration edits the host performs the same number of SDK requests and file transfers. Filesystem instrumentation identifies repeated canonicalization in declaration refresh, publication checks and installed metadata checks. Both validation boundaries remain necessary.

## Goals / Non-Goals

Reduce duplicated synchronous path work. Keep the existing file, byte, identity, observation and traversal limits. Never skip a revision comparison, establish an owner from file statistics or rely on a coarse directory timestamp.

## Decisions

1. Keep path evidence local to each synchronous validation pass. Share only proven directory prefixes on previously trusted, exact canonical disk paths. Establish and close the directory proof separately in each pass, including the package boundary and intervening ancestors. A persistent redirect to the original files must invalidate the provisional result. Continue to verify every leaf independently, including its type, identity and high-resolution revision.
2. Keep the existing inspection for links, access callbacks, inaccessible or uncertain paths and any unsupported path spelling or platform. Use ordinary validation for access callbacks, identity-only observations, negative states, overlays and saved manifest stamps. Preserve overlay precedence and manifest handling. Avoid caching file contents or thenable work.
3. At lazy publication only, check retained metadata and declarations in one synchronous pass when both would otherwise run consecutively. Share evidence only within one retained recovery object. Inspect metadata first under its own access policy and keep separate passes when the retained owner differs. Never carry a proof from snapshot preparation or across a callback, an asynchronous operation, or into result construction. A changed metadata observation still invalidates dependent records. A mismatched declaration or a failed closing check aborts publication. Eager result construction separates the checks and requires independent passes.
4. Test work by counting filesystem operations separately from timing. Confirm behavior against fresh sessions, and compare the affected update workload with both the immediate baseline and the revision preceding declaration refresh.

## Risks / Trade-offs

- Sharing across a host callback or awaiting program construction can miss a redirect. Keep those observations separate and retain deliberate race tests.
- A package manager can replace an ancestor during a synchronous loop. Exercise this with a redirect to the original tree between leaf observations, without a host access callback. A failed closing check must trigger conservative behavior.
- Fast paths can move work to small projects. Check individual packages and multiple siblings, registration edits, empty updates, cold starts and unchanged analysis.
