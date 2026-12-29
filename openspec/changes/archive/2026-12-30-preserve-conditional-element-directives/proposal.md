# Proposal

## Why

[Issue #56](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/56) covers conditional directive evidence. A valid element binding such as `enabled ? ref(handle) : nothing` loses the call that produced the wrapper and is reported as opaque.

## What Changes

- Retain the original call when a conditional in element position pairs an identifiable Lit reference directive with a verified sentinel.
- Recover a checked ordinary primitive on the other arm of a boolean choice, including when a structurally empty directive wrapper absorbs its type. Keep missing and opaque outcomes distinct.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — retain verified directive evidence in conditional element expressions.

## Impact

Shared coverage improves without changing rule policy, host code, project inputs or the public API.
