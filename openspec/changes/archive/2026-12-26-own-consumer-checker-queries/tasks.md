# Tasks

## 1. Baseline and contracts

- [x] 1.1 Record the base revision, run the affected performance scenarios and existing session, snapshot and mixin tests, and establish the failing delegation check before runtime edits.
- [x] 1.2 Verify the embedded lease and interning contract in discovery tests, including extraction-first reuse, overlapping programs, expired access and separation from member handles. Check standalone queries in the packed consumer and positive and negative installed mixin tests.

## 2. Core queries

- [x] 2.1 Move position and range selection into core. Cover eager queries before view publication, rejection without lazy scope, relative paths, pre-enrichment compound expressions, arrays, narrowed values, child calls, locals, missing types and explicit any with registry tests that forbid delegation.
- [x] 2.2 Move provider comparisons to one captured checker. Test asymmetric members, overlay races, cancellation, stale expressions, foreign references, wrong kinds and eligible successors. Document the verified ownership in the architecture notes.

## 3. Integration

- [x] 3.1 Check build, typecheck, lint, formatting, strict OpenSpec, both package suites, packed consumers and CLI and real editor behavior including the installed VSIX.
- [x] 3.2 Review paired measurements and work counts against the baseline. Keep raw measurements outside version control.
