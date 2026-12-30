# Can conversion prove a readonly Lit write?

**2026-12-30 · [#61](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/61) · Baseline `3753a73`**

No. The same Number option produced three outcomes under Lit. A TypeScript readonly field updated, a getter retained its previous value, and a getter with `noAccessor: true` threw. Only a public write type can settle an assignment check.

## Method

The [fixture](../../tests/readonly-reactive.test.ts) compiles a `ReactiveElement` with TypeScript 7.1.1-rc under Node 26.12.1. It uses strict checking, `experimentalDecorators: true`, `useDefineForClassFields: false`, target ES2022 and NodeNext modules. It checks direct assignments against both the TypeScript source and the resulting declaration package.

Each runtime trial loads the emitted class from the package and uses a fresh connected instance after its initial update. The pinned Lit 3.3.2 uses `@lit/reactive-element` 2.1.2. The Node DOM shim stores attributes. The test explicitly calls the real `attributeChangedCallback` for observed names after setting each attribute. It awaits `updateComplete` and counts calls to `updated`. It does not simulate browser scheduling or execute user code during analysis.

## Results

Values in parentheses count completed updates after the initial one. Inputs are attribute text `"2"` and property number `2`, except for the array and Boolean controls.

| Declaration                                  | TS7 assignment                 | Attribute                         | Property         |
| -------------------------------------------- | ------------------------------ | --------------------------------- | ---------------- |
| `readonly size: number = 0`                  | TS2540                         | 2 (1)                             | 2 (1)            |
| `count = 0`                                  | Accepted                       | 2 (1)                             | 2 (1)            |
| Getter returning 7                           | TS2540                         | 7 (0)                             | 7 (0)            |
| Getter returning 8 with `noAccessor`         | TS2540                         | TypeError, 8 (0)                  | TypeError, 8 (0) |
| String getter, numeric setter, alias `units` | Number accepted, string TS2322 | `total=2` (1)                     | `total=2` (1)    |
| Custom converter doubling its input          | Accepted                       | 4 (1)                             | 2 (1)            |
| `attribute: false`                           | Accepted                       | 0 (0)                             | 2 (1)            |
| Writable `readonly string[]`                 | Readonly tuple accepted        | JSON `["a"]` becomes an array (1) | `["a"]` (1)      |
| Manual Boolean setter with `noAccessor`      | Accepted                       | Empty text sets true (0)          | true (0)         |

## Analyzer decision

- A read-only binding can still have a known name and a navigation target. Direct writes remain `binding-type-unavailable`. Ordinary attributes with no verified write stay `attribute-conversion-unavailable`, including malformed numeric text. The Number converter itself can produce NaN without rejecting text.
- An explicit legacy property decorator on either accessor can supply a mapping. The baseline missed `units="bad"` in source while recognizing the emitted decorator. Inbound declaration checks on static maps also used the getter, incorrectly rejecting Number and accepting String for the example above. A verified setter supplies the checker target for both cases.
- With only the installed declarations, `HTMLElementTagNameMap` still registers the component. The direct error on `.count` survives. Attribute names and conversions need independent evidence. Missing implementation evidence is a static-only control. There is no runtime class to execute in this variant.
- The [CLI and editor fixture](../../tests/scenarios/readonly-bindings.ts) isolates the unrelated count error. Deleting it leaves two incomplete bindings and zero errors. The CLI then exits zero by default and one with `--fail-on-incomplete`. Core tests cover both discovery modes and editor queries. The Extension Development Host test checks publication and clearing separately.

## Reproduce from the repository root

```sh
pnpm perf:setup
pnpm build
LIT_TEST_PREPARED=1 pnpm exec vitest run --config tests/vitest.config.ts --project integration tests/readonly-reactive.test.ts
LIT_TEST_PREPARED=1 pnpm --filter @ts7-lit-analyzer/analyzer-cli test:e2e project.test.ts -t 'unavailable readonly'
```

For live verification, run the [saved-file comparison](../../tests/cli-vscode-parity.test.ts) on a machine with the pinned editor and SDK. The Node observations above make no claim about a browser, a different decorator transform or live editor behavior.
