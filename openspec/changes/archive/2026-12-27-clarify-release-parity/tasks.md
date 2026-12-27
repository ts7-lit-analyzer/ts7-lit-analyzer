# Tasks

## 1. Current-status audit

- [x] 1.1 After `rename-cem-analyzer` lands, inventory all 24 rule rows, feature rows, intentional differences, limitations and roadmap references in `docs/parity.md`. Map each to current accepted requirements, fixtures or follow-up issues and mark verified, scoped, deferred or missing evidence.
- [x] 1.2 Correct stale package names and current references, including #82 for registration auto-import and #77 for declaration-output recovery, without editing historical research. Verify links and flag any implementation discrepancy for separate tracking instead of documenting it away.

## 2. Human-oriented guide

- [x] 2.1 Restructure `docs/parity.md` around adoption outcomes, intentional differences, migration actions and current limits while keeping the full rule and feature matrices and historical reproduction guidance accessible as reference material. Confirm the opening states support and non-full-parity status clearly.
- [x] 2.2 Write consistent difference sections with example inputs, legacy and TS7 behavior, semantic reason, practical consequence, recommended action and TL;DR with regression links. Include nullable mixed attributes using the whole-value and `/accounts/` examples and explain `id ?? ''` versus `nothing`.
- [x] 2.3 Cover other high-impact binding, discovery and editor differences in plain English, including Boolean target classification, generic registration, missing imports and current manual workflows. Update direct README and guide links and check that research detail remains optional reading.

## 3. Validation and review

- [x] 3.1 Validate documented examples through current fixtures or focused checks and verify every external and repository link. Keep optional historical comparisons manual and record any unverified claim as such.
- [ ] 3.2 Run `pnpm format:check` and `pnpm exec openspec validate --all --strict`, reconcile the final document with all existing `parity-reporting` requirements, and review the guide with a reader unfamiliar with implementation details.

## Verification

- Checked all 24 rule IDs and both severity profiles against the rule definitions. The matrix records 18 legacy fixtures, three skipped cases for one Boolean rule, four missing upstream rule fixtures and one TS7-only registration rule. The 25 feature rows distinguish scoped evidence, unresolved cases and pending historical comparisons.
- Checked local links and headings, pinned upstream paths, Lit anchors and issue references. Registration imports remain manual in the alpha (#82). Recovery after losing a referenced declaration remains open (#77).
- With strict null checks, the pinned legacy CLI reported only the whole-value link. The built TS7 CLI also reported the mixed URL. Neither reported the explicit empty string or removal examples. Focused release and integration checks passed.
- A separate reader review remains pending under 3.2.

## Workflow follow-up

- Collect independent reader feedback on the guide during pull request review.
- Use the clarified guide when preparing GitHub Release notes and package README links.
