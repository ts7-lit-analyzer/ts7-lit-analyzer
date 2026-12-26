# Design

## Context

The public project settings entry point supplies the supported IDs. The individual rule fixtures check isolated semantics with eager and lazy discovery. This comparison checks the additional risk of losing or changing those findings in a configured project, CLI rendering or editor publication.

## Goals / Non-Goals

Show every built-in ID at least once on the same saved selection through all three public results. Keep the existing isolated rule suite, historical comparisons, metadata matrix and per-package tests independent. Do not change runtime behavior, level defaults, configuration parsing or the project graph used by any diagnostic comparison to obtain a pass.

## Decisions

1. Use a disposable workspace fixture with the prepared reference Lit dependency. Keep the invalid examples independent, with separate markup templates where precedence or recovery could mask another finding. Include one unselected registration root and a nullable string used in a whole attribute, a mixed text attribute and a fallback. Use strict project settings, explicitly enabling the three rules disabled under strict. Exercise both warnings and errors.
2. Write independent expectations using exact source targets, messages and severities from the rule contracts. Markers in test input or exact ranges in the original UTF-16 text are suitable. Compare the unique expected IDs to the complete public inventory and assert the documented size. Preserve multiplicity and enforce the expected vector for each product. A matching set of IDs alone would miss duplicated and misplaced findings.
3. Drive the built public core in consumer mode on the same tsconfig and apply the same analysis options as the saved valid profile. Execute the built CLI on the selected file set without rule overrides. Assert stdout diagnostics, counts, status and stderr. Account for all output, including any independently expected coverage, with no silent filtering. Normalize only the documented coordinate and presentation differences.
4. Use the root workspace parity suite and managed real desktop fixture. Wait for the accepted current analysis and read actual Lit Problems for the unchanged saved inputs. Confirm the editor's counts and selected file attribution. The test can reuse existing root comparison helpers and editor capabilities. Run the CLI outside the Extension Host. Avoid copied package internals and imports of the optional historical project.

5. The historical workspace previously managed the current core and discovery directories. At `41f9dbb` that made the separate frozen installation depend on every current manifest change. Aligning the missing core importer restored installation, but pnpm then rewrote the two packages' SDK links. Three contextual assignment tests could no longer observe the active TS7 snapshot. A filtered install protects only one invocation. Instead, leave just the historical package in its workspace and point its existing direct local type dependency to the public core package with a relative link. Verify the retained historical resolutions and integrity values, including the 5.2.2 compiler, and keep the existing lockfile policies. No product dependency or public export changes.
6. The baseline at `e0e8dcd` already fails the historical fixture's own typecheck. Its helper declares current diagnostic fields for a legacy result. Use the actual diagnostic type exported by the pinned historical package in the adapter and assertions. Preserve the 27 helper and test files, historical runtime inputs, the unselected core import control and every upstream expectation. Do not copy upstream data into normal tests or cast between incompatible diagnostics.

## Risks / Trade-offs

- Multiple declarations can trigger unrelated missing map or visibility checks. Give control components valid registrations, write explicit expected findings for intentional interactions, and check the whole vector.
- A zero-length or empty response during startup is not evidence. Validate the text, saved state, version and completed analysis before comparison. Fail an unexplained difference rather than modifying the implementation or selecting a different profile.
- These examples verify the TS7 host boundary. The historical tests and upstream gaps retain their own attribution in the published matrix.
