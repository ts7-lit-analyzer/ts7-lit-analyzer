# Design

## Context

The comparison uses the product code at `41f9dbb` and the saved-input controls through `94a1d29`. The latter include verified manifest states and an inventory of 23 original rules plus the generic registration rule. The optional CLI fixture uses its own pinned TypeScript. The desktop suite also has checks for providers, installed assets and current project ownership.

## Goals / Non-Goals

- Give users an adoption and rollback path and give reviewers a way to reproduce the evidence behind each decision.
- Keep the historical CLI, legacy extension, Native Preview alone and current products distinct. A language service returning a suggestion cannot prove a list was visible.
- Keep product semantics, test expectations and performance thresholds unchanged. Exclude implementation of registration imports and changes to project reference resolution. Publish nothing.

## Decisions

1. Keep the existing matrix as the entry point. Link its feature rows to concrete examples and tests, and link to a concise release guide for installation, compatibility, remaining risks and reversal. Cross-reference the existing CLI and extension guides. Describe both the type of evidence and its limits.
2. Replay the shared rule examples using the pinned legacy CLI and the built CLI on identical files. Use the same profile under each tool's own configuration key. Select three files, then include the registration as a fourth control. Keep the configured roots separate from each compiler's program and the report selection. Compare each site using the original spelling, semantic target and coordinate convention. Keep raw differences in level, range and message visible. Use the old analyzer's own output to attribute historical rule IDs. Keep this study optional and self-contained.
3. Test the rollback guide on a disposable application. Preserve the prior build, original package manager files, project settings and editor profile. Two different local builds can both report version 0.0.0. Record physical or content identity and a behavioral control. Distinguish testing separate installed profiles from replacing a running extension in place.
4. The repository records conditions and reproduction steps. The local review bundle holds raw measurements, the scoped visual observation, verified artifact identities and comparisons. Record both SHAs and any graph or expected-output adjustments, check the results independently and apply the existing noise policy to signed deltas. Distinguish shared memory and transport counters from project-local work. Keep evidence for failed attempts and unresolved cases separate from passing controls.
5. The regular editor consumer workload uses 1 and 4 files. For the 1, 5 and 20 file matrix, use the same additional local driver against `e0e8dcde846058f26678311430bf77a237760728` and `41f9dbbeed0bf22344670c57e7a44385433360e2` with equivalent verified dependency resolutions. The original pilot aligned the dependency manifests. The full comparison uses the verified transfer of the pinned runtime dependency and each endpoint's unmodified manifest. Preserve its source, identity, raw pairs and setup in the review bundle. Compare the three project layouts separately, validate the visible results and collect instrumented work in separate profiles. Treat missing or invalid observations as failed verification.

## Risks / Trade-offs

- A synthetic inventory is deliberately dense. Avoid estimating prevalence or treating every policy diagnostic as a runtime failure.
- Use explicit outcomes for the built reference example, the missing declaration follow-up and the unimplemented import action. Passing other scenarios cannot cancel those gaps.
- A maintainer still needs to review the paired evidence and dependencies. A release recommendation can be on hold even when the assessment itself is complete.
