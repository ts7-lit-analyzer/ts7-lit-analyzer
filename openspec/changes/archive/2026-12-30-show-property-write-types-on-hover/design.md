# Design

## Context

Core has two property hover entry points. The existing getter-based contract can disagree with both the setter and the strict native textContent check. Discovery already exposes distinct access modes, and the binding resolver handles the active generic receiver and native setter.

## Goals / Non-Goals

Show accepted input types without implying assignability for an unknown write target. Keep the existing eligibility, mapped ranges, declaration origins, alias limits and cancellation behavior. No synthetic projection or speculative generic substitution.

## Decisions

1. Select the current property write via the same semantic target used by binding checks. Resolve the name, access and checker type within the captured project, view and reader lease. Do not copy generic substitution or setter discovery into a provider.
2. Keep presentation separate from assignment. A known read type is useful on fallback, even when the member has an unresolved setter. Require independent public read-only evidence such as a confirmed getter without a setter, an inaccessible setter or a readonly field. Absence of a write alone proves none of these.
3. Use the chosen type for bounded alias detail and signatures. Keep property-specific hover restricted to its existing component bindings. Keep the read type on ordinary mapped attributes. Preserve method, event, navigation, expression ownership and disabled-rule behavior.
4. Use the existing editor adapter and untrusted rendering. Verify real commands after restart in an isolated workspace with the pinned SDK.
5. Keep completed default display strings inside the existing snapshot semantics service, keyed weakly by the exact native type after resolving the opaque reference on every query. Store only successful results of the context-free checker call. Keep declaration-sensitive formatting, role identity, reference eligibility and lifetime checks independent. Do not retain native objects in the host or add another checker or snapshot.

## Risks / Trade-offs

- An open generic may expose a misleading write. Test resolved and unresolved generic targets and compare both APIs with the checker diagnostics and a fresh session.
- Reading both types for each hover can add requests. Resolve only the needed evidence, compare cold and warm provider behavior, and avoid additional snapshots.
- Installed declarations or an overlay may change only the setter. Test the same unchanged consumer through refresh and restart.
