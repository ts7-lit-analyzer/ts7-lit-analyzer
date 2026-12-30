# Design

## Context

A cold CLI selection validates each requested file before the first scope is collected. Project membership currently enumerates source metadata for every candidate on every request. Discovery can also rebuild a synthetic program between dependency levels. The public single-file control cannot isolate these effects.

## Goals / Non-Goals

Identify the costs separately and remove repeated work without changing what is checked. Keep the existing project and diagnostic contracts, the optional legacy installation and the revision comparison policy. The investigation does not change editor startup or the CLI output format.

## Decisions

1. Generate a disposable package from the existing large project and reference dependencies. Keep all roots and package bytes fixed. A consumer reaches the dashboard, all other consumers and the shared declaration-backed component through explicit imports. Include a valid attribute requiring the installed metadata and an unselected invalid template. Select a sorted prefix of the consumers and plant known failures at specified positions. Keep the same inputs for ordinary and early termination.
2. Add an explicit-only CLI registry entry following the resident core control. Keep the two investigations independently selectable. Launch uninstrumented processes for timing. Compare output to an independent oracle on every trial. Build the disposable project outside the measured interval. Use separate work and memory processes with the product SDK and existing counters. Observe phase boundaries from a test-only launcher and validate calls, completed work and teardown. Label inclusive times so nested work cannot be summed as exclusive phases.
3. Keep historical measurements out of normal runs and comparisons. Run the optional fixture with its own compiler, matching paths, strict profile and equivalent flag spellings. Check the original file and diagnostic conventions of each command, record both versions and describe the limits of comparing coverage. Keep the original historical experiment intact.
4. Bind the scan promise to the initial program lease. Readers await it independently, retain the per-path check and publish only on the current lease after cancellation checks. Clear rejected scans. A cancellation does not own the shared lifetime. Never let a retired scan affect a different program, including a successor with the same filenames.
5. Collect a baseline before changing runtime code. If evidence confirms repeated intermediate native builds, use exact SDK membership on the current owned program to defer expansion only until a source is missing or final roots are required. Discard that proof on each reload. Preserve canonical names, source eligibility, final ordered program construction, missing-file fallback, dependency edges and snapshot disposal. Do not elide resolution checks or change supplied programs.
6. Validate the smallest and largest selections independently and run the existing graph-size controls. Distinguish the effects of validation, program creation, source transfer and enrichment. Retain optimizations only where repeated measurements and work counts support them. Compare the candidate and the revision before runtime edits with one frozen harness. Check the full and early-stop paths independently and withhold the performance claim on a confirmed small-case regression. Keep an unimported configured registration in a separate TS7 regression so the historical program, which starts from explicit paths, still receives the same reachable inputs.

## Risks / Trade-offs

- One command may check fewer inputs. Assert sorted file and failure counts, exact positions and early stopping independently, and spell out any difference in historical coverage.
- Measurement hooks can distort startup or become stale. Keep them out of timed trials, verify boundary counts and reject incomplete observations.
- Path identity alone is insufficient. Verify exact program membership and individual source eligibility, and let uncertain inputs follow the ordinary build.
