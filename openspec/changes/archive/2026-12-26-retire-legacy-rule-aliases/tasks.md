## 1. Compatibility and evidence

- [x] 1.1 Complete the pre-implementation audit of all three packages, legacy indexing, accepted requirements, tests, exports and migration decisions. Record the eight mappings with a control run at the audited revision.
- [x] 1.2 Add failure controls for all eight keys, including false and superseded values, explicit migration, profile selection, invalid levels, unsupported IDs, packed exports and editor repair.

## 2. Remove and migrate

- [x] 2.1 Remove alias expansion and the public alias list. Validate IDs independently. Reject retired names through the shared profile, preserve CLI failure precedence and editor defaults and redaction.
- [x] 2.2 Provide scoped project settings guidance through a packaged local schema. Verify supported IDs, levels, rejection and isolation for unrelated settings and plugins.
- [x] 2.3 Migrate current fixtures, documentation and tests with the exact settings table, including the seven type checks. Add the real host repair and parity scenario and verify the offline consumer.
- [x] 2.4 Run focused checks, static checks and strict validation. Submit the updated contracts and code for boundary and implementation review.

## 3. Integration

- [x] 3.1 Verify the integrated diff and run workspace, built CLI, real Extension Development Host, consistency and installed VSIX checks.
- [x] 3.2 Include affected settings and host workloads in the grouped comparison. Validate synchronized specifications and record the breaking change.
