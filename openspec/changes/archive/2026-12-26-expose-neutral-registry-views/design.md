# Design

## Context

The public core surface already separates a registry session from a view over a discovery result. The view and neutral helpers have no Lit dependency. Core also keeps a documentation join and an index for finding conflicted registrations and records from one file. Existing eager and lazy tests exercise the snapshot handle store independently of the view.

## Goals / Non-Goals

Provide one implementation at the discovery root and preserve core imports, observable results and update costs. Leave project creation, lazy coordination, overlay updates, documentation policy and assignment checks in their current owners. This change does not add a persistence format, define a new indexing service or change generic substitution or mixin recovery.

## Decisions

1. Place the view and record queries in discovery's registry directory. Export exactly the existing public neutral names and types through both package roots. Resolve them through supported exports. Keep the module independent of framework strategies, mutable registration storage and core.
2. Snapshot the view's read-only list membership and scalar metadata. Adopt the original `ProjectIdentity` and component records by reference without freezing caller-owned objects. The editor uses object identity to check project ownership across refreshes. A view cannot register or resolve handles. Its lifetime does not prolong a checker lease.
3. Keep reusable positions private in discovery. Give embedded core a successor operation and an opaque layout identity for its file and conflict cache. The identity exposes no position maps. Reuse positions only after comparing the complete ordered key set and project. Preserve lookup work accounting. A retained view never reads the latest session.
4. Preserve registration order, alternate names, ambiguity evidence and the existing coverage distinctions. Keep the interpretation of conflicts for Lit bindings and the join of current component evidence with provisional documentation in core.
5. Exercise the installed contract on both sides of a dependency rebuild. Include concrete generic inheritance, a mapped field from the base, documented event and slot, and a distinct unaffected record. Extend existing same-type tests. Dispose the session with a view still held and verify that no reference resolves through the closed session.
6. Exercise a separate conflict fixture through both packed roots with a shared discovery installation. Supply two ordered declarations with a competing primary tag, an alternate and a non-global registration with an issue. Assert first-match behavior, iteration, declaration IDs, scopes, provenance and record identities. Confirm that core withholds contested binding targets. No runtime identity guarantee spans independently installed package copies.

## Risks / Trade-offs

- A re-export can look compatible in the workspace but fail in an installation. Check production resolution and compile a consumer of both declaration surfaces. Exercise discovery with core physically absent first.
- A layout keyed only by tag names misses file moves and scope changes. Test invalidation and identity reuse, including counters.
- An older view can retain an opaque reference without granting access to the original checker. Check correct and wrong kinds with unretained snapshots and both lookup orders.

## Migration Plan

Publish the additive discovery surface together with the compatible core exports. Document how standalone callers obtain a view and refresh it. The integration can be reverted as a unit without rewriting stored data.
