# Design

## Context

See [proposal](proposal.md) and [audit](../../../../docs/research/2026-12-31-invalidation-audit.md). On the observed path, a failed package comparison can replace recovery before the normal contribution patch. The replacement currently triggers a new registration index and registry. Losing full fragments also makes the next enrichment expensive. On other paths an index hit can mask verification across the entire program.

## Goals / Non-Goals

**Goals**

- Preserve independently verified evidence across a live successor, even when other evidence needs broad semantic validation.
- Detect excess work before release, including work delayed until a consumer asks for a member.
- Keep a single authoritative project, program and checker per snapshot.

**Non-Goals**

Cross-project caches, new worker infrastructure, changed package traversal budgets, new diagnostics, import semantics and public API changes are outside this change. A separate cold project has no eligible predecessor.

## Decisions

### 1. Measure inputs at the point of work

Use existing discovery work counters and test-only attribution by operation, package and phase. Registration refresh and patching converge at the index read. Count there once per pass. Track source and metadata queries separately from transfers, and distinguish catalog validation, implementation parsing, framework collection, provenance, documentation misses and checker calls. Keep exact paths out of reports.

The small fixture fixes the affected set. Use identical deterministic limits at larger sizes, with zero work on unrelated inputs for the operations specified in the delta. Record membership lists, map copies and native work separately. A total time threshold could miss an unnecessary scan on a fast machine. Candidate assertions run separately from comparable base measurements.

### 2. Derive a successor from verified contributions

Start with an observed pure addition. Compare ordered entry routes and the affected closure of the previous and current graphs. A previously visited installation remains eligible only under the same physical identity, permissions, effective resolution conditions, overlay revisions, manifest and declaration evidence. Include failed and denied lookups. A previously missing file may introduce a competitor. Use continuous observation for unchanged inputs and revalidate uncertain revisions. A package name or a new recovery object's identity cannot establish the affected set.

Keep reusable evidence in the owning session. Carry detached facts and their dependencies into the candidate and collect new or invalidated contributions under the same budgets and traversal order. Never retain leased syntax nodes from ModuleSyntax or checker objects. Avoid a second global cache and avoid mutating the predecessor. If evidence cannot be separated safely, record the reason and reconcile the uncertain scope.

#### First implementation boundary

Start with one new independent installed entry. Preserve the relative order and effective resolution of all previous entries, including when the editor inserts the new import first. Reject the narrow path for a repaired lookup, competing route, changed installation, uncertain cross-package writer or lineage, or an affected checker dependency. Check the predecessor's dependencies before consulting an empty candidate.

Keep one recovery owner per published snapshot. A candidate can import verified detached contributions with their owner IDs, configuration origins and associated observations. A completed scan promise belongs to its original graph. Released artifact text cannot supply a new scan. Copying declaration stamps alone would lose implementation and manifest watches. Include negative observations in validation and publish the combined watch set only after successful validation. Change an original input after publication and compare with a fresh session to detect lost observations.

Account for retained visits and newly reached files under the original traversal limits. If ordering, truncation or exhaustion makes the combined outcome uncertain, reconcile the relevant scope using the original traversal. Giving each entry an independent budget could turn an incomplete result into a complete one. Do not retain a chain of predecessor sessions.

### 3. Patch registration and enrichment together

Use existing source effects, reference inputs, contribution and alias patching. Include writers targeting a class defined elsewhere, affected mapped-type readers, ordering changes and both old and new consumers. The positive fixture has two disjoint global tag maps. A blanket fallback on any global declaration would fail it. A reference directive, general augmentation or checker dependency can require broader semantic work.

Carry eligible full fragments forward alongside the registration index. Preserve a public record only when registration, declaration, visibility, ranges, alias and provenance still agree. Retain detached own-documentation fragments and base links only when their dependencies remain verified. Invalidate affected keys and protect against stale in-flight resolutions. Resolve eligible member references lazily with the successor checker. Expression references expire.

Apply removal and redirection using both graphs so the last incoming route can disappear. Validate the candidate and publish its view and observations together. Cancellation releases candidate resources and leaves the old view intact. Directly merging per-package maps would miss cross-package effects.

### 4. Treat disk changes as evidence with a lifetime

The host accumulates changed paths and overlays against the committed predecessor until a synchronized successor covers them. Core passes host-neutral evidence to discovery. Confirm ownership, configuration, continuous watches, canonical membership and the observed texts or revisions. Reconcile all uncertain inputs after gaps or ambiguous aliases. Never assume a watcher notification describes every change. Preserve deferred edits, bounded retries and cancellation.

For owned sessions verify declaration and artifact revisions even for an empty update. Reuse an unchanged index only after proving current inputs. For overlay removal verify the restored source, including disk divergence. Keep eager and lazy outputs equivalent in their common scope. Avoid moving unconditional whole-program comparisons into a successful reuse check.

## Risks / Trade-offs

- **Stale negative evidence** → Exercise competing routes, declaration replacement, links and unresolved imports in both directions against fresh sessions.
- **Unbounded retained state** → Limit retained facts to live owners and existing snapshot retention. Measure peak memory and watcher counts across repeated undo and redo.
- **Hidden broad fallbacks** → Require reason-specific controls and test both successful reuse and intentional rejection. Never count missing evidence as zero.
- **Unknown SDK guarantees** → Require proof from the current program and observations. Keep conservative reconciliation whenever narrower evidence cannot be obtained.

## Migration Plan

Land candidate checks together with the behavior they protect. Start with independent additions, then cover removals and changed entries, watched disk inputs and owned sessions. Each stage keeps the existing reconciliation path available for unsupported transitions. Roll back a faulty optimization by restoring that path for the affected transition and retain the failing regression case for diagnosis. No persisted cache migration is required.
