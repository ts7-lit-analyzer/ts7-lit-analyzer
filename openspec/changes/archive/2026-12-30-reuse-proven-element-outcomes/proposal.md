# Proposal

## Why

[Issue #56](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/56) added independent checks for installed element directives. Repeating an unchanged analysis with the installed factory fixture rechecks the same call, import and Lit identities on every pass. The resident workload from [issue #94](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/94) is a control for general performance. It does not exercise installed element directives.

## What Changes

- Reuse only fully verified element outcomes for the identical expression under unchanged source evidence.
- Keep each original placement, alternate branch and diagnostic policy authoritative. Discard uncertainty and failed or cancelled queries from reuse.
- Exercise consumer edits, package changes, independent installations and repeated checks under eager and lazy discovery.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — Reuse a completed positive installed element proof within one set of verified source inputs.
- `ts7-component-discovery` — Identify an unchanged program, resolved package evidence and installed source set through an opaque marker during embedded reads.

## Impact

Embedded discovery adds a lease-checked identity for its published source inputs. Core uses it only for positive element evidence. Registry generations, native handles, root APIs, editor protocol, public options and diagnostics keep their current contracts.
