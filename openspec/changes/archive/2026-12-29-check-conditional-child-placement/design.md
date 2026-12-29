# Design

## Context

The omitted-fallback path repairs a specific loss of contextual typing. With a supplied fallback, a directive's type can survive while the call identifying the directive does not. Different callbacks can return the very same wrapper type.

## Goals / Non-Goals

Preserve the ordinary result, including unproven alternatives. Add placement evidence for direct synchronous inline callbacks in child position. Exclude arbitrary function bodies, asserted results, dynamic dispatch and generic inference repair.

## Decisions

1. Reuse Lit export and signature provenance, validate the selected conditional overload and check each callback independently against its instantiated parameter (excluding the optional fallback's undefined) in the captured checker. Use finite checked string, number, Boolean and nullish literal alternatives for reachability. Open domains and object conditions retain the ordinary result. The existing two-argument recovery remains separate. Preserve ordinary analysis for unsupported shapes, unauthenticated calls and unproven conditions.
2. Keep the checker result for the full expression. Associate recognized direct calls with verified reachable results. Remove opaque wrapper coverage only for alternatives entirely explained by verified calls. Preserve uncertainty when another reachable branch shares the wrapper or loses its type. Do not equate compatible object shapes with a specific directive.
3. Delegate placement to the existing rule on the original child range. Keep independent rules, suppression and non-child outcomes unchanged.

## Risks / Trade-offs

- Widening, erased alternatives and unreachable callbacks can create false diagnostics. Exercise literal conditions, aliases, a local impostor, changed signatures, opaque alternatives and edits.
- Extra checker queries can slow common render-only callbacks. Avoid new work on unrelated parts or ordinary calls without candidate directives.
