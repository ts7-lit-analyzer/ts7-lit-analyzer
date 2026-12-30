# Proposal

## Why

[Issue #56](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/56) requires independent evidence for each conditional directive outcome. A declaration file may export a nested namespace with its own unique symbol named `nothing` or `noChange`. The current `ref` check can accept that distinct symbol as the Lit sentinel and silently drop incomplete coverage.

## What Changes

- Confirm the original unique symbol against the owning Lit module's export before accepting a sentinel alternative to `ref` in an element binding.
- Verify qualified receivers and follow genuine value aliases. A type-only import or re-export cannot provide the runtime value. Preserve the existing fallback when the checker cannot establish identity, including in an element expression passed through a supported helper.
- Cover both arm orders, genuine aliases, same-file lookalikes and changes to their declarations.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — Clarify sentinel identity for conditional reference directives in element position.

## Impact

Core uses its existing module and export evidence for this conditional form. Resolving an explicit export alias also preserves a genuine sentinel through the shared guard check. Discovery, public APIs, host policies and configuration stay unchanged.
