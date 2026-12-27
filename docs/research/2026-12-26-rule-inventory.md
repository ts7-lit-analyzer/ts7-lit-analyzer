# Historical and current results on the rule inventory

On the same three saved inputs, the TS7 CLI reported 25 findings across all 24 rules and the legacy CLI reported 16 findings. The difference covers nine additional TS7 sites and three sites where both tools reported a finding under different rule IDs. Adding a fourth file to the selection resolves one classification difference and adds one finding to each report. TS7 also reports one separate coverage issue in both runs.

## Inputs and comparison

The candidate product revision is `41f9dbbeed0bf22344670c57e7a44385433360e2`. The [shared inputs](../../tests/scenarios/rule-inventory.ts) and [host comparison](../../tests/editor/rule-inventory.ts) are available through `94a1d293837ecb4cf66162331ce3d11f2ae14fa1`. The historical product is `lit-analyzer` 2.0.3 with TypeScript 5.2.2. TS7 uses 7.1.0-beta. Both use the same installed Lit 3.3.2 and lit-html 3.3.3 dependencies. The desktop comparison of the two editor extensions was a different experiment. [Editor study](2026-12-22-lit-editor.md)

The probe builds `compilerOptions.plugins` in `tsconfig.json` from a shared profile. The historical CLI reads `ts-lit-plugin` and the current CLI reads `ts7-lit-analyzer`.

```ts
const profile = {
  strict: true,
  rules: {
    'no-legacy-attribute': 'warn',
    'no-missing-element-type-definition': 'warn',
    'no-unknown-event': 'error',
  },
};

const plugins = [
  {name: 'ts-lit-plugin', ...profile},
  {name: 'ts7-lit-analyzer', ...profile},
];
```

The project includes all four files. The first run selects only `declarations.ts`, `imports.ts` and `templates.ts` for reporting. The key difference comes from these two files.

**`imports.ts`**

```ts
import {html} from 'lit';
html`<x-badge></x-badge>`;
```

**`registration.ts`**

<!-- prettier-ignore -->
```ts
import {html} from 'lit';
export class Badge extends HTMLElement {}
customElements.define("x-badge", Badge);
declare global { interface HTMLElementTagNameMap { "x-badge": Badge } }
html`<input .value=${42}>`;
```

TS7 sees `registration.ts` through the project configuration. It warns that `imports.ts` lacks a registration import and leaves the unselected `.value` error out of the report. Legacy builds its program from the selected files and their dependencies, so it reports an unknown tag. Once the probe selects `registration.ts` too, both CLIs report the missing import and the invalid `.value` write.

The probe matches the historical CLI's file, location, level and message against the historical analyzer's diagnostics to recover the rule ID and end offset. It converts zero-based list columns to one-based UTF-16 columns and preserves the original ranges. The comparison pairs the legacy class names `Counter` and `List` with their registration literals and pairs the legacy slot attribute name with the slot value that TS7 marks. These are associations by site. The reports retain their original message text, ranges and severities. The input includes CRLF and an emoji before the first template finding.

| Files selected                                  | Legacy errors / warnings | TS7 errors / warnings | Matching site, rule and level | Changed classification | TS7-only findings | TS7 incomplete |
| ----------------------------------------------- | -----------------------: | --------------------: | ----------------------------: | ---------------------: | ----------------: | -------------: |
| `declarations.ts`, `imports.ts`, `templates.ts` |                    9 / 7 |                16 / 9 |                            13 |                      3 |                 9 |              1 |
| The same three plus `registration.ts`           |                   10 / 7 |                17 / 9 |                            15 |                      2 |                 9 |              1 |

On the three-file selection, the matching sites are the invalid tag `broken`, the missing map entry for `Counter`, and template lines 8, 9, 12, 14, 16, 17, 18, 20, 21, 22 and 24. They cover a property write, a whole nullable attribute value, a Boolean value in an ordinary attribute, a static property binding, directive placement, Polymer syntax, a non-callable listener, accidental text after an expression, an unknown attribute, an unknown event and an unknown slot. With all four files selected, the missing `x-badge` import and the invalid `.value` in `registration.ts` also match.

## Sites with a different rule

| Site                                                | Legacy                                  | TS7                                                          | Why the results differ                                                                                                                                                                                                                                                        |
| --------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `declarations.ts`, `List` registration              | Missing map entry on the class, warning | Missing generic map entry on the registration literal, error | The dedicated rule requires a global map entry to establish the instantiated field types. It replaces the general warning at this site. [Generic registration contract](../parity.md#generic-element-registration)                                                            |
| `templates.ts:15`, `?type`                          | General type-binding error              | Boolean target error                                         | A presence toggle on the text attribute is a distinct check with its own setting. The supplied value is Boolean. [Target regression](../../packages/analyzer-core/src/template/rules/no-invalid-boolean-binding/rule.test.ts)                                                 |
| `imports.ts:2`, `x-badge` with three files selected | Unknown tag, warning                    | Missing import, warning                                      | The TS7 project sees the registration in an unselected file. Neither consumer imports it. Selecting the registration in both tools gives the same missing-import warning. [Import regression](../../packages/analyzer-core/src/template/rules/no-missing-import/rule.test.ts) |

## Nine additional TS7 sites

| Site                                              | Explanation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `declarations.ts:4`, `"bad prop"`                 | A space is invalid in an attribute name. The Lit member visitor in `web-component-analyzer` 2.0.0 obtains reactive options from a static getter or decorators. This sample puts the options in a static field. [Name regression](../../packages/analyzer-core/src/template/rules/no-invalid-attribute-name/rule.test.ts)                                                                                                                                                                                                                                             |
| `declarations.ts:5`, `type: Array` on `value = 0` | The verified number field conflicts with the configured array converter hint. The same legacy discovery limitation applies. The Lit default converter uses JSON parsing for both `Array` and `Object` and does not enforce an array result. The diagnostic checks the declared field and conversion policy. [Converter regression](../../packages/analyzer-core/src/template/rules/no-incompatible-property-type/rule.test.ts)                                                                                                                                       |
| `declarations.ts:10`, `shown`                     | The static options declare internal state on a public field. Lit disables the attribute for state. The TypeScript visibility remains public and TS7 warns on that policy mismatch. The legacy rule requires a property decorator identifier for this check. [Visibility regression](../../packages/analyzer-core/src/template/rules/no-property-visibility-mismatch/rule.test.ts)                                                                                                                                                                                    |
| `templates.ts:10`, mixed nullable `alt`           | Legacy checks nullable values only in single-expression attributes. In Lit 3, nullish input in `alt="Logo ${name}"` contributes empty text and leaves the prefix intact. A whole nullish `alt` commits an empty string. Both tools report that whole-value site. The study also checks the historical message, which incorrectly predicts a literal `null` string for this Lit version. The explicit empty-string fallback is clean in both tools. [Nullable regression](../../packages/analyzer-core/src/template/rules/no-nullable-attribute-binding/rule.test.ts) |
| `templates.ts:13`, `value=${{}}`                  | An ordinary attribute serializes this empty object as text. `ts-simple-type` treats an object without members as `any` for the primitive-kind check. Historical tests do report a nonempty object in the same kind of binding. [TS7 regression](../../packages/analyzer-core/src/template/rules/no-complex-attribute-binding/rule.test.ts), [legacy fixture](../../tests/fixtures/legacy/src/test/rules/no-complex-attribute-binding.test.ts)                                                                                                                        |
| `templates.ts:19`, lone `<section>`               | The source omits a required closing tag. The legacy parser treats an empty node whose end offset matches the opening tag's end as self-closed. Its upstream fixtures still detect other unclosed inputs. [TS7 regression](../../packages/analyzer-core/src/template/rules/no-unclosed-tag/rule.test.ts), [legacy fixture](../../tests/fixtures/legacy/src/test/rules/no-unclosed-tag.test.ts)                                                                                                                                                                        |
| `templates.ts:23`, `.readonly`                    | Lit preserves the spelling of a property write. The DOM property is `readOnly`, and the ordinary HTML attribute is `readonly`. Legacy folds property names when looking them up. TS7 warns about the mismatched property name and separately reports that it cannot establish its binding semantics. [Property regression](../../packages/analyzer-core/src/template/rules/no-unknown-property/rule.test.ts)                                                                                                                                                         |
| `templates.ts:25`, `<circel/>`                    | The legacy parser stops at the SVG element. TS7 checks the SVG child and reports the misspelling. [SVG regression](../../packages/analyzer-core/src/template/rules/no-unknown-tag-name/rule.test.ts)                                                                                                                                                                                                                                                                                                                                                                 |
| `templates.ts:26`, `typo-one`                     | The historical CSS service returns early on a one-line template. TS7 maps the CSS property diagnostic to the original source. [CSS regression](../../packages/analyzer-core/src/template/rules/no-invalid-css/rule.test.ts)                                                                                                                                                                                                                                                                                                                                          |

The relevant historical paths below are relative to the installed `lit-analyzer` package. The separate `web-component-analyzer` and `ts-simple-type` packages are pinned in the same [historical lockfile](../../tests/fixtures/legacy/pnpm-lock.yaml).

- `lib/cli/compile.js` creates the legacy program from the selected paths.
- `lib/rules/no-property-visibility-mismatch.js` requires a decorator identifier. `lib/rules/no-nullable-attribute-binding.js` returns immediately for mixed assignments.
- `lib/analyze/parse/document/text-document/html-document/parse-html-node/parse-html-node.js` defines the self-close heuristic and omits SVG children. `lib/analyze/document-analyzer/css/lit-css-vscode-service.js` skips one-line CSS. `lib/analyze/store/html-store/default-analyzer-html-store.js` folds property lookups.

## What Lit writes to the DOM

Run this module in a browser using a dev server that resolves `lit` to Lit 3.3.2. The first image keeps the text before the interpolation. The second gets an empty attribute. Neither contains the text `"null"`.

```js
import {html, render} from 'lit';

const root = document.createElement('div');
render(html`<img alt="Logo ${null}" /><img alt=${null} />`, root);

const [mixed, whole] = root.querySelectorAll('img');
console.log(mixed.getAttribute('alt')); // "Logo "
console.log(whole.getAttribute('alt')); // ""
```

In the same module, compare the two property spellings. Only the second write changes the native `readOnly` property.

```js
render(html`<input .readonly=${true} /><input .readOnly=${true} />`, root);

const [lowercase, camelCase] = root.querySelectorAll('input');
console.log(lowercase.readonly, lowercase.readOnly); // true false
console.log(camelCase.readOnly); // true
```

The installed sources are `lit-html/development/lit-html.js` (`AttributePart` and `PropertyPart`) and `@lit/reactive-element/development/reactive-element.js` (`defaultConverter` and `createProperty`).

## Reproduce

Use a checkout containing [the probe](2026-12-26-rule-inventory-probes/run.mjs) and record its revision and any local changes. The product sources and inventory inputs used here match `2aad97f`, which predates the probe. If the optional historical fixture is absent, [restore it from the same revision](../parity.md#reproducible-baseline) after checking for local edits. From the repository root with Node 26 and pnpm 12.14.0, build the packages and prepare both fixtures. The historical installation and cache recovery instructions are part of the [test guide](../../tests/README.md#historical-installation).

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm fixtures:reference
pnpm fixtures:legacy
node --import tsx/esm docs/research/2026-12-26-rule-inventory-probes/run.mjs
```

The probe creates a disposable project and asserts both exact vectors, both CLI exit statuses, the selected historical program scope and the separate coverage issue. The existing upstream tests and the independent historical SVG comparison retain their own skips. The nine additional sites include policy diagnostics and cases of missing historical evidence. They give no estimate of defect frequency or full feature parity.
