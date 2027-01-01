# Tasks

- [x] 3.19 Implement the [#98](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/98) median-only policy in the shared classifier, repeat selection, trusted replay, approval checks and local reports. Preserve independent memory decisions, diagnostic p95 support and historical readers. Verify the reader transition with saved reports.
- [x] 3.20 Count operations and separate memory metrics in the comment. Combine compatible series from raw samples for display, prioritize confirmed changes and repeated unresolved slowdowns, and explain uncertainty and tail-only changes without duplicate rows. Update contributor guidance.
- [x] 3.21 Verify that deterministic reuse checks and explicit cold completion, typing during indexing, closing after auto-import and return-to-suggestions controls catch failures independently of timing.
- [x] 3.22 Replay one and two series with sustained and intermittent injected delays, opposite median and p95 directions, high dispersion, insufficient agreement and memory-only repeats. Check that p95 alone never triggers confirmation or changes eligibility. Reject forged evidence and verify old-policy replay.
- [x] 3.23 Test the #98 comment with mixed outcomes, shared operation names across scenarios, pooled values hiding a series deviation, short sessions, zero denominators, missing tails, below-filter increases and truncation. Verify exact totals and links.
- [x] 3.25 Exercise overlapping startup edits, the first completion after returning from an imported definition and candidate-only reuse controls with injected failures.
