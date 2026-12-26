# Contextual assignment in the TypeScript 7 checker

Can a template analyzer ask TypeScript to check an existing expression against a property’s write type? **TypeScript 7.1.0-beta uses contextual typing internally. Its SDK has no public query for checking an existing expression against a supplied target type.** A useful upstream addition would answer that question without changing the types or diagnostics of the original program.

This source review for [#105](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/105) was completed on 2026-12-26 at analyzer revision `f922687`. It uses the installed package’s `gitHead` [`3e92363`](https://github.com/microsoft/TypeScript/commit/3e9236361fa97a9e6c685f4833ac457ae2d8c50a). We verified the assignment cases with the [native checker probe](./2026-12-26-contextual-property-checks.md) on the unmodified compiler.

## What changes at the assignment site

```ts
type Icon = 'back' | 'search';
declare const header: {leftIcons: Icon[]};
declare function html(
  strings: TemplateStringsArray,
  ...values: unknown[]
): unknown;

html`<my-header .leftIcons=${['back']}></my-header>`;
html`<my-header .leftIcons=${['typo']}></my-header>`;

header.leftIcons = ['back']; // accepted
header.leftIcons = ['typo']; // rejected
```

This example uses the substitution parameter from `lit-html@3.3.3`. The checker [treats each substitution as a call argument](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30674-L30703) after the template strings array. It [indexes the rest parameter](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30406-L30442) to find the context, which is `unknown` here. The analyzer [asks for the expression type](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/f9226877cddba03d74791a04e1ebe2f3d661a888/packages/analyzer-core/src/template/binding-context.ts#L90-L95) and [compares it with the write type](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/f9226877cddba03d74791a04e1ebe2f3d661a888/packages/analyzer-core/src/template/rules/no-incompatible-type-binding/rule.ts#L69-L83). Both expressions have already widened to `string[]` in the [original rule fixture](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/f9226877cddba03d74791a04e1ebe2f3d661a888/packages/analyzer-core/src/template/rules/no-incompatible-type-binding/rule.test.ts#L58-L70).

In the direct assignment the checker [uses the left operand to contextualize the right](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30453-L30467). Property access [checks visibility and readonly restrictions](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L11606-L11620) and [selects the write type, including setters](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L16842-L16860). The [assignment check](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L12998-L13020) compares the resulting types. The distinction matters while the checker is still forming the source type.

- [Mutable locations](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L14146-L14156) consider the contextual type before widening literals. [Object property initializers](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30564-L30587) receive context from the containing object. This also applies inside `[{name: 'back'}]`.
- [Array literals](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L8219-L8299) account for tuple context, spreads, omitted elements and const assertions. [Element context](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30616-L30662) can depend on position before or after a spread. For `[Icon, Icon]` the checker accepts `['back', 'search']` and rejects `['back']`. For `Icon[]` it accepts `[...typed, 'search']` when `typed` is `Icon[]` and rejects the same spread from `string[]`.
- [A const assertion forwards the surrounding context](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L30011-L30015). [Tuple creation](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L8284-L8286) takes a mutable target into account. This explains why `['back'] as const` can be assigned directly to `Icon[]` while a variable initialized with that assertion retains its readonly tuple type.

These decisions belong to the checker. A comparison of widened types has lost the distinction between the two literals. Checking individual array elements would also require duplicating decisions about tuple positions, spreads, object literal freshness and contextual inference.

## What a client can ask

The [native API](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/session.go#L826-L846) acquires the checker for a project and snapshot. Its public operations answer three different questions.

| SDK query                                                                                                                                                                                                               | Evidence returned                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [`getTypeAtLocation(node)`](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/session.go#L2978-L2991)                                                              | Type of the node at its existing location                                |
| [`getContextualType(expression)` and `getContextualTypeForArgumentAtIndex(call, index)`](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/session.go#L3601-L3637) | Context already provided by the surrounding syntax or the call signature |
| [`isTypeAssignableTo(source, target)`](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/session.go#L3772-L3789)                                                   | Compatibility of two resolved type handles                               |

The [archived Go API](https://github.com/microsoft/typescript-go/blob/89d5d5b2849a0db0957065889ca58536fa6d2e4a/internal/api/proto.go#L129-L145) at `89d5d5b2` exposed only the first contextual lookup. The [7.1 beta protocol](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/api/proto.go#L1518-L1530) adds the argument lookup. The [2026-12-23 protocol](https://github.com/microsoft/TypeScript/blob/89f33179f4362995cc4a9d523e49493f52127b31/tsc/internal/api/proto.go#L177-L216) at `89f3317` also lists assignment-pattern and literal-type queries. It still takes [a location or argument index](https://github.com/microsoft/TypeScript/blob/89f33179f4362995cc4a9d523e49493f52127b31/tsc/internal/api/proto.go#L1684-L1696) for contextual lookup and [two types](https://github.com/microsoft/TypeScript/blob/89f33179f4362995cc4a9d523e49493f52127b31/tsc/internal/api/proto.go#L1884-L1889) for assignability. The later source snapshot does not establish which SDK build ships those additions.

## What a new query must isolate

The internal [`checkExpressionWithContextualType`](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L7682-L7701) temporarily supplies a contextual type and an optional inference context, checks the original node and restores the context stacks. [Call applicability](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L9509-L9528) uses this helper before testing the relation to the parameter. This is a starting point for compiler work. The source does not establish that calling the helper again after normal checking would be safe.

Contextual mode [bypasses one expression cache](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L7715-L7733). Nested calls still [read and store resolved signatures](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L8611-L8654). Function expressions can [retain a completed context check and inferred return type](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L10378-L10431), and [parameters reuse resolved types](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L10632-L10646). A [compiler comment identifies another cache that speculative checking would need to cover](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L7862-L7866). [Immediate and deferred diagnostics](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L14243-L14271) also need isolation. These observations concern the design of a future query.

[Issue #111](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/111) asks why an inline generic call can yield `unknown` in a child expression. [Return-context inference](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L9612-L9659) and [argument inference](https://github.com/microsoft/TypeScript/blob/3e9236361fa97a9e6c685f4833ac457ae2d8c50a/tsc/internal/checker/checker.go#L9702-L9716) are separate inputs. Compare the node, context, resolved signature and result for the inline and extracted calls in the same project, with and without the optional branch. A child expression supplies no property write target. The state of the omitted callback parameter is especially important here.

## Candidate upstream request

**Title**

Check an existing expression against a supplied contextual target in the native checker API

**Suggestion**

Expose a read-only `checker.isExpressionAssignableTo(expression, target)` query in the synchronous and asynchronous native APIs. Given an existing expression and an already resolved write type from the same project and snapshot, would TypeScript accept this expression as the right operand of an assignment to that type at this location? Preserve lexical scope, control-flow narrowing and explicit assertions. Return `true` for compatible expressions and `false` for an established mismatch. Return `undefined` if the checker cannot answer safely, including when an unresolved identifier or duplicate key makes the input erroneous. Explicit `any` should follow ordinary TypeScript rules. The caller remains responsible for establishing a writable member. No language or emit changes are needed.

### Motivation and use cases

A template language service knows the setter parameter for a component property. Its template tag accepts `unknown`, so a valid literal and a typo can produce the same widened source type. The service needs the original expression and its flow context. Tooling for other embedded languages faces the same problem when the host language does not supply the desired contextual type.

For the example above the answers should be `true` and `false` respectively. Today an author can explicitly annotate a local value or use `satisfies Icon[]`. Tooling that knows the target still lacks a way to ask this question about the original expression under the [shared checker contract](../../openspec/specs/lit-template-analysis/spec.md#requirement-direct-expression-analysis-on-the-shared-snapshot).

A temporary in-memory write in a derived snapshot works for a subset of bindings. It also requires exact source mapping, a receiver that can be resolved again, a second program lifetime and protection against interference with other queries. A native query would avoid exposing those details to every client.

The proposed addition affects checker clients only. Existing TypeScript and JavaScript programs, type syntax, emitted JavaScript and runtime behavior are unchanged. Implementation feasibility depends on isolating checker caches and speculative diagnostics.

### Validation for the proposed API

1. Compare results with direct assignments under identical compiler options. Include mutable and readonly targets, inline and named const assertions, wide and narrow spreads, tuples, excess properties, arrays of objects, narrowed locals and asymmetric setters.
2. Query one node against targets A, B and A again, in both cold and previously checked programs. Interleave ordinary type, contextual type, signature and diagnostic requests. Check that results match fresh controls and that callback parameter types, inferred returns and diagnostics remain unchanged.
3. Reject stale or foreign handles. Distinguish an unavailable answer from an incompatible value and from an explicit `any`. Confirm that cancellation and failure leave ordinary queries usable.

### Related upstream issues

An initial issue search in [microsoft/TypeScript](https://github.com/microsoft/TypeScript) found no exact `isExpressionAssignableTo` match. Related searches for `getTypeAtLocation` with `contextual type` and `API`, and `isTypeAssignableTo` with `contextual`, surfaced [#63869](https://github.com/microsoft/TypeScript/issues/63869) and [#48855](https://github.com/microsoft/TypeScript/issues/48855). These searches cannot rule out a differently named proposal. No request was filed.

## Reproduce the source review

Run from the analyzer root with the pinned SDK installed, `rg` and `curl`. The optional declaration check uses the prepared [reference fixture](../../tests/fixtures/reference/).

```sh
sdk=packages/analyzer-core/node_modules/typescript
rg '"version"|"gitHead"' "$sdk/package.json"
rg -n 'declare const html:' tests/fixtures/reference/node_modules/.pnpm/lit-html@3.3.3/node_modules/lit-html/lit-html.d.ts
rg 'getTypeAtLocation|getContextualType|isTypeAssignableTo' "$sdk"/dist/api/{async,sync}/api.d.ts
release=3e9236361fa97a9e6c685f4833ac457ae2d8c50a
later=89f33179f4362995cc4a9d523e49493f52127b31
archive=89d5d5b2849a0db0957065889ca58536fa6d2e4a
raw=https://raw.githubusercontent.com/microsoft
src="$raw/TypeScript/$release/tsc/internal"
curl -fsSL "$src/checker/checker.go" | rg -n 'checkExpressionWithContextualType|checkArrayLiteral|checkExpressionForMutableLocation|getContextualTypeFor|checkAssignmentOperator|inferTypeArguments|resolvedSignature|ContextChecked'
curl -fsSL "$src/checker/exports.go" | rg -n 'GetContextualType|IsTypeAssignableTo'
curl -fsSL "$src/api/session.go" | rg -n 'setupChecker\(ctx context|handle(GetTypeAtLocation|GetContextualType|IsTypeAssignableTo)'
for url in "$raw/typescript-go/$archive/internal" "$src" "$raw/TypeScript/$later/tsc/internal"
do
  curl -fsSL "$url/api/proto.go" | rg -n -A 5 'Method(GetContextualType|IsTypeAssignableTo|GetTypeOfAssignmentPattern|GetStringLiteralType)|type (GetContextualType|IsTypeAssignableTo).*Params struct'
done
```
