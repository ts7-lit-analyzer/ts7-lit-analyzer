# Design

## Context

The declaration fixture already produces a Lit base with a typed `variant` field, an inherited `x-direct` registration and an optional JavaScript implementation where `appearance` has String conversion. The generated declaration carries the union but omits the alias. Discovery can confirm the alias through a matching CEM while leaving conversion unknown. Early CEM hints and committed results have different guarantees.

## Goals / Non-Goals

Verify both products on a fixed input per state. Cover independent authority for names, member types and conversions. Leave early startup, refresh races, installed VSIX checks, project references and runtime behavior to their existing contracts. No test may select an alternate product code path, suppress a real finding or substitute a registry inspection for the editor result.

## Decisions

1. Reuse the root dependency helper and managed desktop lifecycle. Prepare isolated applications with the same consumer, settings and built declarations. Prefer a single multi-root test with independent package instances. Keep input creation and the bounded built CLI invocation outside the Extension Host. The extension's own suites must remain runnable without the CLI.
2. Assert fixture preconditions and protect the saved documents, configuration, package metadata and declaration/runtime/manifest contents and absences across host observations. Distinguish no advertisement, the matching field mapping, a valid partial record with the mapping omitted, a conflicting alias, invalid JSON and a matching manifest with implementation files removed. Keep an unmatched member or alias as a negative control. The last state is manifest-only for the mapping. A compiler declaration remains necessary for a verified field. No claim is made for an untyped package.
3. Use a valid strict shared profile with no private overrides. Keep meaningful positive and negative checks, including a valid literal, an incompatible literal and an invalid property write independently of conversion. Give both products explicit expectations. Normalize the CLI's one-based exclusive ranges to the same UTF-16 locations as Problems. Compare complete multisets and counts including duplicates. Reject execution errors, missing output and unexpected diagnostics.
4. Check CLI coverage details and totals separately. Check accepted editor coverage through the active file command and, where needed, existing test logging for issue details. Do not equate an empty Problems list with complete analysis. Wait for the current document and committed analysis before testing alias and value completion, hover and exact F12 selection. Check the stale and unmatched names after admission. The existing startup tests continue to cover preliminary output.

## Risks / Trade-offs

- Multiple projects use the same tag. Assert the exact source file and the declaring file in the correct package, including the selected member. Compare the editor's saved text to the source used by the CLI.
- A missed watcher can invalidate an in-place mutation experiment. Independent immutable inputs keep this matrix separate from watcher latency and stale-work tests.
- CLI coverage and editor presentation differ. Preserve their documented distinctions and check each observable. Investigate discrepancies at their source before changing any expectation. Record a blocker if satisfying the contract would require a product change.
