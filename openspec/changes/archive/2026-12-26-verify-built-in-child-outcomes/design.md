## Context

The [issue](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/115) reports one unavailable child type and three unsupported directive values in five examples. In Lit 3.3.2 and lit-html 3.3.3 the mapper yields callback values through a `Generator<unknown>`. Cache renders a child array containing its input, keyed passes through the second argument and until may update a child asynchronously. TypeScript 7 retains callback results, arguments and awaited types in the existing checker.

## Goals / Non-Goals

Prove common built-in outcomes while keeping opaque behavior and independent findings observable. Retain the current fallback for arbitrary generators, indirect calls and unsupported shapes. This change does not add placement rules for helpers in other parts, simulate the DOM, handle custom directives more broadly or re-infer TypeScript types.

## Decisions

1. Share evidence with #111. Use current symbol and module provenance, package metadata and direct receiver checks, including namespaced re-exports. Validate the selected callable against the canonical declaration and supported call shape, accounting for inferred function exports and callable interfaces in the pinned package. Reject lookalikes, copied signatures outside the package, optional or indirect calls, spreads and mismatched evidence. Reuse shared helpers where their semantics match. Avoid file-system access, a second checker, rendered type comparisons and open-ended signature reconstruction. Ordinary resolved types still apply to unrelated functions.
2. Keep the existing binding context, part, checkers and outcome classification. For `map` an input proven to be `undefined` yields no values. Do not inspect callback outcomes for this case. If the input can be an iterable, require one reliable callback signature under the current checker and use its actual return. An ambiguous callable or an unresolved or unknown result cannot establish an iterable of renderable values. For `cache` and `keyed` pass the original value node and type back to existing classification. Retain verified directive provenance for direct expression bodies. Preserve renderable arrays, literal primitives, templates, nested values, sentinels, opaque outcomes and placement checks. Do not rely on the internal caching strategy for a verdict.
3. For `until` consider the priority order in the pinned implementation. Await known asynchronous alternatives through TypeScript's awaited-type API, allow no change while pending and check possible synchronous alternatives. Stop only at a proven synchronous fallback. Do not treat an optional thenable, unknown value or ambiguous union as proof of a synchronous stop. Never unwrap promises for other helpers. Avoid inventing results for cyclic or unresolved types. A conservative gap is preferable to accepting an unknown branch.
4. Keep decisions and precedence in existing rules. Carry each independent alternative back to the original child. A checked payload or blocked directive cannot bypass inspection of a separate uncertain outcome. In `until(Promise.resolve(mystery), ref(createRef()))` with `mystery: unknown`, retain the uncertain fulfillment and the independently misplaced placeholder. Preserve existing behavior for element-only directives, independently disabled rules and unrelated property errors. No verdict is shared outside core.
5. Check positive and negative saved cases under both CLI policies. In a real editor change known content to an unknown callback or fulfillment and restore it. Compare current coverage and unrelated diagnostics with fresh saved controls. Record declarations, a reproducible browser experiment, TypeScript observations and pinned legacy behavior separately.

## Risks / Trade-offs

- Declared results can erase the value passed to a directive. Restrict additional work to provable direct calls and document unresolved cases.
- A template or directive can occur in more than one alternative. Keep cycle tracking local to each branch, and preserve the original range and existing deduplication rules.
- Asynchronous priority does not justify ignoring a potential higher-priority unknown fulfillment. Include promise-only and reachable and unreachable fallback controls. No runtime promise is awaited by the analyzer.

## Migration Plan

Add public regressions first. Keep external APIs and settings unchanged. The saved CLI intentionally loses four incomplete reports for the issue's supported inputs. Document the effect of this improvement on `--fail-on-incomplete` and the retained limits.
