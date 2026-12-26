# Playground examples

These separately selected examples are not part of the preview application's TypeScript project. After installing the reference workspace and building the repository, inspect the current strict-profile output from the repository root:

```sh
cd tests/fixtures/reference/apps/playground
node ../../../../../packages/analyzer-cli/dist/bin.js --project examples/tsconfig.json --strict --format list --no-color examples/cases.ts
```

`packages/analyzer-cli/e2e/playground.test.ts` asserts the complete output, including incomplete coverage and the UTF-16 slot range after the non-BMP character. Current findings document behavior; they do not establish that all findings are intended policy.

| Example                                                | Focused evidence or open issue                                                                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tuple and Array converter, numeric assignment          | [Panel](tuple-properties.ts) flags only `bad`. In `cases.ts`, the tuple passes and writing `42` fails. See the [comparison](../../../../../../docs/research/2026-12-25-tuple-array-converters.md).                                    |
| Global `Function` listener                             | In [listeners.ts](listeners.ts), only `42` fails. The [comparison](../../../../../../docs/research/2026-12-25-global-function-listeners.md) includes an unsaved editor repair.                                                        |
| Readonly field and native `readOnly` versus `readonly` | `no-unknown-property/rule.test.ts`; [#112](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/112), [#114](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/114). The field currently has incomplete coverage.    |
| Data attribute presence                                | [Data bindings](data-presence.ts) distinguish generic toggles, explicit aliases and ordinary text. See the [DOM and analyzer comparison](../../../../../../docs/research/2026-12-26-data-presence.md).                                |
| Named slot, unknown tag, SVG case and attributes       | `no-unknown-slot/rule.test.ts`, `no-unknown-tag-name/rule.test.ts`, `no-unknown-attribute/rule.test.ts`                                                                                                                               |
| Embedded style, CSS template and `styles.css`          | `packages/analyzer-core/test/css.test.ts`; [#98](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/98). The CLI accepts TypeScript and JavaScript sources, not standalone CSS; `styles.css` is an editor-only manual input. |

To reproduce [#99](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/99), run the same command with `examples/property-options.ts`. Compare the referenced and inline forms. Both should recognize `aka`, reject a number assigned to `.label` and warn about `typo`. The referenced form currently reports incomplete coverage for both attributes. The tests marked `FIXME #99` specify the expected behavior.

Run the command above with [examples/native-attributes.ts](native-attributes.ts) for [#112](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/112). Only `datetim` should have a warning and an incomplete check. Replace `--strict` with `--no-strict` to see the same incomplete check by itself. In VS Code, request completion and hover on `datetime` and `srcset` to inspect the built-in documentation.

Each confirmed regression belongs in a focused unit or integration test at the responsible layer. This example and a representative E2E scenario complement that primary test; they do not replace it. The list above links unresolved policy to its issue rather than asserting the desired outcome has already shipped.

## Conditional child coverage

Run the command above with [conditional.ts](conditional.ts). The inline and extracted forms of `when` both pass, including with `--fail-on-incomplete`. Select [conditional-unknown.ts](conditional-unknown.ts) to see one incomplete check on the call with an unknown fallback. Both profiles exit 0 by default and 1 with `--fail-on-incomplete`. See [the checker study](../../../../../../docs/research/2026-12-26-inline-generic-inference.md) and [the eager and lazy regressions](../../../../../conditional-children.test.ts).

## Rendering helpers

Select [rendering.ts](rendering.ts) for the four direct Lit helpers and an array control. Both profiles exit 0 with or without `--fail-on-incomplete`. In [rendering-unknown.ts](rendering-unknown.ts) the mapper and promise return unknown values. Expect two incomplete checks, zero errors and exit 1 only with `--fail-on-incomplete`. In the first file, change `Promise.resolve(view)` to `Promise.resolve(view as unknown)` and back to see coverage change in the editor. See the [runtime and checker study](../../../../../../docs/research/2026-12-26-rendering-helpers.md).

## Property writes and coverage

Open [bindings.ts](bindings.ts) under the shared strict project. Run the command above with `examples/bindings.ts`. The [CLI tests](../../../../../../packages/analyzer-cli/e2e/playground.test.ts) check the exact ranges. The [editor driver](../../../../../editor/shared-card-driver.ts) compares all saved diagnostics against the CLI and requests a hover on the first quantity binding. Use the same command with `examples/directives.ts` to inspect coverage separately.

To check [inline property literals](../../../../../../docs/architecture.md#contextual-property-writes), change `'back'` to `'typo'` in the final `<my-header>` binding. Expect a new error on `leftIcons`. Restore `'back'`, then narrow the class field to `'search'[]`. The same property name should be marked again. The earlier `<shop-navigation>` typo stays marked throughout.

| Example                             | Current observation                                                                                                     | Desired behavior and focused evidence                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation icons                    | The typed array and inline `['back']` pass. The typo fails on `leftIcons`.                                              | Accept the valid literal and reject the typo ([#105](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/105), [binding rule](../../../../../../packages/analyzer-core/src/template/rules/no-incompatible-type-binding/rule.test.ts)).                                                                                                                            |
| Product quantity                    | String and number writes pass. A Boolean fails against `string \| number`. Hover only shows `number`.                   | Show the write type ([#100](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/100), [accessor checks](../../../../../template-analysis-integration.test.ts)).                                                                                                                                                                                                   |
| Product list                        | The registered default is `string`. Names pass for the array, callback and auto-accessor. All three number writes fail. | Change the default to `number` and the failures move to the names. The [editor driver](../../../../../editor/shared-card-driver.ts) checks both directions against the CLI. [Assignment tests](../../../../../generic-property-writes.test.ts) compare inherited fields and callbacks with TS7 ([#107](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/107)). |
| [Directive evidence](directives.ts) | The concrete directive passes. Two element expressions and one child produce coverage entries and no diagnostics.       | Preserve source locations and avoid parser names ([#109](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/109), [template checks](../../../../../template-analysis-integration.test.ts)). Compare Output with the CLI coverage section ([#106](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/106)).                                              |

These counts describe the current analyzer. Update the focused expectations and the product checks together when fixing a linked issue.
