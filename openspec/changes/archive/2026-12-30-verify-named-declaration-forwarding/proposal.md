# Proposal

## Why

The accepted contract from [issue #30](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/30) requires unique package and class evidence for installed Lit metadata. A declaration barrel can use `export * from './panel.js'` while its installed JavaScript imports `Panel` and exports just that name. Discovery follows matching stars and matching named exports, but this pair loses the link to the class. Valid attribute writes become incomplete and invalid writes miss a diagnostic.

## What Changes

- Verify one unambiguous named value forwarded by an installed JavaScript barrel matching a single relative declaration star.
- Use the same proof for a directly loaded entry and for a base whose declaration barrel is still explicitly loaded when the emitted subclass imports the declaring file directly.
- Retain declaration authority, the existing metadata rules and the current behavior of independent and uncertain routes.
- Refresh the declaration evidence for previously reached installed classes and barrels on any owned-session update, including explicit refreshes without an overlay edit. This covers both existing matching exports and the new route.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ts7-component-discovery` — Match a narrow value-preserving re-export across declarations and installed JavaScript and refresh reached declaration inputs in owned sessions.

## Impact

Discovery recovery, owned session invalidation and integration tests. No new public contract for resolving modules, compiler options, project creation, template rules or editor policy.
