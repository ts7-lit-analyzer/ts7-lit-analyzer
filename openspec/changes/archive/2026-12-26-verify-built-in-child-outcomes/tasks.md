## 1. Evidence

- [x] 1.1 Record the baseline, declarations, generator and browser behavior, checker evidence and pinned legacy comparison in a public study with reproducible probes. Add failing regression cases before changing runtime code.

## 2. Implementation

- [x] 2.1 Reuse core's proven direct-call and outcome classification for `map`, `cache`, `keyed` and the reachable alternatives of `until`. Preserve existing placement, payload and uncertainty handling.
- [x] 2.2 Cover eager and lazy aliases, re-exports, real and borrowed namespaces, local lookalikes, known and unknown callback results, definitely absent versus optional iterable inputs with both unknown and misplaced results, ordinary iterables, opaque directives, nested payloads, promise priority, exact ranges, rule overrides and independent invalid writes.
- [x] 2.3 Verify a clean saved example and a failing coverage control in both CLI profiles and exit policies. Exercise real-host recovery in a public driver. Update the parity and scope documentation, build, and check relevant tests, types, lint, formatting and OpenSpec.
- [x] 2.4 Recheck `until` priority for arrays with union or optional primitive `then` values and retain uncertain callable alternatives.
- [x] 2.5 Treat erased `void` helper outcomes as incomplete, including fulfilled types. Preserve explicit `undefined`, ordinary children and conditional behavior.
- [x] 2.6 Verify the expected directive constructor within its original module for `cache`, `keyed` and `until`, including altered exports with the same wrapper.

## 3. Acceptance

- [x] 3.1 Review the integrated diff and public evidence. Check saved CLI results, actual Extension Development Host recovery, package boundaries, static checks and strict OpenSpec.
- [x] 3.2 Register template, editing, CLI and editor workloads in the scheduled three-change comparison. Keep measurements local.
