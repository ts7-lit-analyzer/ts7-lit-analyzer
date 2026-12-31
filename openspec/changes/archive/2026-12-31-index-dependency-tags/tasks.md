# Tasks

## 1. Establish the baseline

- [x] 1.1 Reproduce #110 with a synthetic icon/button package and a typo. Record current TS program membership, CLI findings and real editor suggestions. Capture cold, warm and typing measurements outside Git before runtime edits.
- [x] 1.2 Verify consumer-side resolution against owned TS7 and supplied Native Preview programs with a linked package and conditional exports. Test that unsupported resolution reports uncertainty without creating roots or mutating editor state.

## 2. Discover dependency candidates

- [x] 2.1 Select installed direct packages per consumer and bound artifact reads. Test nested consumers, optional and peer packages, dev dependencies, unsupported patterns, denied reads and exclusion of siblings and transitive packages.
- [x] 2.2 Collect CEM names and definition modules, global map associations and supported registration sites. Test missing and malformed manifests, a separate bootstrap, aliases, shadowed symbols, compiled helpers and conditional sites.
- [x] 2.3 Expose resolution evidence through discovery. Test two installations at the same version, public barrels, erased edges, private targets, two subpaths and mismatched type/runtime conditions. Document evidence and limits in the registry guide.

## 3. Combine evidence and check reachability

- [x] 3.1 Join current names by provider while preserving canonical semantic lookups. Test collisions, addition and removal of the final real import, eager/lazy agreement, and rejection of stale references.
- [x] 3.2 Implement per-consumer reachability and route eligibility. Test cycles, registration through the icon, opaque branches, duplicate imports, inferred paths and incomplete alternatives. Assert one shared graph walk for repeated tags.
- [x] 3.3 Update both rules and document the diagnostic boundary. Run rule fixtures for on/off, suppression, strict mode, typo ranges, missing and private registrations, external metadata alone retaining unknown-tag diagnostics, appearance and removal of a registration, SVG and unavailable member evidence.
- [x] 3.4 Cache immutable facts and invalidate affected queries. Compare refreshed and fresh results for changed manifests, missing files appearing, export redirects, changed conditions and overlays. Verify unchanged consumers reuse work and reject stale route revisions. Remove and restore an icon implementation while retaining its declaration. Compare missing-import and incomplete results with fresh runs, including an independently reachable tag.

## 4. Present current results

- [x] 4.1 Extend core tag completion and on-demand route details. Test exact UTF-16 ranges, existing markup guards, source labels, rule independence and absence of speculative binding or navigation targets. Without CEM, verify one map-derived route for unrecognized JS, then deny it for a known class-only module or second public path. Test competing registration paths and recovery after removing one.
- [x] 4.2 Publish results after scoped preload and recheck consumers. Test cancellation, edits during lookup, dormant tabs, project replacement, disconnect and unrelated project reuse with work counts.
- [x] 4.3 Show source and inference labels in VS Code. Verify automatic and explicit suggestions, rapid typing, disabled suggestions, tag-only acceptance without a command or additional edits and enrichment after a separate real import in an Extension Development Host. Update editor guidance and parity documentation.

## 5. Verify integrated behavior

- [x] 5.1 Compare settled CLI and Native Preview diagnostics for identical saved fixtures and settings, including import removal and a dependency rebuild without a consumer edit. Run package and shared suites, build, typecheck, lint and formatting checks.
- [x] 5.2 Repeat paired core/discovery and real editor measurements. Compare cold reads, warm work counts, latency and program membership with the baseline. Investigate regressions and run `pnpm exec openspec validate --all --strict`.

## 6. Report dependency index size

- [x] 6.1 Warn at 1024 paths and report incomplete coverage on truncation beyond 4096. Check CLI policy, editor Output and notification deduplication.
- [x] 6.2 Compare cold and warm lookup cost and retained memory on both sides of the thresholds.

## 7. Select intentional public component exports

- [x] 7.1 Share named bindings and alias linking in the existing loops. Preserve recovery safety, type-only semantics and AST lifetimes. Test recovery behavior.
- [x] 7.2 Select concrete routes by registration, explicit definition or verified class export. Test incidental paths, aliases, stars, duplicates, opaque alternatives, patterns and strict inference.
- [x] 7.3 Distinguish target-specific uncertainty from unrelated incomplete dependencies. Keep diagnostic checks unchanged. Check that a different package importing or forwarding the component cannot replace or block an owner import. Verify editor presentation and document the boundary.
- [x] 7.4 Repeat full validation, performance checks, a linked package check and independent review.
