# Design

## Context

Reconciliation groups attributes by exact name. A same-name class tag can contribute a placeholder field name. The current filter removes that name from real source mappings too, because only installed claims are considered.

## Goals / Non-Goals

Restore the source-backed link at the first incorrect merge. Leave mapping discovery, converter recognition, write types, diagnostic policy and host presentation unchanged.

## Decisions

1. Distinguish a real mapping from a placeholder using the effective reactive configuration and the field already present on the record. Check the actual attribute name. Preserve installed claim precedence and independently tracked uncertainty.
2. Apply the distinction consistently to ownership conflicts and final field selection. A second verified field cannot be discarded just because a class tag matches the first name.
3. Test a synthetic declaration-backed base with missing runtime evidence, compare overlay edits to fresh analysis, and verify detailed CLI output.

## Risks / Trade-offs

- A matching name alone could turn documentation into an invented binding. Include a plain field and explicit disablement as negative controls.
- Use existing record evidence only. Keep the extra work local to documented names during recovery.
