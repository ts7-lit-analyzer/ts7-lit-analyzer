# How ts7-lit-analyzer compares with lit-analyzer

## Summary

TS7 supports everyday Lit checks in the CLI and VS Code. **Full parity with the legacy tools remains unverified.** Start with [migration decisions](#what-to-change-when-migrating) and [coverage limits](#ts7-coverage-limits). The [feature matrix](#feature-matrix), [rule matrix](#rule-matrix) and [optional historical checks](#reproducible-baseline) document the evidence.

### What works

The TS7 CLI and VS Code extension share 24 rules. The [saved rule inventory][rule-inventory] checks all 23 legacy IDs and the [generic registration rule](#generic-element-registration) through core, the built CLI and VS Code Problems. VS Code also provides highlighting, completion, hover and Go to Definition.

### Where TS7 did better

In templates that use Material Web, the TS7 CLI caught all 696 injected binding errors. The legacy CLI caught 563. Inside the library itself, both caught 143 of 166. On a Material Web button, both VS Code extensions flagged a number passed to `.href`. Only TS7 flagged it on `.value`.

### What's missing

The [markup Quick Fix provider](../packages/vscode-extension/MARKETPLACE.md#apply-a-quick-fix) targets individual findings. A current missing-import warning offers a Quick Fix when the extension can verify a unique registration import. Dynamic tag names, custom converters and unknown directive results can leave checks incomplete.

[Release verification](release-verification.md) lists the evidence, how to try and restore either tool, and the remaining project-reference and release prerequisites.

### Out of scope

We have no plans to support JavaScript-first projects or run the analyzer in a browser. In TypeScript projects, the analyzer already inspects JavaScript in installed dependencies to recover attribute names and aliases that `.d.ts` files may omit.

We may extend support beyond Lit to other frameworks in the future.

### What to change when migrating

- In VS Code, [select TypeScript 7.1.1-rc or newer](../packages/vscode-extension/MARKETPLACE.md#enable-template-checks). The SDK versions in the rename and formatting comparisons below describe the original test runs.
- [Move your CLI configuration](cli-migration.md) and check which project and files the command selects. Use `--show-incomplete` to see checks the analyzer could not finish.
- Review [nullable URL segments](#nullable-attribute-values) and [Boolean bindings](#boolean-attribute-targets) before suppressing new diagnostics. For a registered generic class, [declare the tag's concrete type](#generic-element-registration).
- [Import the module that registers each element](#registration-imports). If a referenced project loses its emitted declarations, rebuild it and recheck the consuming project. [Editor recovery is still open in #77](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/77).

## Choosing a VS Code extension

Use lit-plugin for the classic TypeScript service. The TS7 extension uses TypeScript Native Preview.[^setup] It can import a registration when you accept an opening tag. This works with diagnostics disabled. Undo removes the import separately.

**Local components.** In the [counter example](../packages/vscode-extension/MARKETPLACE.md#try-a-binding), both extensions suggested `.count`, showed its `number` type on hover and jumped to the field with **F12**. Both flagged the string and cleared the error after this edit, before saving.

```diff
-html`<counter-element .count=${'bad'}></counter-element>`;
+html`<counter-element .count=${2}></counter-element>`;
```

**Installed components.** The comparison covers two string properties on the same Material Web button. The button inherits `.value` from a form submission mixin.[^editor]

```ts
import {html} from 'lit';
import '@material/web/button/filled-button.js';

const itemId = 42;

html`<md-filled-button .href=${itemId}></md-filled-button>`;
html`<md-filled-button .value=${itemId}></md-filled-button>`;
html`<md-filled-button .value=${String(itemId)}></md-filled-button>`;
```

| Action                                  | lit-plugin 1.4.3       | TS7 extension                               |
| --------------------------------------- | ---------------------- | ------------------------------------------- |
| Pass a numeric ID to `.href`            | Reports a type error   | Reports a type error                        |
| Pass the same ID to `.value`            | No diagnostic          | Reports that `value` expects a string       |
| Convert the ID to a string for `.value` | No diagnostic          | No diagnostic                               |
| Type `.va`                              | No matching suggestion | Suggests `.value`                           |
| Hover over `.value`                     | No hover information   | Shows `string` and the property description |
| Press **F12** on `.value`               | No definition found    | Opens the inherited declaration             |

The comparison used lit-plugin with the classic TypeScript service and no Native Preview installed. Outside the template, both TypeScript services flagged `button.value = itemId` and found the same declaration.

**Completion speed.** TS7 had a lower median response time in all 19 measured editing scenarios. Timing stopped when the extension returned suggestions, before VS Code displayed them.[^speed]

## CLI results on Material Web

Both CLIs used their default settings on Material Web 2.5.0.[^material]

| Test                                             | `lit-analyzer` 2.0.3 |     TS7 |
| ------------------------------------------------ | -------------------: | ------: |
| Errors caught in templates that use Material Web |              563/696 | 696/696 |
| Errors caught inside Material Web                |              143/166 | 143/166 |
| Errors reported on 696 valid bindings            |                    0 |       0 |

TS7 caught more property binding errors and flagged mistakes on Boolean attributes with hyphenated names. Inside the library, both CLIs missed the same 23 errors on tags with dynamic names.

In a separate strict run on the [219 restored production files](research/2026-12-13-material-cli-coverage.md#reproduce), the HTML lookup in `2cfd3f1` reported 27 unknown tags. SVG-aware lookup cleared all 27 warnings, covering 10 `svg`, 6 `path`, 5 `circle`, 3 `rect`, 2 `polygon` and 1 `mask`. The 18 warnings about `for` on Material components remain. After [preparing the production files](research/2026-12-13-material-cli-coverage.md#reproduce), run this from the repository root.

```sh
cli="$PWD/packages/analyzer-cli/dist/bin.js"
cd docs/research/2026-12-13-material-cli-coverage-probes/.test-projects/production
node "$cli" --strict --format list src
```

The strict run exits 1. The warnings split evenly between `md-focus-ring` and `md-ripple`. The three errors come from two CSS compatibility checks and the `dialog.returnValue` binding.

```text
Checked 219 files. 3 errors. 18 warnings.
```

## Verified fixes for reported legacy CLI cases

We reproduced the following symptoms with the [published `lit-analyzer@2.0.3`](https://www.npmjs.com/package/lit-analyzer/v/2.0.3) and checked the same inputs with a local build of `@ts7-lit-analyzer/analyzer-cli` 1.0.0-alpha.2 ([`99ce3b6`](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/commit/99ce3b60f908dbf5b203c5c2da6a8c3f01bb0e45)). The [reproduction and controls](research/2026-12-29-published-legacy-issues.md) cover the CLI only. Each link below identifies the original report. The results apply to the cases shown, regardless of the issue's status upstream.

| Original reports                                                                                                                                                                                                                       | Legacy behavior                                                                                                                    | TS7 result                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [#381](https://github.com/runem/lit-analyzer/issues/381), [#356](https://github.com/runem/lit-analyzer/issues/356)                                                                                                                     | Rejects `string[]` for `Iterable<string> \| undefined` and a named intersection `A & B` for an optional property of the same type. | Accepts both. Still rejects a numeric array and an object missing a required field.                                                              |
| [#349](https://github.com/runem/lit-analyzer/issues/349), [#350](https://github.com/runem/lit-analyzer/issues/350)                                                                                                                     | Treats a converter factory call as the default converter and misses function and record fields using default String conversion.    | Accepts the factory declaration and flags both incompatible defaults. Custom converter inputs can still be incomplete.                           |
| [#253](https://github.com/runem/lit-analyzer/issues/253), [#251](https://github.com/runem/lit-analyzer/issues/251), [#316](https://github.com/runem/lit-analyzer/issues/316)                                                           | Rejects `ifDefined(stringOrNull)`, a string property with a `noChange` branch and `aria-current` with a `nothing` branch.          | Accepts these three cases and still rejects a number in the string property.                                                                     |
| [#286](https://github.com/runem/lit-analyzer/issues/286), [#145](https://github.com/runem/lit-analyzer/issues/145)                                                                                                                     | Reports `close` and `cancel` on a dialog and `transitionend` on a section as unknown.                                              | Accepts all three and reports misspellings with `no-unknown-event` enabled.                                                                      |
| [#386](https://github.com/runem/lit-analyzer/issues/386), [#283](https://github.com/runem/lit-analyzer/issues/283)                                                                                                                     | Reports a missing end tag for a standalone `colgroup` with whitespace around an interpolation and for `<p> <div></div></p>`.       | Removes the false closing-tag diagnostic. This check does not validate HTML nesting.                                                             |
| [#315](https://github.com/runem/lit-analyzer/issues/315), [#362](https://github.com/runem/lit-analyzer/issues/362), [#374](https://github.com/runem/lit-analyzer/issues/374), [#323](https://github.com/runem/lit-analyzer/issues/323) | Rejects relative selectors in `:has()` and warns on `@container`.                                                                  | Accepts `>`, `+` and `~` inside `:has()` and the tested container query.                                                                         |
| [#326](https://github.com/runem/lit-analyzer/issues/326), [#365](https://github.com/runem/lit-analyzer/issues/365), [#146](https://github.com/runem/lit-analyzer/issues/146), [#397](https://github.com/runem/lit-analyzer/issues/397) | Warns about four unknown CSS properties.                                                                                           | Recognizes `color-scheme`, `text-wrap`, `content-visibility` and `anchor-name`.                                                                  |
| [#259](https://github.com/runem/lit-analyzer/issues/259), [#284](https://github.com/runem/lit-analyzer/issues/284), [#132](https://github.com/runem/lit-analyzer/issues/132)                                                           | Reports CSS syntax errors inside a template's `<style>` block.                                                                     | Parses the tested `@media`, `@keyframes` and `@import` rules and still flags an unknown property.                                                |
| [#370](https://github.com/runem/lit-analyzer/issues/370)                                                                                                                                                                               | Misses a misspelled child of an inline `svg` in a Lit HTML template.                                                               | Warns about `<circel>` with `no-unknown-tag-name` in strict mode.                                                                                |
| [#156](https://github.com/runem/lit-analyzer/issues/156)                                                                                                                                                                               | Loses inherited plugin settings when run from a subdirectory with a relative `extends`.                                            | Applies the inherited rule from both directories in the [subdirectory check](research/2026-12-29-published-legacy-issues.md#inherited-settings). |

## Where behavior differs

### Nullable attribute values

A missing account ID can turn a link to one account into a link to the entire account list. With TypeScript strict null checks enabled, try these expressions in a Lit project.

```ts
import {html, nothing} from 'lit';

declare const id: string | undefined;

html`<a href=${id}>Account</a>`; // Both CLIs report a nullable value
html`<a href="/accounts/${id}">Account</a>`; // Only TS7 reports it
```

When `id` is undefined, Lit writes empty text for the expression. The first link gets an empty `href`. The second keeps `/accounts/`. Choose what the link should do when the ID is missing.

```ts
html`<a href="/accounts/${id ?? ''}">Accounts</a>`; // Keep the list URL
html`<a href="/accounts/${id ?? nothing}">Account</a>`; // Remove href
```

**TL;DR** — The [legacy rule][legacy-nullable] checks a nullable expression that supplies the whole attribute. [TS7 also checks expressions mixed with text](../packages/analyzer-core/src/template/rules/no-nullable-attribute-binding/rule.test.ts). Lit [removes the entire attribute](https://lit.dev/docs/templates/expressions/#removing-attribute) if any part evaluates to `nothing`.

### Boolean attribute targets

In `<input ?type=${flag}>`, a Boolean flag toggles whether `type` exists. The input needs a type name such as `email`. Legacy reports a general type mismatch. TS7 reports `no-invalid-boolean-binding` because the attribute itself is the wrong target, even when the value is Boolean.

**TL;DR** — [Use a presence binding](../packages/analyzer-core/src/template/rules/no-invalid-boolean-binding/rule.test.ts) for `?disabled=${flag}` and a string for `type=${flag ? 'email' : 'text'}`. Review the rule ID if you previously changed the severity of type mismatches.[^boolean]

### Registration imports

Suppose `other.js` calls `customElements.define('x-other', Other)`. The legacy editor can offer an import fix for `<x-other></x-other>`. In strict mode TS7 warns when it finds the registration but cannot trace a static runtime import to it. An explicit `import type` disappears during compilation. The [import comparison](./research/2026-12-31-import-evidence.md) covers named imports used as types and dynamic imports.

External dependency suggestions can be available before import. With the tag rules enabled, external manifest or type evidence alone leaves an otherwise unknown tag subject to `no-unknown-tag-name`. A supported runtime registration can instead produce `no-missing-import` when the static graph proves absence. Both rules remain off by default.

**TL;DR** — Use the Quick Fix for a confirmed, unique registration. Otherwise add `import './other.js'` manually. [The import tests](../packages/analyzer-core/src/template/rules/no-missing-import/rule.test.ts) show direct and indirect paths. A separate bootstrap or a dynamic import may run outside the paths the checker can follow.

### Bindings and templates

| Scenario                                                                     | Legacy                                                                                                                                                                                                                                               | TS7                                                                                                     |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Assign a value to a property                                                 | Compares simplified types with `ts-simple-type`.                                                                                                                                                                                                     | Asks the TypeScript checker whether the value is assignable to the property in the same project.        |
| Import `html` under another name                                             | Checks the tag only if its spelling matches a configured name.                                                                                                                                                                                       | Follows the Lit import through aliases, namespaces and re-exports.                                      |
| Misspell a tag inside inline SVG                                             | The [legacy parser](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/parse/document/text-document/html-document/parse-html-node/parse-html-node.ts#L62) skips SVG children. | Strict checks report the name in inline SVG and Lit `svg` fragments.                                    |
| Import `repeat` as `each`                                                    | Looks for the name `repeat` and misses the alias.                                                                                                                                                                                                    | Recognizes `each` as `repeat` and checks where you use it.                                              |
| Render inline `when` with a single template callback                         | [Version 2.0.3](research/2026-12-26-inline-generic-inference.md) reports no problems. Its CLI cannot establish complete coverage.                                                                                                                    | Checks the proven callback and omitted branch. Unknown results of custom helpers remain incomplete.     |
| Use `nothing` to remove an attribute                                         | Reported a type error for `aria-disabled` on a Material Web button.                                                                                                                                                                                  | Treats `nothing` as attribute removal. In a property binding it checks a write of `undefined`.          |
| Toggle a text attribute with `<input ?type=${flag}>` where `flag` is Boolean | Reports `no-incompatible-type-binding`. Turning off `no-invalid-boolean-binding` has no effect.                                                                                                                                                      | Reports `no-invalid-boolean-binding`. You can disable the target check separately from the value check. |

### Namespace imports and re-exports

The analyzer [verifies the export](architecture.md#verifying-lit-exports) for tags and directives through named imports and namespace re-exports.

```ts
// barrel.ts
export * as lit from 'lit';
export * as input from 'lit/directives/live.js';
```

```ts
// view.ts
import * as d from './barrel.js';

d.lit.html`<input .value=${d.input.live(42)} />`; // Invalid number
d.lit.svg`<circle />`; // SVG fragment
d.lit.css`div { invalid-color: red; }`; // Unknown CSS property

const tags = d.lit;
const inputs = await import('lit/directives/live.js');
tags.html`<input .value=${inputs.live(42)} />`; // Invalid number

declare const other: typeof d;
other.lit.html`<input .value=${42} />`; // No automatic Lit analysis
```

**TL;DR** — Legacy recognizes configured tag spellings. TS7 [checks where the tag came from](../tests/rendering-helpers.test.ts). For an unrecognized wrapper, add an explicit `htmlTemplateTags` entry for `other.lit.html`.

### Directive placement and call signatures

TypeScript checks the number and types of arguments. The [placement rule](../packages/analyzer-core/src/template/rules/no-invalid-directive-binding/rule.ts) checks where Lit receives the directive. Both analyzers check the type written through `live`.

```ts
import {html} from 'lit';
import {asyncReplace} from 'lit/directives/async-replace.js';
import {cache} from 'lit/directives/cache.js';
import {live} from 'lit/directives/live.js';
import {ref} from 'lit/directives/ref.js';
import {unsafeHTML} from 'lit/directives/unsafe-html.js';

declare const messages: AsyncIterable<string>;

html`<div ${ref()}>${cache('Hello')}</div>`; // Valid
html`<div title=${cache('Hello')}></div>`; // Invalid placement
html`<div title=${asyncReplace(messages)}></div>`; // Valid position, incomplete coverage
html`<input .value=${live(42)} />`; // Number written to a string property
html`<input type="number" .valueAsNumber=${live(42)} />`; // Valid
html`<div>${unsafeHTML(42)}</div>`; // TypeScript rejects the argument
```

The [legacy rule](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/rules/no-invalid-directive-binding.ts#L89-L101) rejects both directives in `title`. Lit restricts [`cache`](https://lit.dev/docs/templates/directives/#cache) to children and allows [`asyncReplace`](https://lit.dev/docs/templates/directives/#asyncreplace) in attributes. TS7 reports `unsupported-lit-binding-value` for the stream because it cannot yet check the values written asynchronously.

**TL;DR** — Keep `cache` in child content. For `asyncReplace`, review the emitted values when TS7 [reports an incomplete check](../tests/rendering-helpers.test.ts).

### Rendering helpers in child parts

Both CLIs check property bindings inside a template returned by `repeat`. **TS7 also checks what the callback returns.** In the first example, only TS7 caught the misplaced `ref`.

A _child part_ is a slot for content between tags. Returning `ref(r)` directly puts it inside the `div` as content. The directive needs an element to reference. Put it in the opening tag of the element you want to capture.

```ts
import {html} from 'lit';
import {createRef, ref} from 'lit/directives/ref.js';
import {repeat} from 'lit/directives/repeat.js';

const r = createRef();
const key = (n: number) => n;
declare const result: unknown;

html`<div>${repeat([1], () => ref(r))}</div>`;
html`<div>${repeat([1], (n) => html`<span ${ref(r)}>${n}</span>`)}</div>`;
html`<div>${repeat([1], (n) => html`<input .value=${n} />`)}</div>`;
html`<div>${repeat([1], key, () => result)}</div>`;
```

| What the callback returns                     | Legacy CLI 2.0.3 (strict) | TS7 CLI (strict)                             |
| --------------------------------------------- | ------------------------- | -------------------------------------------- |
| `ref(r)` as child content                     | No finding                | Error, `no-invalid-directive-binding`        |
| A `span` with `ref(r)` on its opening tag     | No finding                | No finding                                   |
| An `input` with a number assigned to `.value` | Type error                | Type error, `no-incompatible-type-binding`   |
| A value typed as `unknown`                    | No finding                | Incomplete check, `binding-type-unavailable` |

For the third example, use `.value=${String(n)}`. Both CLIs also caught this mistake in templates returned by `when`, Lit's `map` and `Array.map`.

**An incomplete check means TS7 could not verify the value.** The last example alone produces zero errors. Legacy has no equivalent coverage report. To see the difference, save the snippet as `render.ts` in a Lit project with a `tsconfig.json` and keep only the last `html` expression.

```sh
pnpm exec ts7-lit-analyzer --strict --show-incomplete render.ts # Exit 0
pnpm exec ts7-lit-analyzer --strict --show-incomplete --fail-on-incomplete render.ts # Exit 1
```

With [`repeat(items, key, render)`](../tests/rendering-helpers.test.ts), the key identifies the row. Only `render` supplies content. If the third argument can be `undefined`, Lit may use the second argument as the renderer, so TS7 checks both possibilities. With `strictNullChecks` off, an inline arrow or a constant initialized with one can establish that the third argument is a function.

Unknown callback results also leave checks incomplete for [`when`](../tests/conditional-children.test.ts), Lit's `map` and `Array.map`. The [rendering examples](../tests/fixtures/reference/apps/playground/examples/rendering.ts) and [unknown results](../tests/fixtures/reference/apps/playground/examples/rendering-unknown.ts) show which `map`, `cache`, `keyed` and `until` cases pass [the coverage check](research/2026-12-26-rendering-helpers.md).

**TL;DR** — Check what each [renderer returns](../tests/rendering-helpers.test.ts). Place `ref` on the element and inspect incomplete results before relying on a clean run.

### Values returned through guard

With Lit 3.3.2 and strict checking, both CLIs reject the numeric property write below. The [TS7 checks](../tests/guard-outcomes.test.ts) preserve the direct `noChange` sentinel even when inference widens it to `symbol`. Legacy 2.0.3 reports a symbol assignment on the second line and misses the misplaced `ref` on the third.

```ts
import {html, noChange} from 'lit';
import {guard} from 'lit/directives/guard.js';
import {ref} from 'lit/directives/ref.js';

html`<input .value=${guard([], () => 1)} />`;
html`<input .value=${guard([], () => noChange)} />`;
html`<div>${guard([], () => ref())}</div>`;
```

The [built CLI](../packages/analyzer-cli/e2e/project.test.ts) still reports incomplete coverage for opaque directives and uncertain returns. With the earlier non-generic `lit-html` declaration, the analyzer needs a direct synchronous arrow to establish the result. It never interprets the dependency list as rendered content.

### Installed element directives

An async directive can call `setValue(x)` on its current part. A property part writes to the property named in the template. An element part resolves directives without assigning an ordinary value to the element.

```ts
import {html, nothing} from 'lit';
import {watch} from 'marks/one';

declare const enabled: boolean;
html`<div ${enabled ? watch() : nothing}></div>`;
html`<input .checked=${watch()} />`;
```

In the [installed fixture](../tests/scenarios/installed-factory.ts), the factory's inline `DirectiveResult` import is missing. The checked declaration and the installed JavaScript independently identify the same Lit class, a constructor guard that requires an element part, and an `update` that returns Lit's `noChange`. The [element check](../tests/installed-element-directives.test.ts) can therefore finish even though the unresolved dependency remains visible to discovery and TypeScript.

This evidence covers the initial element binding only. The property binding remains incomplete. An unknown update, an ambiguous export or an unverifiable implementation also leaves incomplete coverage. A numeric alternative such as `enabled ? watch() : 42` still gets a type diagnostic.

### Generic data attributes

Use `?data-loading` to toggle the CSS selector `[data-loading]`. Use `data-loading` to store text.

```ts
import {html} from 'lit';

declare const busy: boolean;

html`<div ?data-loading=${busy}></div>`; // Present only when busy
html`<div data-loading=${String(busy)}></div>`; // Always present

html`<div ?data-loading=${'false'}></div>`; // Rejected because 'false' is a truthy string
html`<div data-loading=${busy}></div>`; // Rejected because the value is a boolean
```

Legacy accepts all four expressions. TS7 accepts `boolean | null | undefined` for a generic presence binding on a resolved HTML, custom or SVG element. A declared alias or a configured HTML attribute keeps its own semantics. [Browser and CLI comparison](research/2026-12-26-data-presence.md)

**TL;DR** — Use [Boolean presence](../tests/fixtures/reference/apps/playground/examples/data-presence.ts) for a toggle. Convert values to text for a stored data attribute.

### Component discovery

| Scenario                                                                        | Legacy                                                        | TS7                                                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A dependency declares a property in a `.d.ts` file                              | Can also expose the property name as an attribute by default. | Requires evidence of an attribute mapping. It can recover aliases from JavaScript or a Custom Elements Manifest.     |
| A component uses `@property(options)` with `const options = {attribute: 'aka'}` | Recognizes `aka` and warns about `typo` in both forms.        | Recognizes `aka`, warns about `typo` and checks the declared property type as for inline options.[^property-options] |

[Inherited attributes in installed components](component-registry.md#inherited-attributes-through-a-local-mixin) are covered by [#60](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/60) within the [discovery work in #11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11). The [strict CLI case](../packages/analyzer-cli/e2e/declarations.test.ts) checks that the direct and mixed subclasses accept `name` and `?is-ready` and reject the same invalid `.ready` write. The [inheritance tests](../packages/cem-analyzer/test/metadata-inheritance.test.ts) cover linked and copied packages.

**TL;DR** — When `.d.ts` declares a property such as `ready`, bind `.ready` directly or ship evidence of its attribute alias. [Declaration recovery](../tests/declaration-metadata.test.ts) needs that evidence to recognize `?is-ready`. Emitting standalone mixin declarations remains [separate work](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/21).

### VS Code and styles

| Scenario                                                   | Legacy                                                             | TS7                                                                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| A custom element needs an import                           | Offers a quick fix to import the registration module.              | Imports eligible tags on acceptance and offers a Quick Fix for confirmed registrations.                                  |
| Complete an attribute value from a union or enum           | Converts literal choices to strings.                               | Suggests only values that survive conversion. It omits `false` for Boolean attributes because their presence means true. |
| A CSS error starts on the first or last line of a template | Skips the error. This excludes every error in a one-line template. | Reports the error if it can locate it in the static text of the template.                                                |

## CLI compatibility

| Task                                   | Legacy CLI                                                 | TS7 CLI                                                             |
| -------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------- |
| Run without paths                      | Searches `src/**/*.{js,jsx,ts,tsx}`.                       | Scans the current directory recursively.                            |
| Select a project                       | Can fall back to default compiler options.                 | Requires a tsconfig. Use `--project` to select a file or directory. |
| Disable color                          | `--noColor`                                                | `--no-color`                                                        |
| Locate a finding                       | List columns start at zero. Markdown columns start at one. | All formats use one-based UTF-16 columns with exclusive ends.       |
| Pass an unmatched glob                 | Returned 0 in the pinned fixture.                          | Exits 2 for invalid input or execution failures.                    |
| Enforce a warning limit with `--quiet` | Filters warnings before counting them.                     | Hides details and counts warnings toward the limit.                 |

Both commands support `code`, `list` and `markdown`. In the counter fixture, both exit 1 and point to `count`. Legacy list output starts at `6:3`. TS7 reports `6:4–6:9`.[^cli]

### Command migration evidence

Use the migration guide to update project settings, flags and CI scripts.[^migration] The CLI and editor now reject eight Boolean rule switches. [Migrate them to explicit rule levels](cli-migration.md#replace-retired-rule-switches) before sharing the project configuration.

| Scenario                                                                                     | Legacy CLI                                                                        | TS7 CLI                                                                                                                    |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Read project settings                                                                        | Uses the `ts-lit-plugin` entry in `compilerOptions.plugins`.                      | Uses `ts7-lit-analyzer`. The editor shares the rules and template tags. Only the CLI reads `disable` and `customHtmlData`. |
| Resolve a relative `extends` path from a nested directory                                    | Can lose the base configuration by resolving the path from the working directory. | Resolves the path from the declaring file. A child's explicit plugin list replaces the inherited list.                     |
| Check `@Ready` when custom HTML data declares only `ready` and the unknown-event check is on | Lowercases event names and accepts both spellings.                                | Reports `@Ready` because DOM event names are case-sensitive.                                                               |
| Check a custom attribute that allows only `dark`                                             | Accepts `dark` and rejects `Dark`.                                                | Accepts `dark` and rejects `Dark`.                                                                                         |

Both CLIs merge global and tag-local choices. In TS7, use `--fail-on-incomplete` to reject incomplete checks even when the warning limit allows the reported warnings.

## Feature matrix

**Partially verified** covers the named cases. **Upstream reference** means the legacy source or tests document the feature. **Pending** marks a missing legacy comparison. The TS7 evidence covers the linked inputs and their documented limits.

| Capability                                    | Legacy evidence                                                                                                                                            | TS7 support and evidence                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project and file selection                    | [Three versus four saved files][historical-inventory] in the legacy CLI. General selection parity remains pending.                                         | [Project controls](../packages/analyzer-cli/e2e/project.test.ts) cover one configured project per run, files, directories and globs.                                                                                                                                                                                                                         |
| CLI reports and exit codes                    | [List output and exit status][historical-cli] on pinned cases.                                                                                             | [CLI controls](../packages/analyzer-cli/e2e/project.test.ts) cover three formats, one-based UTF-16 ranges, coverage and statuses 0, 1 and 2.                                                                                                                                                                                                                 |
| Rule levels and suppression                   | [Pinned CLI configuration controls][historical-cli] and the rule tests below.                                                                              | [Saved rule inventory][rule-inventory] across three hosts, with [core profile and suppression controls](../tests/lit-rules.test.ts).                                                                                                                                                                                                                         |
| Settings and schema                           | [Migration examples](#command-migration-evidence) for the historical CLI key and switches.                                                                 | [Editor project controls](../tests/editor/editor-driver.ts) check inheritance, replacement, invalid profiles and repair. [Installed schema tests][installed-editor] cover suggestions and local validation. Scheduling and logging use editor settings.                                                                                                      |
| Lit template recognition                      | Upstream [parser reference][legacy-parser].                                                                                                                | [Template document tests](../tests/template-documents-integration.test.ts) cover Lit imports, configured tags and supported static names.                                                                                                                                                                                                                    |
| Inline and tagged SVG                         | [Legacy parser][legacy-parser] skips inline SVG children.                                                                                                  | [SVG template tests](../tests/template-documents-integration.test.ts) cover namespaces, ranges, completions, hover and declaration links.                                                                                                                                                                                                                    |
| HTML, SVG and CSS highlighting                | Upstream [extension grammar][legacy-grammars]. A whole-editor visual comparison remains pending.                                                           | [Installed token checks][installed-editor] cover TS, TSX, JS and JSX. The [candidate smoke](release-verification.md#evidence-for-the-assessment) observes HTML, SVG and CSS in a displayed TypeScript editor.                                                                                                                                                |
| Source ranges and edits                       | Historical [CLI coordinates](#cli-compatibility). A general edit comparison remains pending.                                                               | [Template projection tests](../tests/template-documents-integration.test.ts) map UTF-16 ranges and edits. The [three-host inventory][rule-inventory] includes CRLF and a non-BMP character.                                                                                                                                                                  |
| Standard and Lit component discovery          | Upstream [indexing][legacy-index] and dependency references.                                                                                               | [Registry integration](../tests/registry-integration.test.ts) exercises Lit components and vanilla custom elements.                                                                                                                                                                                                                                          |
| Property and attribute bindings               | Partially verified on [local and installed properties](#choosing-a-vs-code-extension) and the [saved CLI sample][historical-inventory].                    | [Binding rules](../tests/lit-rules.test.ts) check writes and proven conversions. Unknown converters and targets can leave coverage incomplete.                                                                                                                                                                                                               |
| Boolean, event, content and element bindings  | [Named rule cases][historical-inventory] and the pinned fixtures.                                                                                          | [Binding rules](../tests/lit-rules.test.ts) cover Boolean targets and values, listener callability, children and element parts.                                                                                                                                                                                                                              |
| Directives                                    | Partially verified for [invalid placements][historical-inventory].                                                                                         | [Binding rules](../tests/lit-rules.test.ts) and [rendering helpers](#rendering-helpers-in-child-parts) cover placement and selected results. Direct `repeat` calls use the item renderer. Unknown results remain incomplete.                                                                                                                                 |
| Declaration files and JavaScript dependencies | Partially verified on [Material Web](#cli-results-on-material-web) and in [legacy discovery source](research/2026-12-17-declaration-metadata-recovery.md). | [Declaration tests](../tests/declaration-bindings.test.ts) exercise declarations, JSDoc and JavaScript implementations.                                                                                                                                                                                                                                      |
| Custom Elements Manifests                     | Pending, no upstream fixture.                                                                                                                              | [Six saved manifest states][manifest-states] match CLI and editor diagnostics and coverage. [Startup hints](../openspec/specs/vscode-lit-analysis/spec.md#requirement-initial-manifest-documentation) supply names and prose only. A [verified manifest-only alias](release-verification.md#evidence-for-the-assessment) can still lack conversion evidence. |
| CSS, SCSS and colors                          | [One-line diagnostic control][historical-inventory] and upstream [CSS service][legacy-css]. Interactive CSS and color comparisons remain pending.          | [Editor providers][editor-providers] check embedded diagnostics, CSS/SCSS intelligence, colors and replacement edits in the same host as TypeScript providers.                                                                                                                                                                                               |
| Completion, hover and definition              | Partially verified on [local and installed components](#choosing-a-vs-code-extension).                                                                     | [Markup editing][markup-editor] checks insertion and recovery. [Editor providers][editor-providers] check markup and embedded styles. Displayed suggestions are also covered by the [candidate smoke](release-verification.md#evidence-for-the-assessment).                                                                                                  |
| Analyze Active File                           | Upstream reference for a terminal command.[^active-file]                                                                                                   | Reports current Lit errors, warnings and coverage gaps for one file. Verified in the [installed VSIX][installed-editor].                                                                                                                                                                                                                                     |
| Diagnostics and quick fixes                   | Partially verified for missing imports. The [historical nullable rule][legacy-nullable] also offers an `ifDefined` edit.                                   | [Core][fix-tests] and the [Extension Development Host][fix-editor] cover name, modifier and map fixes. The [installed VSIX test][installed-editor] changes `disabled` to `?disabled`. The [registration tests](../packages/vscode-extension/e2e/registration-probe.ts) cover completion, Quick Fix and Undo.                                                 |
| Tag closing                                   | [Legacy HTML service][legacy-close] and 2.0.3 probe.                                                                                                       | [Native Preview][closing-editor] closes static tags. [Core][closing-core] also completes the nearest name after `</`.                                                                                                                                                                                                                                        |
| Local custom element tag rename               | [Tag visitor][legacy-rename] and 2.0.3 probe.                                                                                                              | [Core][rename-core] and [VS Code][rename-editor] cover one registration, global type-map keys and paired HTML tags.                                                                                                                                                                                                                                          |
| Markup folding                                | [Outlining visitor][legacy-fold] and 2.0.3 probe.                                                                                                          | [Core][fold-core] locates paired bodies. [VS Code][fold-editor] folds whole lines alongside TypeScript ranges.                                                                                                                                                                                                                                               |
| HTML formatting                               | 2.0.3 analyzer probe, no upstream fixture.                                                                                                                 | [VS Code][format-editor] adds [HTML indentation][format-core] to Native Preview document and selection edits.                                                                                                                                                                                                                                                |
| Unsaved buffers and invalidation              | Partially verified for [unsaved edits to the counter](#choosing-a-vs-code-extension).                                                                      | [Independent project changes](../packages/vscode-extension/e2e/selective.ts), [current coverage][editor-providers] and [restored tabs](../packages/vscode-extension/e2e/reload-driver.ts) have real-host controls.                                                                                                                                           |
| Project references                            | Pending for the built-package reference case.                                                                                                              | Source-backed cases have scoped coverage. The built UI example exits 2 in the CLI. [Editor recovery after declaration loss](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/77) remains open. [Reference limits](release-verification.md#open-limits-and-dependencies)                                                                           |
| Public indexing API                           | Pinned [indexer tests][legacy-index].                                                                                                                      | [`indexFile`][index-guide] exports verified markup references in source order. [TS7 cases][index-tests] cover both modes.                                                                                                                                                                                                                                    |

In a direct 2.0.3 analyzer check, a dynamic tag could produce a synthetic closing name, and a closing tag separated from its opener by an expression could be duplicated. TS7 requires a directly written name and skips matched opening tags even across interpolations.

**Renaming a tag across files.** Press **F2** on the opening `x-card` in `view.ts`. The TS7 Lit provider finds six places to rename across these two files.

```ts
// card.ts
import {html} from 'lit';

class Card extends HTMLElement {}
customElements.define('x-card', Card);

declare global {
  interface HTMLElementTagNameMap {
    'x-card': Card;
  }
}

html`<x-card></x-card>`;
```

```ts
// view.ts
import {html} from 'lit';
import './card.js';

html`<x-card></x-card>`;
```

In the two-file comparison, `lit-analyzer` 2.0.3 returned the four HTML names. The TS7 Lit provider also included the registration and global map key. Native Preview 1.0.2 with SDK 7.1.0-beta alone rejected requests on both tags and the registration. Starting on the global map key changed just that key. The [editor test][rename-editor] also covers an authored declaration file and an unopened JSX source containing a Lit template. Check [the supported entry points and limits][rename-guide] before applying a rename.

In the 2.0.3 analyzer, `getOutliningSpansInFile` returned spans for both elements in `<div><span>Hello</span></div>` on one line. The [TS7 extension](../packages/vscode-extension/MARKETPLACE.md#fold-markup) requires a full intervening line and explicit tags. In VS Code 1.140.0, Native Preview 1.0.2 supplied function and template folds. The Lit provider added the nested element ranges. When a template and an element started on the same line, VS Code kept one fold at that start.

**Formatting a template.** In a `lit-analyzer` 2.0.3 control, formatting collapsed the two spaces between `A` and `B` and damaged the multiline interpolation. With a tab size of two, TS7 [changes only the leading indentation](../packages/vscode-extension/MARKETPLACE.md#format-html-indentation). The line containing `value` stays in place.

```diff
 const mixed = html`<div>
- <span> A  B </span>
-<p>${
+    <span> A  B </span>
+    <p>${
  value
 }</p>
-</div>`;
+  </div>`;
```

With VS Code 1.140.0, Native Preview 1.0.2 and SDK 7.1.0-beta, the native document response indented a `return` statement. Lit used that new indentation for the template. The native selection response was empty, and Lit indented only the selected lines. [Repeat the two commands](../packages/vscode-extension/README.md#run-the-checks) to check cancellation and restart recovery too.

### TS7 coverage limits

| Area                           | What to expect                                                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accessors                      | Writes and inbound conversions use the setter. Open generics, getter-only and [readonly members](research/2026-12-30-readonly-reactive-bindings.md) can leave a write incomplete. Hover prefers the write type.[^property-hover]                        |
| Inline property literals       | [Contextual rechecks](architecture.md#contextual-property-writes) can recover failed array and object writes to annotated fields and setters, including verified inherited members on non-generic classes. Stored values keep the ordinary result.      |
| Generic fields                 | A generic component needs a [global mapping](#generic-element-registration) for property bindings. TS7 supplies the instantiated field type. Exposed errors, including errors inside arrays, make a write incomplete.                                   |
| Attributes                     | In a mixed attribute, `null` and `undefined` contribute empty text. Lit's `noChange` preserves the previous value. An unknown converter can prevent value suggestions.                                                                                  |
| Boolean bindings and listeners | TS7 checks [data toggles](#generic-data-attributes) more strictly than legacy or Lit. For listeners or their `handleEvent` members it accepts call signatures or the global `Function` type. It does not infer callback parameters from event metadata. |
| Dynamic tags                   | TS7 can resolve a whole tag name from a Lit `literal` without substitutions, directly or through one same-file `const`. An unresolved value such as `unsafeStatic` can prevent checks in that template. Nested templates remain independent.            |
| Imports                        | The missing-import check follows static paths to registration modules. It cannot tell whether a separate bootstrap or a dynamic import will run.                                                                                                        |
| Installed packages             | **F12** can open original source through a verified declaration map. The CLI and editor check against the installed package until you rebuild it.                                                                                                       |
| Styles                         | Lit styles and closed HTML `<style>` blocks use CSS. Configured SCSS tags select SCSS. Expressions can limit diagnostics nearby.                                                                                                                        |
| Standalone stylesheets         | VS Code suggests documented shadow parts in `::part()` and custom properties in `var()`. Part warnings require a resolved component with documented parts. Manifest hints alone never trigger them.                                                     |
| SVG                            | Tag and property checks use the project's DOM declarations. The curated attribute list can miss uncommon names. Navigation requires a matching declaration. Geometry and path syntax are unchecked.                                                     |
| SVG Boolean values             | Both profiles require [explicit text](svg.md#pass-boolean-values-as-text) for `focusable` and `preserveAlpha`. The `?` prefix controls attribute presence.                                                                                              |
| Highlighting                   | Grammars recognize `html`, `svg` and `css` spellings in TS, TSX, JS and JSX. Highlighting can differ from semantic checks for renamed imports or unrelated functions with the same name.                                                                |
| Editor updates                 | VS Code checks open project files on typing or saving. Closed files and dependencies can supply metadata. The extension keeps up to eight projects by default.                                                                                          |
| Markup index                   | Only exact opening tags and binding names with definition targets qualify. Events require documentation or dispatch evidence. Assignments and metadata alone can lack a target. See the [installed client][index-client].                               |

[rule-inventory]: ../tests/editor/rule-inventory.ts
[historical-inventory]: research/2026-12-26-rule-inventory.md
[manifest-states]: ../tests/editor/manifest-states.ts
[historical-cli]: ../tests/legacy-cli-baseline.test.ts
[editor-providers]: ../packages/vscode-extension/e2e/providers.ts
[markup-editor]: ../packages/vscode-extension/e2e/markup.ts
[installed-editor]: ../packages/vscode-extension/test/packaging/installed-driver.ts
[legacy-parser]: https://github.com/runem/lit-analyzer/tree/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/parse/document
[legacy-css]: https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/document-analyzer/css/lit-css-vscode-service.ts
[legacy-grammars]: https://github.com/runem/lit-analyzer/tree/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/vscode-lit-plugin
[legacy-nullable]: https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/rules/no-nullable-attribute-binding.ts
[legacy-rename]: https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/document-analyzer/html/rename-locations/rename-locations-for-tag-name.ts
[rename-editor]: ../packages/vscode-extension/e2e/rename.ts
[rename-core]: ../packages/analyzer-core/test/tag-rename.test.ts
[rename-guide]: ../packages/vscode-extension/MARKETPLACE.md#rename-a-local-custom-element
[legacy-close]: https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/document-analyzer/html/lit-html-vscode-service.ts#L21-L33
[closing-editor]: ../packages/vscode-extension/e2e/closing.ts
[closing-core]: ../packages/analyzer-core/test/markup-closing.test.ts
[legacy-fold]: https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/document-analyzer/html/lit-html-document-analyzer.ts#L119
[fold-core]: ../packages/analyzer-core/test/markup-folding.test.ts
[fold-editor]: ../packages/vscode-extension/e2e/folding.ts
[format-core]: ../packages/analyzer-core/test/markup-formatting.test.ts
[format-editor]: ../packages/vscode-extension/e2e/formatting.ts
[legacy-index]: https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/test/indexer/index-entries.ts
[index-guide]: ../docs/analyzer-core-api.md#index-markup-references
[index-tests]: ../packages/analyzer-core/test/markup-index.test.ts
[index-client]: ../tests/installed-consumer.ts
[fix-tests]: ../packages/analyzer-core/test/markup-actions.test.ts
[fix-editor]: ../packages/vscode-extension/e2e/quick-fixes.ts

## Rule matrix

TS7 preserves the levels of the 23 legacy rules and adds one generic registration rule. The table shortens `warning` to `warn`. An explicit override wins over the profile. The core owns 23 rules and the stylesheet check supplies `no-invalid-css`.

Structural checks take priority over value checks. Specialized attribute checks precede general type errors.

| Rule ID                                                                                                                                              | Default | Strict | Owner       | Legacy baseline                                                                                | TS7 verification and limits                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ | ----------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| [`no-boolean-in-attribute-binding`](../packages/analyzer-core/src/template/rules/no-boolean-in-attribute-binding/rule.test.ts)                       | error   | error  | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-boolean-in-attribute-binding.test.ts)    | Verified — Presence, [data text](#generic-data-attributes), interpolated booleans and ARIA                                      |
| [`no-complex-attribute-binding`](../packages/analyzer-core/src/template/rules/no-complex-attribute-binding/rule.test.ts)                             | error   | error  | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-complex-attribute-binding.test.ts)       | Verified — Object serialization and complex targets                                                                             |
| [`no-expressionless-property-binding`](../packages/analyzer-core/src/template/rules/no-expressionless-property-binding/rule.test.ts)                 | error   | error  | Markup      | pending — no upstream fixture                                                                  | Verified — Static property, event and toggle names                                                                              |
| [`no-incompatible-property-type`](../packages/analyzer-core/src/template/rules/no-incompatible-property-type/rule.test.ts)                           | warn    | error  | Declaration | [verified](../tests/fixtures/legacy/src/test/rules/no-incompatible-property-type.test.ts)      | Verified — Identity, missing conversion and [tuples][tuples]                                                                    |
| [`no-incompatible-type-binding`](../packages/analyzer-core/src/template/rules/no-incompatible-type-binding/rule.test.ts)                             | error   | error  | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-incompatible-type-binding.test.ts)       | Verified — Writes, native keywords, [toggle sources](#generic-data-attributes) and element numbers                              |
| [`no-invalid-attribute-name`](../packages/analyzer-core/src/template/rules/no-invalid-attribute-name/rule.test.ts)                                   | error   | error  | Declaration | pending — no upstream fixture                                                                  | Verified — Effective literal names in the selected file                                                                         |
| [`no-invalid-boolean-binding`](../packages/analyzer-core/src/template/rules/no-invalid-boolean-binding/rule.test.ts)                                 | error   | error  | Binding     | pending — 3 skipped                                                                            | Verified — Non-Boolean targets and [data presence](#generic-data-attributes)                                                    |
| [`no-invalid-css`](../packages/analyzer-core/src/template/rules/no-invalid-css/rule.test.ts)                                                         | warn    | error  | CSS         | pending — no upstream fixture                                                                  | Verified — Mapped CSS and configured SCSS                                                                                       |
| [`no-invalid-directive-binding`](../packages/analyzer-core/src/template/rules/no-invalid-directive-binding/rule.test.ts)                             | error   | error  | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-invalid-directive-binding.test.ts)       | Verified — Identity, placement, arity and [`classMap` and `styleMap` string output](../tests/lit-rules.test.ts#L1095)           |
| [`no-invalid-tag-name`](../packages/analyzer-core/src/template/rules/no-invalid-tag-name/rule.test.ts)                                               | error   | error  | Declaration | pending — no upstream fixture                                                                  | Verified — Global registrations including rejected names                                                                        |
| [`no-legacy-attribute`](../packages/analyzer-core/src/template/rules/no-legacy-attribute/rule.test.ts)                                               | off     | off    | Markup      | [verified](../tests/fixtures/legacy/src/test/rules/no-legacy-attribute.test.ts)                | Verified — Polymer suffixes and static double braces                                                                            |
| [`no-missing-element-type-definition`](../packages/analyzer-core/src/template/rules/no-missing-element-type-definition/rule.test.ts)                 | off     | off    | Declaration | [verified](../tests/fixtures/legacy/src/test/rules/no-missing-element-type-definition.test.ts) | Verified — TypeScript global registrations only                                                                                 |
| [`no-missing-generic-element-type-definition`](../packages/analyzer-core/src/template/rules/no-missing-generic-element-type-definition/rule.test.ts) | error   | error  | Declaration | TS7 only — no upstream fixture                                                                 | Verified — [Generic global registrations](#generic-element-registration)                                                        |
| [`no-missing-import`](../packages/analyzer-core/src/template/rules/no-missing-import/rule.test.ts)                                                   | off     | warn   | Import      | [verified](../tests/fixtures/legacy/src/test/rules/no-missing-import.test.ts)                  | Verified — Resolved static paths, independent of discovery                                                                      |
| [`no-noncallable-event-binding`](../packages/analyzer-core/src/template/rules/no-noncallable-event-binding/rule.test.ts)                             | error   | error  | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-noncallable-event-binding.test.ts)       | Verified — [Callability][listeners] only, no payload inference                                                                  |
| [`no-nullable-attribute-binding`](../packages/analyzer-core/src/template/rules/no-nullable-attribute-binding/rule.test.ts)                           | error   | error  | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-nullable-attribute-binding.test.ts)      | Verified — [Whole and mixed nullable interpolation][historical-inventory] commits empty text                                    |
| [`no-property-visibility-mismatch`](../packages/analyzer-core/src/template/rules/no-property-visibility-mismatch/rule.test.ts)                       | off     | warn   | Declaration | [verified](../tests/fixtures/legacy/src/test/rules/no-property-visibility-mismatch.test.ts)    | Verified — Reactive public fields and internal state                                                                            |
| [`no-unclosed-tag`](../packages/analyzer-core/src/template/rules/no-unclosed-tag/rule.test.ts)                                                       | warn    | error  | Markup      | [verified](../tests/fixtures/legacy/src/test/rules/no-unclosed-tag.test.ts)                    | Verified — Required HTML end tags, including non-void `/>`                                                                      |
| [`no-unintended-mixed-binding`](../packages/analyzer-core/src/template/rules/no-unintended-mixed-binding/rule.test.ts)                               | warn    | warn   | Markup      | [verified](../tests/fixtures/legacy/src/test/rules/no-unintended-mixed-binding.test.ts)        | Verified — Accidental quote or brace, excluding the closing slash                                                               |
| [`no-unknown-attribute`](../packages/analyzer-core/src/template/rules/no-unknown-attribute/rule.test.ts)                                             | off     | warn   | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-unknown-attribute.test.ts)               | Verified — Aliases, [scoped HTML names](#native-html-attributes), SVG and directive coexistence                                 |
| [`no-unknown-event`](../packages/analyzer-core/src/template/rules/no-unknown-event/rule.test.ts)                                                     | off     | off    | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-unknown-event.test.ts)                   | Verified — Warns only on proven absence; incomplete evidence stays in coverage and CEM editor documentation is rule-independent |
| [`no-unknown-property`](../packages/analyzer-core/src/template/rules/no-unknown-property/rule.test.ts)                                               | off     | warn   | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-unknown-property.test.ts)                | Verified — Known instances and writable evidence                                                                                |
| [`no-unknown-slot`](../packages/analyzer-core/src/template/rules/no-unknown-slot/rule.test.ts)                                                       | off     | warn   | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-unknown-slot.test.ts)                    | Verified — Literal slots on direct children                                                                                     |
| [`no-unknown-tag-name`](../packages/analyzer-core/src/template/rules/no-unknown-tag-name/rule.test.ts)                                               | off     | warn   | Binding     | [verified](../tests/fixtures/legacy/src/test/rules/no-unknown-tag-name.test.ts)                | Verified — HTML and SVG global maps, component registry                                                                         |

[tuples]: ./research/2026-12-25-tuple-array-converters.md
[listeners]: ./research/2026-12-25-global-function-listeners.md

### Native HTML attributes

Only the last binding in the [#59 example](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/59) misspells the attribute name.

```ts
import {html} from 'lit';

declare const date: string;
declare const sources: string;

html`<time datetime=${date}></time>`;
html`<img srcset=${sources} />`;
html`<img src=${'x.jpg'} />`;
html`<time datetim=${date}></time>`;
```

Both [TS7 profiles](../packages/analyzer-cli/e2e/playground.test.ts) report incomplete coverage only for `datetim`. Strict mode adds a warning on that name. The strict `lit-analyzer` 2.0.3 CLI also warned only on `datetim`.

The [eager and lazy checks](../tests/shared-binding-facts.test.ts) also cover completion, hover and overrides. The [pinned vocabulary](known-deviations.md#bd-7-rules-and-language-features-resolve-some-facts-separately) can include historical names and miss newer ones. DOM properties alone cannot supply absent attributes.

### Generic element registration

[`no-missing-generic-element-type-definition`](../packages/analyzer-core/src/template/rules/no-missing-generic-element-type-definition/rule.test.ts) is an error in both profiles. It reports a missing global `HTMLElementTagNameMap` entry once at the tag name in `customElements.define` or `@customElement`, even in a file without templates. The opt-in `no-missing-element-type-definition` rule skips this missing entry to avoid a duplicate.

If the registered class declares type parameters, add an entry for the tag even when those parameters have defaults. In a TypeScript module, use `declare global` so the checker can find the entry across the project.

```ts
import {html} from 'lit';

export class ItemList<T = string> extends HTMLElement {
  items: T[] = [];
}

customElements.define('item-list', ItemList);

declare global {
  interface HTMLElementTagNameMap {
    'item-list': ItemList;
  }
}

html`<item-list .items=${['one']}></item-list>`; // OK
html`<item-list .items=${[1]}></item-list>`; // Type error
```

The entry uses the default `ItemList<string>`. To accept numbers instead, change the existing entry. The first binding now fails and the second passes.

```diff
-    'item-list': ItemList;
+    'item-list': ItemList<number>;
```

A concrete subclass such as `class Numbers extends ItemList<number> {}` needs no entry for this rule.

The rule checks for a missing entry. To check bindings, the analyzer also needs the entry to identify the registered class unambiguously. Until it does, writes to known properties on the generic component remain incomplete, including writes to fields with fixed types. Setting the rule to `off` hides the registration error and leaves [binding coverage](../tests/generic-property-writes.test.ts) unchanged.

**TL;DR** — Legacy has no dedicated generic registration rule. [Declare the tag mapping](../packages/analyzer-core/src/template/rules/no-missing-generic-element-type-definition/rule.test.ts) so TS7 can [check property writes](../tests/generic-property-writes.test.ts) against the intended type arguments.

### Rule coverage gaps

The legacy baseline has executable tests for 18 of the 23 IDs. Five need separate treatment.

- The legacy registry includes `no-invalid-attribute-name`, `no-invalid-tag-name` and `no-expressionless-property-binding`. Upstream has no dedicated tests for these rules.
- The legacy CSS service implements `no-invalid-css`. The upstream parser test covers substitutions and leaves diagnostics untested.
- The legacy configuration declares `no-invalid-boolean-binding`. Both the pinned registry and the published `lit-analyzer` 2.0.3 package lack an implementation. The local fixture preserves all three skipped scenarios.[^boolean]

### Legacy accuracy audit

We reviewed 162 passing legacy scenarios and three skips with TypeScript 5.2.2, plus the pinned upstream rule, parser and indexer tests. We found one discrepancy at the rule level.

Lit's `?` binding toggles attribute presence. The dedicated rule should reject `?type` on an input, accept `?disabled` and respect its off setting. Legacy reported the `?type` error under the general type rule. TS7 checks the target independently of the value.[^boolean]

The passing historical rule scenarios yielded no other recorded discrepancies in that audit. A separate [saved inventory comparison][historical-inventory] covers nine additional TS7 sites and distinguishes changes in rule classification, severity, program scope and ranges. The legacy type-binding fixture removes a generic to work around a `ts-simple-type` issue, so it leaves that case untested. The audit excluded other compiler versions, editor features, CLI project selection, source maps, manifests and CSS diagnostics.

## Reproducible baseline

The legacy fixture pins `lit-analyzer` 2.0.3, `ts-lit-plugin` 2.0.2, TypeScript 5.2.2 and Lit 3.3.2. The source audit uses revision `a518bf7` of `runem/lit-analyzer`.[^upstream] The editor comparison records its own SDK and extension versions.

Run these commands from the repository root with Node 26 and pnpm 12.14.0.

```sh
pnpm install --frozen-lockfile
pnpm --filter @ts7-lit-analyzer/analyzer-core test:integration
pnpm --filter @ts7-lit-analyzer/analyzer-cli test:e2e
pnpm fixtures:legacy
pnpm exec vitest run --config tests/vitest.config.ts --mode legacy
pnpm --dir tests/fixtures/legacy run test:upstream
```

The manual [CLI baseline](../tests/legacy-cli-baseline.test.ts) has one intentional comparison skip. The [inline SVG decision](#bindings-and-templates) keeps the TS7 [unknown-tag regression](../packages/analyzer-core/src/template/rules/no-unknown-tag-name/rule.test.ts) active for `<circel/>`. A separate historical control still requires the pinned parser to ignore that child and flag its unknown HTML sibling. Only the expectation that both analyzers report the SVG typo is skipped. The three upstream Boolean-rule skips belong to the separate upstream run.

Current integration checks prepare only the reference workspace. The optional historical directory can be removed before the first install. To reproduce the historical results in a checkout missing that directory, restore it from the same revision with `git restore --source=HEAD -- tests/fixtures/legacy` after checking for local edits. Run `pnpm fixtures:legacy` explicitly before historical tests or `pnpm perf legacy-cli-compare`. The first two test commands check current TS7 behavior. The final two commands report historical CLI evidence and pinned upstream cases separately. The three upstream skips concern the unimplemented boolean rule. Record an intentional difference in a current regression and link the decision from the specific skipped comparison. The [test guide](../tests/README.md#historical-installation) explains historical installation and how to recover product SDK links in an older checkout. Use the [saved inventory comparison][historical-inventory] for the complete two-selection CLI study.

To reproduce the legacy CLI result alone after setup, run the following commands. Expect one error at line 6, column 3 and exit code 1. The numeric binding on line 4 passes.

```sh
cd tests/fixtures/legacy
./node_modules/.bin/lit-analyzer src/incompatible-type-binding.ts --strict --format list --noColor
```

<details>
<summary>Test files for the feature and rule matrices</summary>

Use the rule ID in place of `<id>` to find the test for a row in the rule matrix.

| Coverage                                         | Files relative to the repository root                                                                                                                          |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Legacy rules                                     | `tests/fixtures/legacy/src/test/rules/<id>.test.ts` where available                                                                                            |
| TS7 rules                                        | `packages/analyzer-core/src/template/rules/<id>/rule.test.ts`                                                                                                  |
| Binding behavior, directives and rule settings   | `tests/lit-rules.test.ts`                                                                                                                                      |
| CLI inputs, reports and exit codes               | `tests/legacy-cli-baseline.test.ts`, `packages/analyzer-cli/e2e/configuration.test.ts`, `packages/analyzer-cli/e2e/project.test.ts`, `tests/packaging.test.ts` |
| Template recognition and source ranges           | `tests/template-documents-integration.test.ts`                                                                                                                 |
| Component discovery, dependencies and manifests  | `tests/registry-integration.test.ts`, `tests/declaration-metadata.test.ts`                                                                                     |
| Styles and editor diagnostics                    | `packages/analyzer-core/test/css.test.ts`, `tests/cli-vscode-parity.test.ts`                                                                                   |
| Editor suggestions, navigation and unsaved edits | `packages/vscode-extension/e2e/markup.ts`, `packages/vscode-extension/e2e/providers.ts`                                                                        |
| Project references                               | `packages/cem-analyzer/test/project-references.test.ts`                                                                                                        |

</details>

[^active-file]: The [legacy command](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/vscode-lit-plugin/src/extension.ts#L201-L218) asks for a path or glob and runs the CLI in a terminal. In TS7, [analyze the active file](../packages/vscode-extension/MARKETPLACE.md#analyze-the-active-file) to include eligible unsaved edits. Use the [CLI](../packages/analyzer-cli/README.md) to check a directory or glob on disk. Tests cover the [active editor](../packages/vscode-extension/e2e/providers.ts), [independent projects](../packages/vscode-extension/e2e/selective.ts) and [installed VSIX](../packages/vscode-extension/test/packaging/installed-driver.ts).

[^setup]: [Enable TS7 template checks in VS Code](../packages/vscode-extension/MARKETPLACE.md#enable-template-checks) or [install lit-plugin for classic TypeScript](https://marketplace.visualstudio.com/items?itemName=runem.lit-plugin).

[^editor]: [VS Code comparison and reproduction steps](research/2026-12-22-lit-editor.md).

[^speed]: [Completion benchmarks and test setup](research/2026-12-21-performance-report.md#public-comparison-with-legacy).

[^material]: [Material Web CLI results by binding type](research/2026-12-13-material-cli-coverage.md#rerun-on-december-22-2026).

[^property-options]: The [strict CLI test](../packages/analyzer-cli/e2e/playground.test.ts) compares both forms in [the example for #48](../tests/fixtures/reference/apps/playground/examples/property-options.ts). TS7 requires an earlier same-file `const` object used only in verified property decorators. Imported, mutated or escaped objects leave attribute checks incomplete. The [registry tests](../tests/registry-integration.test.ts) cover inheritance, disabled attributes and installed JavaScript.

[^cli]: [Historical CLI](../tests/legacy-cli-baseline.test.ts), [current CLI](../packages/analyzer-cli/e2e/configuration.test.ts) and [TS7 project selection and exit policy](../packages/analyzer-cli/e2e/project.test.ts).

[^migration]: [Migrate a project from lit-analyzer](cli-migration.md).

[^property-hover]: [Property hover](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/49) shows `string | number` for a numeric getter with a setter accepting both types. The [editor checks](../packages/vscode-extension/e2e/providers.ts) also cover `.textContent` accepting `null`, read-only members and a generic fallback after a server restart. A read fallback is for display only. Ordinary attribute hover retains the read type.

[^boolean]: [Three skipped legacy scenarios](../tests/fixtures/legacy/src/test/rules/no-invalid-boolean-binding.test.ts) and [TS7 Boolean target tests](../packages/analyzer-core/src/template/rules/no-invalid-boolean-binding/rule.test.ts).

[^upstream]: [Pinned legacy source and tests](https://github.com/runem/lit-analyzer/tree/a518bf7c84ac338a7e8ab3db9dad006c06144426). The discovery comparison uses `web-component-analyzer` 2.0.0.
