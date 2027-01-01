# How much discovery can TypeScript 7 own?

**Use the program as the first source of resolved targets where it already covers the use site.** Keep a scoped graph of import occurrences and their evidence. TypeScript 7.1.1-rc already owns parsing, module resolution and type comparison. Its public async API cannot enumerate the graph discovery needs or certify that a component record survived an edit.

The supplied program path already follows this model. The useful experiment is narrower, on the owned path. Try skipping the independent resolver for covered imports and measure the cost of replacing shared directory lookups with per-importer queries. The [invalidation audit](../2026-12-31-invalidation-audit.md) found repeated work even after most edges were reused. Resolver changes alone would leave that work intact.

## Two owners, one semantic boundary

```mermaid
flowchart TD
  A[Owned roots and overlays] --> B[TS7 snapshot]
  C[Borrowed server project] --> B
  B --> D[Scoped imports and resolution evidence]
  D -->|owned expansion only| B
  D --> E[Final project and checker]
  F[Isolated installed JS] -->|detached facts| G[Discovery records]
  E --> G
  E --> H[Type queries]
```

| Boundary        | What the pinned SDK supplies                                                                                                                                                                                                                                                                                                                                                                | What discovery must retain                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File intake     | Configured roots, project references, synthetic programs and filesystem layers. [Configuration](../../../packages/cem-analyzer/src/session/configuration.ts) reads the configured project, derives JS settings and layers declarations, virtual files and then overlays. [Server acquisition](../../../packages/analyzer-core/src/server/connection.ts) borrows a language-server snapshot. | Keep selection, discovery scope, roots and actual membership distinct. Reusing the configured program directly requires matching options, references, overlays, symlinks and closure. An owned depth-zero JS import may require root promotion. A borrowed project cannot silently gain roots.                                                                                                                                              |
| Membership      | `getRootFileNames()` reads roots. `getSourceFileNames()` lists program members. Per-file `getSourceFileMetadata()` caches library flags, package directory/type and implied Node format on the program.                                                                                                                                                                                     | [Membership and library checks](../../../packages/cem-analyzer/src/session/project-context.ts) still need content evidence. Metadata has no digest, ordered edges, failed lookup list or contributor set. Default library status alone cannot prove equality.                                                                                                                                                                               |
| Transport       | On a client cache miss, `getSourceFile` requests binary syntax and creates a remote source file. Cached syntax can serve later calls locally. The SDK carries references forward for retained project paths outside its changed/deleted sets.                                                                                                                                               | [Work counters](../../../packages/cem-analyzer/src/work.ts) count lookups and distinct paths. Measure binary transfers, bytes, RPCs and local visits separately. Bounded groups limit outstanding work. The async SDK can combine queued calls into a single `batchRequests` transport request or split them across pages. Count logical calls separately from wire requests. Using `SourceFile.imports` still requires obtaining the file. |
| Syntax lifetime | `createSourceFile` accepts text, `createSourceFileFromFile` reads independently and `retainSourceFile` extends a remote file lease.                                                                                                                                                                                                                                                         | [Recovery](../../../packages/cem-analyzer/src/recovery/recovery.ts) parses verified text and releases leases. Reopening by path risks different bytes or missing overlays. A retained AST cannot keep an old checker valid. Keep [reader-aware eviction](../../../packages/cem-analyzer/src/session/snapshot-retention.ts) and [isolated layers](../../../packages/cem-analyzer/src/session/file-layer.ts).                                 |
| Updates         | `Snapshot.update` accepts a base-relative update. File notifications describe changed, created or deleted inputs or invalidate all. The SDK consumes project changes internally. Public `Snapshot.operation` exposes created programs and opened files.                                                                                                                                     | [Owned updates](../../../packages/cem-analyzer/src/session/snapshot-factory.ts) already use `ensurePrograms` for eligible single-file edits. Check project, roots, fresh checker and actual text. Reject aliased or dirty candidates. [Supplied updates](../../../packages/cem-analyzer/src/session/supplied.ts) verify observed inputs and [reconcile](../../../packages/cem-analyzer/src/session/program-update.ts) on uncertainty.       |
| Types           | The final project's checker handles symbols, types and `isTypeAssignableTo`.                                                                                                                                                                                                                                                                                                                | [Snapshot semantics](../../../packages/cem-analyzer/src/semantics/snapshot-semantics.ts) validates handles before comparison. Rebind eligible member evidence by owner, member and role. Expire expressions. Keep missing evidence distinct from explicit `any`. [Supplementary JS](../../../packages/cem-analyzer/src/recovery/program.ts) has its own restricted program and cannot supply consumer types.                                |

The [native project update](https://github.com/microsoft/TypeScript/blob/75280642094620aaa7fa01077be1f456d0178655/tsc/internal/project/project.go#L556-L576) can attempt a clone for one dirty path with unchanged command-line identity. Neither a clone nor work proportional to the edit is guaranteed. The [resident study](../2026-12-30-resident-template-updates.md) distinguishes unchanged syntax transfer savings from registration reuse.

## What could be removed?

| Candidate                                 | Decision and fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory lookup on a covered owned edge  | Trial only. [Graph construction](../../../packages/cem-analyzer/src/graph/module-graph.ts) currently coalesces owned lookups by directory, spelling and mode within a pass, then tries the program. Supplied traversal uses the program directly. For a known occurrence use `getResolvedModuleFromModuleSpecifier` or `getResolvedModule` with verified usage mode. Compare target, original path, package identity, external status and downstream evidence before switching. Preserve per-occurrence order and side effects. Keep directory lookup for uncovered owned uses and checker fallback for ambient or missing targets. |
| Independent resolver everywhere           | Keep it. [Synchronization](../../../packages/cem-analyzer/src/session/resolution-inputs.ts) compares the leased answer with fresh resolution after relevant events. A stale server cannot validate itself. [Dependency tags](../../../packages/cem-analyzer/src/registry/dependency-tags.ts) can need a route with no existing import. A resolved module response omits failed candidates. Preserve [manifest dependencies and retries](../../../openspec/specs/ts7-component-discovery/spec.md#requirement-resolution-input-invalidation).                                                                                         |
| Whole-file import walk                    | No direct replacement. The probe below shows a missing occurrence and reordered results. A restricted fast path would need cheaper proof that all accepted uses and their order are covered. Keep the existing weak syntax cache and full traversal on uncertainty.                                                                                                                                                                                                                                                                                                                                                                 |
| Repeated extraction of unchanged syntax   | Trial a bounded cache of detached occurrences, spans and verified supplemental facts. Key by project, canonical path, exact content identity and parse context. Partition strategy output by strategy and options. Validate package, resolution and owner dependencies separately before reuse. Cap entries and bytes, evict on project close and recompute on miss. Keep nodes, promises capturing leases, types and checker results out. Compare against the SDK cache already in place.                                                                                                                                          |
| Private compiler program as a replacement | A native integration could expose bulk resolutions or update deltas. That requires an additional versioned transport and equivalent access to the editor's live project. A second private program duplicates configuration, file synchronization and memory, and cannot share checker operands with the original. Prefer an upstream bulk API if per-file transfers dominate. Keep the current isolated recovery program until equivalent evidence is demonstrated.                                                                                                                                                                 |

## Regression gates

- Compare eager, lazy, incremental and fresh results for [symlinks, re-exports and depth-zero JS](../../../packages/cem-analyzer/test/module-graph.test.ts), [ambient promotion and unrelated configured roots](../../../packages/cem-analyzer/test/module-graph-incremental.test.ts), mixed NodeNext modes, a newly created missing target and an edited package manifest. Require identical ordered evidence, [observed importer coverage](../../../openspec/specs/ts7-component-discovery/spec.md#requirement-observed-importers-on-a-supplied-program) and [fallback reporting](../../../openspec/specs/component-registry/spec.md#requirement-module-resolution-fallback-visibility).
- Reject [stale server inputs](../../../openspec/specs/component-registry/spec.md#requirement-external-source-synchronization-on-server-refresh). Exercise [pending reads, cancellation and eviction](../../../packages/cem-analyzer/test/snapshot-references.test.ts), [failed layer creation](../../../packages/cem-analyzer/test/file-layer.test.ts) and [final program publication](../../../openspec/specs/ts7-component-discovery/spec.md#requirement-final-program-after-graph-expansion).
- Before adoption, pair [cold selection](../../../tests/performance/startup-fixture.ts), [resident edits](../../../tests/performance/resident.ts) and [metadata recovery](../../../tests/performance/metadata.ts). Include many importers sharing one directory. Track retained bytes and invalidation misses alongside work counts and latency. These proposals have no measured speedup yet.

## Evidence and reproduction

Analyzer `b1bfab1acc5617f06139da285126ff901e89dfa3`, Node 26.12.1, pnpm 12.14.0, installed TypeScript 7.1.1-rc. From the repository root with dependencies installed, inspect the public surface and its implementation separately.

```sh
git rev-parse HEAD
sdk=node_modules/typescript/dist/api
rg -n 'SnapshotOperation|update\(|getSourceFile|getResolvedModule|retainSourceFile|isTypeAssignableTo' "$sdk/async/api.d.ts"
rg -n 'SourceFileMetadata|ResolvedModule|FileNotifications|SnapshotChanges' "$sdk/proto.generated.d.ts"
rg -n 'apiRequestBinary|getRetained|retainForSnapshot|releaseSnapshot' "$sdk/async/api.js" "$sdk/sourceFileCache.js"
```

The [native handlers](https://github.com/microsoft/TypeScript/blob/75280642094620aaa7fa01077be1f456d0178655/tsc/internal/api/session.go#L2637-L2679) confirm the projected metadata and resolution fields. The [parser](https://github.com/microsoft/TypeScript/blob/75280642094620aaa7fa01077be1f456d0178655/tsc/internal/parser/references.go#L11-L23) collects static references before dynamic ones. This standalone syntax probe returned `[c, b]` for TS and `[c, a, b]` for JS. The current discovery visitor walks the three literal calls and declarations in source order `[a, b, c]`. See also [registration import evidence](../2026-12-31-import-evidence.md).

```sh
node --input-type=module <<'JS'
import {API} from 'typescript/async';

const api = new API({runExternalCode: false});
try {
  for (const ext of ['ts', 'js']) {
    const lease = await api.createSourceFile(
      'sample.' + ext,
      'require("a"); import("b"); import "c";'
    );
    try {
      console.log(ext, lease.sourceFile.imports.map(node => node.text));
    } finally {
      await lease.dispose();
    }
  }
} finally {
  await api.close();
}
JS
```

This checks isolated syntax. Program resolution, editor synchronization and performance conclusions above rely on source inspection and linked studies. No live editor or comparative benchmark was run for this audit.
