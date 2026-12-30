# Design

## Context

The installed declaration and enclosing manifest directory are already checked in the shared Lit export path. TypeScript's source metadata describes the package directory but only a resolution can expose its package ID. A re-exporting facade may have a different name from the owner.

## Goals / Non-Goals

Reject conflicting evidence without a second resolution engine or host-specific policy. Retain the current treatment of versionless packages when the native resolver omits an ID. Do not execute code, consult the registry or read uncaptured files.

## Decisions

1. Prefer the captured graph's incoming edges for the exact declaration. Use their resolved file and package ID, never a package hint copied from a predecessor or a different implementation selected for metadata. Disagreement blocks automatic recognition. The embedded read lease supplies neutral identity evidence and no graph or checker objects escape. When the index has no proof, as during startup, inspect the captured TypeScript program's resolutions for the import and relevant re-exports, with cycle protection. An incoming edge to a package entry supplies its ID for a relative re-export with the same canonical manifest directory, even when the last edge has no ID. A barrel in another directory is not the owner. Never compare the spelling of an import or an unrelated barrel's ID with the expected owner.
2. Reuse supported declaration identity and namespace checks. Keep policy inside shared semantics. Restrict additional work to potential Lit exports. Never cache an ID-less route as approval for the entire installation. Bound any memoization to the owning program or check and never carry native objects across snapshots.
3. A virtual or included manifest in the captured program can supply a missing package name. Prefer verified evidence over ID-less paths and never read an arbitrary file from disk. Keep established behavior for versionless packages with no further evidence.
4. Test cold default aliases, import assignments, genuine and copied modules, competing installations, explicit wrapper selection, isolated projects, an edit to just the package name, a declaration route update and corresponding built CLI behavior.

## Risks / Trade-offs

- A prototype that reconstructed each route lost default aliases and repeated resolution checks after discovery. Walking every file for each candidate can dominate analysis. Reuse resolution evidence and measure cold and repeated operations.
- Versionless or relative imports may lack a package ID. Preserve established directory and namespace requirements without inventing a conflicting ID.
