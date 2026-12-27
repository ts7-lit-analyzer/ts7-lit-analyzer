# Design

## Context

The 634-line parity guide already contains the required rule and feature matrices, historical comparisons and current limitations. It also mixes research narration with adoption guidance. Some references have moved: editor #10 is closed, registration auto-import is now #82 for beta, declaration-output recovery is #77, and discovery is being renamed separately. Accepted `parity-reporting` requirements still demand traceable evidence, explicit gaps, release assessment and reversible adoption.

## Goals / Non-Goals

**Goals:**

- Make the primary document useful to someone deciding whether and how to adopt TS7.
- Preserve every required matrix row and evidence link while correcting current names and statuses.
- Explain significant intentional differences through consistent examples and actions rather than historical narrative.
- Verify current claims without making optional legacy suites part of ordinary checks.

**Non-Goals:**

- No runtime behavior changes, archive rewrites, new full-parity claim or concealment of an implementation discrepancy through documentation.
- No mandatory historical fixture installation, large new research project or duplication of the full API guide.

## Decisions

### Audit before restructuring

Build a checklist of every rule row, feature row, intentional difference, limitation and roadmap reference. Map each to an accepted requirement, current fixture, follow-up issue or explicit evidence absence. Mark its status as verified, scoped, deferred or missing. Update stale package names after `rename-cem-analyzer` lands and use current issue references such as #82 and #77.

If audit and implementation disagree, record the discrepancy for separate tracking. Do not change an accepted requirement or write around a suspected bug merely to make the guide coherent.

### Lead with user outcomes

Organize the main document into a short adoption summary, intentional differences, migration implications, current limits and evidence appendices. Remove first-person experiment narration from the primary path and keep plain English with concrete consequences. Preserve the complete rule and feature matrices and historical reproduction sections as linked reference material rather than deleting their coverage.

Use consistent difference sections for high-impact topics:

1. Example input.
2. Legacy and TS7 behavior.
3. Semantic reason.
4. Practical consequence.
5. Recommended action.
6. One- or two-sentence TL;DR with a regression link.

Apply this form to nullable mixed attributes, Boolean target classification, generic registration, property write checking, missing imports, SVG, directives, declaration-backed dependencies and editor operations where it improves understanding. Keep shorter matrix entries for cases that need no extended explanation.

### Keep evidence current and proportionate

Validate documented examples with existing current fixtures and focused checks where necessary. Check all documentation links and commands, but keep optional historical comparisons manual. Distinguish source-level evidence from installed CLI and real editor evidence and do not convert a scoped example into a general support claim.

Update direct README and guide links to the new structure. Preserve archived research and the historical baseline as supporting evidence for reviewers rather than required reading for users.

## Risks / Trade-offs

- **Restructuring could lose required evidence** → Reconcile the final document against the full audit checklist and every existing `parity-reporting` requirement before validation.
- **Simplification could overstate support** → Keep scoped limitations beside claims and preserve explicit deferred and missing statuses.
- **Repeated TL;DR sections could become noisy** → Use them only for significant differences and leave straightforward cases in compact tables.

## Migration Plan

1. Complete `rename-cem-analyzer` so current package names are stable.
2. Audit and restructure `docs/parity.md`, updating related guide links and current issue references.
3. Run current examples, documentation link checks, formatting and strict OpenSpec validation; run historical comparisons only when needed to verify a specific legacy claim.
4. Review the guide with a reader unfamiliar with the implementation, then sync and archive after any remaining discrepancies receive separate tracking.
