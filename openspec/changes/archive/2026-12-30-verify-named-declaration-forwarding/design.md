# Design

## Context

TypeScript resolves the declaration edge. Recovery currently checks the JavaScript star list or asks for an explicit value on both sides. A bundler can reduce a star to a single named re-export without changing the owner. An explicit side-effect import also keeps such a barrel in the graph when the subclass value import is flattened.

## Goals / Non-Goals

Recover only one verified owner through an already loaded barrel. Preserve the ordinary semantic program, field verification, registration reachability and artifact limits. Do not implement general ECMAScript export enumeration, accept implicit package fallbacks or read unbuilt sources.

## Decisions

1. Check syntax in recovery. Require a single relative declaration value star with no attributes, one plain named runtime re-export or an equivalent import and export pair, and an unchanged non-default identifier. Inspect the original syntax before folding imports and exports. Reject namespace, renamed, type-only, conflicting or additional statements in the forwarding modules. The leaf may include separate type declarations alongside the single exported value class. Reject a second exported class and further star forwarding.
2. Follow the exact declaration edge using its source position. Check an existing directly exported class with the same name and heritage, its runtime owner and the requested name. Compare each requested path in the established package with its exact edge and physical identity for declarations and JavaScript. Track missing and denied identities. Allow only explicit relative specifiers, including in the installed subclass. Compare both exported class identities with the requested identifier, even if they agree with each other. Keep links to an installed package supported while declining redirected individual files and directories.
3. Share the proof between the star walker and the explicitly loaded flattened base path. For the latter, also verify the subclass, its direct imported target and the ordinary base constraints. Keep skipped barrels and existing declaration-to-runtime pairs on their current paths. Do not admit a tentative leaf as implementation evidence before the proof succeeds. Require the same external named base import, either directly or through the existing checker-verified constructor mixin. Relative or locally declared bases require further identity proof and do not qualify for the new route. A rejected wrapper or an exhausted depth allowance cannot consume the chance of a later verified short route. Never reuse a declaration-side mixin answer for another implementation file.
4. Count reads and lookups against the existing budgets and track the artifacts used by the proof for invalidation. Reuse existing Lit evidence and checker comparisons from the final consumer snapshot. Never execute supplementary code or compare types across projects.

5. An owned session can receive a project overlay and a change to an installed input in the same update. A relative declaration can also disappear without any overlay edit. Retrying recovery on the old resolution graph can preserve a stale inherited property type even after the alias is gone. Monitor file identity and version only for the bounded set of installed declarations already reached during recovery. Use the existing package and read policy. Keep a missing input observable for restoration. Validate continuity before publication, including newly reached declarations. If such a declaration changes, rebuild the owned candidate without borrowing the previous program, resolution graph or dependent records. A denied or unidentifiable revision cannot authorize reuse. Preserve a bounded set of previously observed paths across a missing resolution, and recompute on uncertainty or overflow. Publish observation state only with the verified successor. Retain the canonical TypeScript project as the declaration authority. This does not introduce a file watcher, new declaration parsing or an editor project refresh policy.

## Risks / Trade-offs

- A second exported value or a reused class name can point at the wrong owner. Forward only the proven name and retain a coverage gap on ambiguous or unsupported routes.
- Loading implementation text too early can admit unrelated registrations. Inspect evidence first, distinguish side-effect imports from skipped modules and test an unexecuted path.
- Changes to JavaScript alone can invalidate earlier proofs. Compare successive results with fresh sessions, including loss and recovery.
