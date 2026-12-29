# Tasks

## 1. Establish the boundary

- [x] 1.1 Reproduce #95 with source and installed declarations in eager and lazy mode. Capture the performance baseline before changing runtime code.
- [x] 1.2 Cover original tag ownership, aliases, disabled fields, unsupported conversions, duplicate and malformed tags, escapes, imports and presentation-only controls.

## 2. Check standalone HTML contracts

- [x] 2.1 Resolve supported syntax on the current declaration and materialize checker targets without project changes.
- [x] 2.2 Integrate awaited comparisons with existing serialization and toggle facts. Test static, conditional, broad, mixed and chained generic inputs, removal, precedence and disabled rules.
- [x] 2.3 Assert reuse of the existing client, lease disposal on failure and cancellation, and zero additional child snapshots alone and beside contextual writes. Compare edits to declarations and consumers against fresh analysis.

## 3. Validate

- [x] 3.1 Add a shared CLI and editor regression and check core and CLI agreement on file, severity, identifiers, messages and original name ranges. Verify independent property and language feature behavior.
- [x] 3.2 Run core, integration, workspace and OpenSpec checks. Review the implementation against both deltas.

## Validation notes

The shared rule inventory passed in core and the built CLI. The desktop host was excluded from this run. Its agreement remains unverified. Paired measurements are scheduled after #96. Both discovery modes passed the snapshot and declaration refresh checks.
