# Proposal

## Why

[Issue #49](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/49) shows how a valid input can look invalid when a property hover presents only the getter. A numeric getter paired with a string or number setter accepts strings. Native textContent also accepts null under strict null checks.

## What Changes

- Use the property assignment target for binding hover in core and render that result in the editor. Keep ordinary attributes, methods, expressions and completion unchanged.
- Reuse completed default type text inside the owning snapshot so repeated hovers do not require a new display request to TypeScript.
- Use available read evidence for presentation when the write type is unknown. Mark confirmed read-only access and preserve incomplete diagnostics.
- Exercise custom and native accessors, generic fallback, current snapshots and real provider requests across a TypeScript server restart.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lit-template-analysis` — Select the verified write type through the existing binding resolver for both property hover APIs and preserve the independent read fallback.
- `package-testing` — Update the strict native setter fixture to require the accepted null input in hover.
- `ts7-component-discovery` — Avoid repeated default formatting for a resolved native type while retaining reference validation and access identity.
- `vscode-lit-analysis` — Render the current binding type and confirmed read-only status without duplicating core semantics.

## Impact

The visible type and signature for a property binding can change. A property-specific result may carry an optional read-only flag. Registry queries, assignment decisions, settings, diagnostic ranges and the host protocol remain compatible. Recheck parity guidance against the tested build.
