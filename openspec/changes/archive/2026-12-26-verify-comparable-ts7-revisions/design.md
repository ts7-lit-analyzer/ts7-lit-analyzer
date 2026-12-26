# Design

## Context

The comparison between `e0e8dcd` and `94a1d29` exposed three independent boundaries in the TS7 runner. The lockfile changes only the importer entries for one pinned runtime library. The current CLI reference assertions assume the corrections in #108, #111 and #105. The current declaration-map probe also emits work differences that the initial verifier cannot reconstruct. A separate local experiment with aligned manifests and two sets of exact expectations confirmed all 24 workloads. The original verifier accepted 23 and rejected the additional navigation counter fields.

## Goals / Non-Goals

- Compare the original event revisions with one current driver and one reference input. Support working trees and captured product state where the evidence is available.
- Preserve strict verification of answers and work, explicit failure on unknown data, isolated builds and the existing test-only dependency policy.
- Keep the workflows, trusted base assessment, CI permissions, scheduling, performance thresholds and runtime packages unchanged. Keep the optional historical tool entirely separate.

## Decisions

### Resolve products by owner

Keep the installed-versus-checkout validation exact. Validate each endpoint against the checkout and the two endpoints against each other before running either. Keep the resolution graph, workspace links, optional entries, root and tool roles strict. A single ordinary external runtime dependency can move between two directly connected workspace packages when both sides prove unique ownership and the same exact registry leaf. Require matching pin, full resolution, integrity and locked contents. Exclude peers, transitive edges and aliases on the moved leaf. A test dependency retained under the former owner cannot act as a second source.

Use the endpoint manifest for the product being built. Resolve a moved package from its verified installed runtime owner even if the donor is outside the chosen build. Check the real target, package name and version. Do not search the virtual store by basename. Keep current test tools available to the frozen harness without introducing extra product dependencies. Report any changed ownership separately from the commit descriptors.

### Choose the exact CLI contract before launching a trial

Store a data-only reference contract version in the private root workspace manifest, already part of a captured product. The frozen harness owns the expected outputs and validates the version. Single runs and current end-to-end checks keep the current expectations. In a pair, resolve one contract per endpoint only when the reference scenario is selected. Use one sequence of three saved project runs, one declaration edit and the same three runs again. Keep the expected range, diagnostic, coverage, summary, stderr and status assertions. A failure cannot select a different expectation.

The earlier revisions contain their reviewed expectations inline. For these unversioned inputs only, identify the four reviewed assertion files by the SHA-256 of their exact bytes. They represent the original reference behavior and the successive changes for data presence, conditional children and fresh property literals. Use the original revision's blob or the recorded working-tree digest for a changed assertion file. Refuse an absent, replaced, deleted, unknown or ambiguous contract. Never execute an earlier test module or derive expectations from measured output, commit names, product implementation or prose. Future changes require a declared version and a reviewed set of expectations. Expose the chosen identifiers and origins in report inputs.

### Preserve declaration navigation observations

Keep the existing flat read and byte counters while collecting the independent cold, first and warm snapshots. At the reporting boundary, group the completed canonical counts under `canonical` with the established `reads` and `bytes` names. Both verifier versions understand those nested counters. Preserve the ability to read earlier reports. Leave the existing sample and timing policy untouched.

## Risks / Trade-offs

- The transfer rule is intentionally narrow. Any unproved difference still prevents a relative verdict. Tests cover both positive and adversarial graphs.
- A source digest is deliberately sensitive to the complete old assertion file. Support for those four inputs is a migration boundary. New revisions use explicit test metadata.
- Report input annotations must not change the identities expected by the independent verifier. The original verifier independently checks the numerical work and the endpoint identities. It cannot itself interpret newly added contract metadata.
