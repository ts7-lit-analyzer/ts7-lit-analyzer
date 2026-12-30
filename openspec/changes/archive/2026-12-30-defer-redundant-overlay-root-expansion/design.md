# Design

## Context

Owned lazy discovery constructs an active graph and a project-wide index. The latter can revisit unresolved imports beyond the active closure. The initial index pass also receives the newly built scoped graph as its previous graph. Growth in the tentative root list does not imply that the current TypeScript program lacks the next importer.

## Goals / Non-Goals

Remove redundant intermediate native builds without changing the order of graph traversal, the set of checked modules or the final root policy. Do not retain membership beyond the program that supplied it or change how the editor adopts an existing program.

## Decisions

1. Use the same exact native membership test as the cold path. Request it only when the tentative roots have grown and fresh sources must be read. Require exact membership of the entire proposed root set, including replayed siblings and earlier deferred groups. A sibling that is absent from the program can introduce ambient declarations and change checker fallback in another file.
2. Discard the membership list on replacement. Retry unresolved and changed edges, preserve the normal expansion path for missing inputs and retain the final ordering and pruning checks. Leave replay-only steps, supplied projects and private layers alone. Eager and lazy sessions already rebuild without a previous graph on overlay removal. Test that boundary independently of incremental retries.
3. Defer only under ordinary automatic inclusion with no JavaScript depth budget in installed dependencies. Owned sessions set `maxNodeModuleJsDepth` to zero. With a positive limit TypeScript can include a declaration without one of its JavaScript imports, then include that import after promoting the declaration to a root. With `noResolve` there is no automatic closure to reuse. In both cases use the normal expansion path.
4. Compare a project-wide chain against a fully resolved control and an explicit-expansion control. Record native build counts separately from uninstrumented timings. Verify the real SDK's final roots and results, including removal and recovery.

## Risks / Trade-offs

- Membership can change on each reload. Exercise repeated expansion with automatic resolution disabled and assert that a source is never read early.
- A membership query can offset the avoided work. Compare paired cold and resident workloads including complete graphs and graphs with unresolved edges. Keep timings outside version control.
