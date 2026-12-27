## Why

A first resident refresh can transfer almost every standard library twice because validation requests the previous sources only after acquiring the successor.

[Issue #37](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/37)

## What Changes

Order library validation reads to let the supported TS7 client carry unchanged inputs into the successor. Retain all checker libraries, verification and synchronization gates. Extend the real editor measurement with distinct and duplicate transfer counts.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery`
- `package-testing`

## Impact

The supplied discovery context serializes refreshes of its leased base. The TypeScript client can retain already loaded sources during successor acquisition. Public file metadata lacks a content version.
