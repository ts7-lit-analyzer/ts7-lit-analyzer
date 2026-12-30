# Design

## Context

Lit 3.3.2 resolves lit-html 3.3.3 in the reference fixture. The latter declares a generic callback returning T and a DirectiveResult carrying GuardDirective<T>. Its render method calls the callback. Its update method can also retain the previous value through noChange. A strict comparison with the pinned legacy CLI found a real numeric property write and a false positive on an inferred symbol for a direct noChange return.

The lit-html 3.2.1 development implementation runs the same render and update code. It declares an earlier non-generic function, a callback result of unknown, a non-generic GuardDirective and unknown render and update results. Its verified built-in contract permits using the actual callback's checker result like other supported rendering helpers. An erased generic declaration or a changed generic class cannot fall back to this earlier shape.

## Goals / Non-Goals

Support verified call results across parts without interpreting dependency changes, running callback code, rechecking TypeScript diagnostics or assuming that the generic wrapper alone is a rendered value.

## Decisions

1. Reuse canonical export, selected signature and backing class checks. Verify the original call's single type parameter through its zero-argument callback, directive instance, render result and update union with the canonical noChange symbol. Compare the instantiated call and actual callback only after establishing this generic relationship. Overloaded and generic callbacks do not establish a single outcome. Use types and declarations from this read only. Keep invalid call shapes opaque and leave argument diagnostics to TypeScript.
2. Resolve the checked callback result with the existing outcome machinery. Preserve expression evidence for an unannotated synchronous arrow body so a returned nested directive keeps its placement. Use that expression's checked unique symbol to recognize an imported sentinel widened by inference. A broad symbol, a copied value with lost identity or a spelling alone cannot establish one. Guard changes which update runs and never changes the receiving part. Preserve unknown, async, erased, widened or ambiguous results as incomplete when their meaning cannot be established.
3. For the earlier shape, require the original non-generic function and class, unknown dependency and callback type result, verified constructor, matching directly declared render and update methods with the same argument tuple, and no asynchronous writer. Limit this proof to direct synchronous inline callbacks with a single checkable result. A named or opaque callback alone cannot activate this path. Never infer behavior from a version string.
4. Before resolving a declaration body for directive identification, exclude symbols without any candidate declaration handle under a directive module. Returning an ordinary function call from a guard must not cause repeated transfer of a standard library declaration file.
5. Keep rule decisions with their owners. Cover ordinary values, invalid placement, sentinel identity, uncertain outputs, declaration edits and matched built CLI exit status. Record only measured differences with the pinned legacy fixture.

## Risks / Trade-offs

- A generic wrapper can erase uncertainty or structurally absorb a bad branch. Reject unsupported shortcuts and test generic widening, opaque results and edited declarations.
- Repeated signature queries may add checker traffic. Measure single and repeated calls, with reuse restricted to the active read if needed.
