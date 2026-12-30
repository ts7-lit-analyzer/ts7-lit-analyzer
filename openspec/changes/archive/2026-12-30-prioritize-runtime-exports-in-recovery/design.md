# Design

## Context

Declaration resolution and supplemental implementation recovery have different responsibilities. A type-only export can bring declarations into the program even if its installed JavaScript exports no value. Traversing its negative evidence first can prevent a later real class from being inspected.

## Goals / Non-Goals

Reserve the existing work budget for possible implementation evidence. Preserve the final coverage of type-only paths and the unchanged declaration authority. Do not rank arbitrary imports by usage, type spelling or package name.

## Decisions

1. Defer only a relative named re-export explicitly known to be type-only whose public name is missing from the supported named export table of a successfully inspected JavaScript module. A present name stays on its existing path even if its binding differs. This is a scheduling criterion, never proof that the module exports no such value. Resolve and constrain the exact declaration edge as before. Leave ordinary stars, side effects, heritage and routes with missing implementations on their existing paths.
2. Keep a bounded collection of negative follow-ups for the current scan. Process them after the ordinary entries as blocked paths without loading the omitted implementation. Coalesce identical requests, preserve the shortest depth and account for overflow as unavailable metadata. The same file, depth and named visit limits apply throughout.
3. Keep both passes inside the existing recovery scope. Never change which modules are part of the consumer program, synthesize a type, or alter rules to resolve missing evidence.
4. Apply the existing limited-root check to unresolved declarations throughout the receiving class's lineage when reconciling metadata. An owned session must observe the revisions it uses, including displaced bases. If existing revision capacity is exhausted, reuse the normal untracked-declaration rebuild path. An unknown revision cannot be cleared just because its file is missing in the next snapshot. Retain the conservative signal across successful updates until disposal or a fresh baseline proves that the affected package is no longer reachable. Use the full configured index graph and keep a bounded set of affected package roots and previously matched imports identified by file, specifier and resolution mode. Preserve observations through lazy scope expansion. Neither unrelated unresolved imports nor unrelated active packages should keep a retired dependency alive. If these keys themselves exceed the bound, keep the broader fallback until a fresh graph no longer has possible installed inputs. Supplied programs keep their own update authority.

## Risks / Trade-offs

- An omitted type could have global effects in declarations. Preserve the full graph and existing declaration-based property checks.
- A late negative route must not override a verified owner. Check both orders, saturation, repeated visits and updates without changing the consumer.
- An unobserved ancestor can lose both negative evidence and type invalidation. Exercise direct and derived consumers across on-disk changes without increasing either observation or traversal limits.
