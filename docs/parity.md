# How ts7-lit-analyzer compares with lit-analyzer

## Summary

### What works

The TS7 CLI and VS Code extension share 24 rules. All 23 legacy rule IDs have independent TS7 tests. TS7 adds a check for [generic element registration](#generic-element-registration). VS Code also provides highlighting, completion, hover and Go to Definition.

### Where TS7 did better

In templates that use Material Web, the TS7 CLI caught all 696 injected binding errors. The legacy CLI caught 563. Inside the library itself, both caught 143 of 166. On a Material Web button, both VS Code extensions flagged a number passed to `.href`. Only TS7 flagged it on `.value`.

### What's missing

The [markup Quick Fix provider](../packages/vscode-extension/MARKETPLACE.md#apply-a-quick-fix) targets individual findings. Auto-imports are still planned.[^roadmap] Dynamic tag names, custom converters and unknown directive results can leave checks incomplete.

### What's outside the first release

The first release excludes JavaScript-first projects, full framework-specific discovery beyond Lit and running the analyzer in a browser. In TypeScript projects, the analyzer already inspects JavaScript in installed dependencies to recover attribute names and aliases that `.d.ts` files may omit.

## Choosing a VS Code extension

Keep lit-plugin if you use the classic TypeScript service or rely on auto-imports for custom elements. The TS7 extension uses TypeScript Native Preview.[^setup] It can warn about a missing import in strict mode, but you need to add the import yourself.

**Local components.** In the counter example, both extensions suggested `.count`, showed its `number` type on hover and jumped to the field with **F12**. Both flagged the string value and cleared the error as soon as we replaced it with a number, before saving.

**Installed components.** We tested two string properties on the same Material Web button, `md-filled-button`. The button inherits `.value` from a form submission mixin.[^editor]

| Action                                         | lit-plugin 1.4.3       | TS7 extension                               |
| ---------------------------------------------- | ---------------------- | ------------------------------------------- |
| Pass a numeric ID with `.href=${itemId}`       | Reports a type error   | Reports a type error                        |
| Pass the same ID with `.value=${itemId}`       | No diagnostic          | Reports that `value` expects a string       |
| Convert the ID with `.value=${String(itemId)}` | No diagnostic          | No diagnostic                               |
| Type `.va`                                     | No matching suggestion | Suggests `.value`                           |
| Hover over `.value`                            | No hover information   | Shows `string` and the property description |
| Press **F12** on `.value`                      | No definition found    | Opens the inherited declaration             |

We ran lit-plugin with the classic TypeScript service and no Native Preview installed. Outside the template, both TypeScript services flagged `button.value = itemId` and found the same declaration.

**Completion speed.** TS7 had a lower median response time in all 19 editing scenarios we tested. Timing stopped when the extension returned suggestions, before VS Code displayed them.[^speed]

## CLI results on Material Web

We tested both CLIs on Material Web 2.5.0 with their default settings.[^material]

| Test                                             | `lit-analyzer` 2.0.3 |     TS7 |
| ------------------------------------------------ | -------------------: | ------: |
| Errors caught in templates that use Material Web |              563/696 | 696/696 |
| Errors caught inside Material Web                |              143/166 | 143/166 |
| Errors reported on 696 valid bindings            |                    0 |       0 |

TS7 caught more property binding errors and flagged mistakes on Boolean attributes with hyphenated names. Inside the library, both CLIs missed the same 23 errors on tags with dynamic names.

In a separate strict run on the [219 restored production files](research/2026-12-13-material-cli-coverage.md#reproduce), the HTML lookup in `41f57ef` reported 27 unknown tags. SVG-aware lookup cleared all 27 warnings, covering 10 `svg`, 6 `path`, 5 `circle`, 3 `rect`, 2 `polygon` and 1 `mask`. The 18 warnings about `for` on Material components remain. To repeat the check, run the built CLI with `--strict --format list src` from the probe's `.test-projects/production` directory.

## Where behavior differs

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

### Rendering helpers in child parts

The [pinned legacy CLI](research/2026-12-26-rendering-helpers.md) reported zero problems for the [five rendering examples](../tests/fixtures/reference/apps/playground/examples/rendering.ts). It has no equivalent coverage report. TS7 checks the callback result of a direct Lit `map`, the content passed to `cache` and `keyed`, and the possible fulfillments and fallback of `until`. Both profiles pass these examples with `--fail-on-incomplete`. That flag still fails the [unknown callback and fulfillment](../tests/fixtures/reference/apps/playground/examples/rendering-unknown.ts). Stored generators with unknown yields, unverified directive calls and unresolved thenables can leave checks incomplete.

### Generic data attributes

Use `?data-loading=${busy}` to toggle a CSS selector such as `[data-loading]`. Both profiles accept a boolean or nullish expression on a resolved HTML, custom or SVG element. A declared alias or a configured HTML attribute keeps its own semantics. The [browser and CLI comparison](research/2026-12-26-data-presence.md) explains why TS7 rejects a string such as `"false"` in the toggle and a boolean in ordinary `data-loading=${busy}`. Legacy accepts both.

### Component discovery

| Scenario                                                                        | Legacy                                                        | TS7                                                                                                                  |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A dependency declares a property in a `.d.ts` file                              | Can also expose the property name as an attribute by default. | Requires evidence of an attribute mapping. It can recover aliases from JavaScript or a Custom Elements Manifest.     |
| A component uses `@property(options)` with `const options = {attribute: 'aka'}` | Recognizes `aka` and warns about `typo` in both forms.        | Recognizes `aka`, warns about `typo` and checks the declared property type as for inline options.[^property-options] |

[Inherited attributes in installed components](component-registry.md#inherited-attributes-through-a-local-mixin) are covered by [#113](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/113) within the [discovery work in #11](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/11). The [strict CLI case](../packages/analyzer-cli/e2e/declarations.test.ts) checks that the direct and mixed subclasses accept `name` and `?is-ready` and reject the same invalid `.ready` write. The [inheritance tests](../packages/cem-analyzer-ts7/test/metadata-inheritance.test.ts) cover linked and copied packages. Declarations alone do not establish these Lit mappings. Emitting standalone mixin declarations remains [separate work](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/33).

### VS Code and styles

| Scenario                                                   | Legacy                                                             | TS7                                                                                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| A custom element needs an import                           | Offers a quick fix to import the registration module.              | Warns in strict mode. You add the import yourself.                                                                       |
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

**Partially verified** covers the named cases. **Upstream reference** means the legacy source or tests document the feature. **Pending** means we have no verified legacy result. The TS7 column describes independent checks. The reproducible baseline below lists the test files for both matrices.

| Capability                                    | Legacy evidence                                      | TS7 support and limits                                                                                                        |
| --------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Project and file selection                    | Pending, no upstream fixture                         | One configured project per run, with files, directories and globs.                                                            |
| CLI reports and exit codes                    | Partially verified for list output and exit status   | Three report formats and exit codes 0, 1 and 2.                                                                               |
| Rule levels and suppression                   | Partially verified in the rule tests                 | Shared profiles and overrides in the CLI and editor.                                                                          |
| Lit template recognition                      | Upstream reference for template parsing              | Recognizes Lit imports, configured tags and some static names.                                                                |
| Inline and tagged SVG                         | Upstream parser skips inline SVG children            | Checks SVG names and bindings with namespace-aware completions, hover and declaration links.                                  |
| SVG fragment highlighting                     | Upstream extension uses the XML grammar              | Uses XML for Lit `svg` fragments so `path` has a valid tag scope without an enclosing `<svg>`. Inline SVG uses HTML.          |
| Source ranges and edits                       | Pending, no upstream fixture                         | Maps UTF-16 ranges and edits between templates and source.                                                                    |
| Standard and Lit component discovery          | Upstream references for indexing and dependencies    | Finds Lit components and vanilla custom elements.                                                                             |
| Property and attribute bindings               | Partially verified for type mismatches               | Checks writes and conversions when the target and converter are known. Unresolved native targets can leave checks incomplete. |
| Boolean, event, content and element bindings  | Partially verified for binding values                | Checks Boolean targets and values, listener callability, children and element parts.                                          |
| Directives                                    | Partially verified for invalid placements            | Checks placement and known outputs. Unknown results leave checks incomplete.                                                  |
| Declaration files and JavaScript dependencies | Upstream reference for dependencies                  | Reads declarations, JSDoc and JavaScript implementations.                                                                     |
| Custom Elements Manifests                     | Pending, no upstream fixture                         | Uses manifests for early editor suggestions and attribute metadata.                                                           |
| CSS and SCSS                                  | Upstream parser reference only                       | Checks embedded styles and provides editor features in standalone files.                                                      |
| Completion, hover and definition              | Partially verified on local and installed components | Supports markup and embedded styles.                                                                                          |
| Analyze Active File                           | Upstream reference for a terminal command            | Reports current Lit errors, warnings and coverage gaps for one file. Verified in the installed VSIX.[^active-file]            |
| Diagnostics and quick fixes                   | Partially verified for missing imports               | [Name, modifier and map fixes][fix-tests] verified in the [editor][fix-editor] and VSIX. Imports remain manual.               |
| Tag closing                                   | [Legacy HTML service][legacy-close] and 2.0.3 probe  | [Native Preview][closing-editor] closes static tags. [Core][closing-core] also completes the nearest name after `</`.         |
| Local custom element tag rename               | [Tag visitor][legacy-rename] and 2.0.3 probe         | [Core][rename-core] and [VS Code][rename-editor] cover one registration, global type-map keys and paired HTML tags.           |
| Markup folding                                | [Outlining visitor][legacy-fold] and 2.0.3 probe     | [Core][fold-core] locates paired bodies. [VS Code][fold-editor] folds whole lines alongside TypeScript ranges.                |
| HTML formatting                               | 2.0.3 analyzer probe, no upstream fixture            | [VS Code][format-editor] adds [HTML indentation][format-core] to Native Preview document and selection edits.                 |
| Unsaved buffers and project references        | Partially verified for unsaved edits to the counter  | Tracks unsaved edits and reads referenced projects. Live rebuilding of the entire reference graph remains unverified.         |
| Public indexing API                           | Pinned [indexer tests][legacy-index]                 | [`indexFile`][index-guide] exports verified markup references in source order. [TS7 cases][index-tests] cover both modes.     |

In a direct 2.0.3 analyzer check, a dynamic tag could produce a synthetic closing name, and a closing tag separated from its opener by an expression could be duplicated. TS7 requires a directly written name and skips matched opening tags even across interpolations.

In a two-file control, `lit-analyzer` 2.0.3 returned four markup locations for `x-card` after analysis. The registration and global map key were absent from those locations. Native Preview 1.0.2 with SDK 7.1.0-beta alone rejected requests on both tags and the registration. Starting on the global map key changed just that key. The TS7 Lit provider returned all six locations. The [editor test][rename-editor] also covers an authored declaration file and an unopened JSX source containing a Lit template. Check [the supported entry points and limits][rename-guide] before applying a rename.

In the 2.0.3 analyzer, `getOutliningSpansInFile` returned spans for both elements in `<div><span>Hello</span></div>` on one line. The [TS7 extension](../packages/vscode-extension/MARKETPLACE.md#fold-markup) requires a full intervening line and explicit tags. In VS Code 1.140.0, Native Preview 1.0.2 supplied function and template folds. The Lit provider added the nested element ranges. When a template and an element started on the same line, VS Code kept one fold at that start.

In a `lit-analyzer` 2.0.3 control, formatting collapsed a double space in text and damaged the boundary of a multiline interpolation. TS7 limits its [HTML edits](../packages/vscode-extension/MARKETPLACE.md#format-html-indentation) to existing line prefixes. With VS Code 1.140.0, Native Preview 1.0.2 and SDK 7.1.0-beta, the native document response indented a `return` statement. Lit used that new indentation for the template. The native selection response was empty, and Lit indented only the selected lines. [Repeat the two commands](../packages/vscode-extension/README.md#run-the-checks) to check cancellation and restart recovery too.

### TS7 coverage limits

| Area                           | What to expect                                                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accessors                      | TS7 uses the setter parameter for writes. Open type parameters, receiver-dependent setters, getter-only properties and `readonly` members can leave a write incomplete. Hover shows the getter type.[^property-hover]                                   |
| Inline property literals       | [Contextual rechecks](architecture.md#contextual-property-writes) can recover failed array and object writes to explicitly annotated fields and setters on non-generic classes. Stored values and inherited members keep the ordinary result.           |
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
[index-guide]: ../packages/analyzer-core/README.md#index-markup-references
[index-tests]: ../packages/analyzer-core/test/markup-index.test.ts
[index-client]: ../tests/installed-consumer.ts
[fix-tests]: ../packages/analyzer-core/test/markup-actions.test.ts
[fix-editor]: ../packages/vscode-extension/e2e/quick-fixes.ts

## Rule matrix

TS7 preserves the levels of the 23 legacy rules and adds one generic registration rule. The table shortens `warning` to `warn`. An explicit override wins over the profile. The core owns 23 rules and the stylesheet check supplies `no-invalid-css`.

Structural checks take priority over value checks. Specialized attribute checks precede general type errors.

| Rule ID                                      | Default | Strict | Owner       | Legacy baseline                | TS7 verification and limits                                                                                                     |
| -------------------------------------------- | ------- | ------ | ----------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `no-boolean-in-attribute-binding`            | error   | error  | Binding     | verified                       | Verified — Presence, [data text](#generic-data-attributes), interpolated booleans and ARIA                                      |
| `no-complex-attribute-binding`               | error   | error  | Binding     | verified                       | Verified — Object serialization and complex targets                                                                             |
| `no-expressionless-property-binding`         | error   | error  | Markup      | pending — no upstream fixture  | Verified — Static property, event and toggle names                                                                              |
| `no-incompatible-property-type`              | warn    | error  | Declaration | verified                       | Verified — Identity, missing conversion and [tuples][tuples]                                                                    |
| `no-incompatible-type-binding`               | error   | error  | Binding     | verified                       | Verified — Writes, native keywords, [toggle sources](#generic-data-attributes) and element numbers                              |
| `no-invalid-attribute-name`                  | error   | error  | Declaration | pending — no upstream fixture  | Verified — Effective literal names in the selected file                                                                         |
| `no-invalid-boolean-binding`                 | error   | error  | Binding     | pending — 3 skipped            | Verified — Non-Boolean targets and [data presence](#generic-data-attributes)                                                    |
| `no-invalid-css`                             | warn    | error  | CSS         | pending — no upstream fixture  | Verified — Mapped CSS and configured SCSS                                                                                       |
| `no-invalid-directive-binding`               | error   | error  | Binding     | verified                       | Verified — Identity, placement, arity and map output conversion                                                                 |
| `no-invalid-tag-name`                        | error   | error  | Declaration | pending — no upstream fixture  | Verified — Global registrations including rejected names                                                                        |
| `no-legacy-attribute`                        | off     | off    | Markup      | verified                       | Verified — Polymer suffixes and static double braces                                                                            |
| `no-missing-element-type-definition`         | off     | off    | Declaration | verified                       | Verified — TypeScript global registrations only                                                                                 |
| `no-missing-generic-element-type-definition` | error   | error  | Declaration | TS7 only — no upstream fixture | Verified — [Generic global registrations](#generic-element-registration)                                                        |
| `no-missing-import`                          | off     | warn   | Import      | verified                       | Verified — Resolved static paths, independent of discovery                                                                      |
| `no-noncallable-event-binding`               | error   | error  | Binding     | verified                       | Verified — [Callability][listeners] only, no payload inference                                                                  |
| `no-nullable-attribute-binding`              | error   | error  | Binding     | verified                       | Verified — Nullish interpolation commits empty text                                                                             |
| `no-property-visibility-mismatch`            | off     | warn   | Declaration | verified                       | Verified — Reactive public fields and internal state                                                                            |
| `no-unclosed-tag`                            | warn    | error  | Markup      | verified                       | Verified — Required HTML end tags, including non-void `/>`                                                                      |
| `no-unintended-mixed-binding`                | warn    | warn   | Markup      | verified                       | Verified — Accidental quote or brace, excluding the closing slash                                                               |
| `no-unknown-attribute`                       | off     | warn   | Binding     | verified                       | Verified — Aliases, [scoped HTML names](#native-html-attributes), SVG and directive coexistence                                 |
| `no-unknown-event`                           | off     | off    | Binding     | verified                       | Verified — Warns only on proven absence; incomplete evidence stays in coverage and CEM editor documentation is rule-independent |
| `no-unknown-property`                        | off     | warn   | Binding     | verified                       | Verified — Known instances and writable evidence                                                                                |
| `no-unknown-slot`                            | off     | warn   | Binding     | verified                       | Verified — Literal slots on direct children                                                                                     |
| `no-unknown-tag-name`                        | off     | warn   | Binding     | verified                       | Verified — HTML and SVG global maps, component registry                                                                         |

[tuples]: ./research/2026-12-25-tuple-array-converters.md
[listeners]: ./research/2026-12-25-global-function-listeners.md

### Native HTML attributes

On the four bindings in [#112](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/112), `lit-analyzer` 2.0.3 in strict mode warned only on the typo `datetim`. The [TS7 CLI example](../packages/analyzer-cli/e2e/playground.test.ts) checks the same names. Both profiles accept `time[datetime]`, `img[srcset]` and `img[src]`. Only `datetim` leaves incomplete coverage. Strict mode adds a warning on the original name.

The [eager and lazy checks](../tests/shared-binding-facts.test.ts) also cover completion, hover and overrides. The [pinned vocabulary](known-deviations.md#bd-7-rules-and-language-features-resolve-some-facts-separately) can include historical names and miss newer ones. DOM properties alone cannot supply absent attributes.

### Generic element registration

[`no-missing-generic-element-type-definition`](../packages/analyzer-core/src/template/rules/no-missing-generic-element-type-definition/rule.test.ts) is an error in both profiles. It reports a missing global `HTMLElementTagNameMap` entry once at the tag name in `customElements.define` or `@customElement`, even in a file without templates. The opt-in `no-missing-element-type-definition` rule skips this missing entry to avoid a duplicate.

If the registered class declares type parameters, add an entry for the tag even when those parameters have defaults. In a TypeScript module, use `declare global` so the checker can find the entry across the project.

```ts
export class ItemList<T = string> extends HTMLElement {
  items: T[] = [];
}

customElements.define('item-list', ItemList);

declare global {
  interface HTMLElementTagNameMap {
    'item-list': ItemList;
  }
}
```

Here `ItemList` uses its default, so TS7 checks `.items` against `string[]`. To require numbers instead, change the entry to `'item-list': ItemList<number>`. A concrete subclass such as `class Numbers extends ItemList<number> {}` needs no entry for this rule.

The rule checks for a missing entry. To check bindings, the analyzer also needs the entry to identify the registered class unambiguously. Until it does, writes to known properties on the generic component remain incomplete, including writes to fields with fixed types. Setting the rule to `off` hides the registration error and leaves [binding coverage](../tests/generic-property-writes.test.ts) unchanged.

### Rule coverage gaps

The legacy baseline has executable tests for 18 of the 23 IDs. Five need separate treatment.

- The legacy registry includes `no-invalid-attribute-name`, `no-invalid-tag-name` and `no-expressionless-property-binding`. Upstream has no dedicated tests for these rules.
- The legacy CSS service implements `no-invalid-css`. The upstream parser test covers substitutions and leaves diagnostics untested.
- The legacy configuration declares `no-invalid-boolean-binding`. Both the pinned registry and the published `lit-analyzer` 2.0.3 package lack an implementation. The local fixture preserves all three skipped scenarios.[^boolean]

### Legacy accuracy audit

We reviewed 162 passing legacy scenarios and three skips with TypeScript 5.2.2, plus the pinned upstream rule, parser and indexer tests. We found one discrepancy at the rule level.

Lit's `?` binding toggles attribute presence. The dedicated rule should reject `?type` on an input, accept `?disabled` and respect its off setting. Legacy reported the `?type` error under the general type rule. TS7 checks the target independently of the value.[^boolean]

We found no other false positives or negatives in the passing legacy rule scenarios. The legacy type-binding fixture removes a generic to work around a `ts-simple-type` issue, so it leaves that case untested. The audit excluded other compiler versions, editor features, CLI project selection, source maps, manifests and CSS diagnostics.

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

Current integration checks prepare only the reference workspace. The optional historical directory can be removed before the first install. To reproduce the historical results in a checkout missing that directory, restore it from the same revision with `git restore --source=HEAD -- tests/fixtures/legacy` after checking for local edits. Run `pnpm fixtures:legacy` explicitly before historical tests or `pnpm perf legacy-cli-compare`. The first two test commands check current TS7 behavior. The final two commands report historical CLI evidence and pinned upstream cases separately. The three upstream skips concern the unimplemented boolean rule. Record an intentional difference in a current regression and link the decision from the specific skipped comparison. The [test guide](../tests/README.md) explains how to select a case.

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
| Project references                               | `packages/cem-analyzer-ts7/test/project-references.test.ts`                                                                                                    |

</details>

[^roadmap]: [Issue #10 tracks editor features and the public indexing API](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10).

[^active-file]: The [legacy command](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/vscode-lit-plugin/src/extension.ts#L201-L218) asks for a path or glob and runs the CLI in a terminal. In TS7, [analyze the active file](../packages/vscode-extension/MARKETPLACE.md#analyze-the-active-file) to include eligible unsaved edits. Use the [CLI](../packages/analyzer-cli/README.md) to check a directory or glob on disk. Tests cover the [active editor](../packages/vscode-extension/e2e/providers.ts), [independent projects](../packages/vscode-extension/e2e/selective.ts) and [installed VSIX](../packages/vscode-extension/test/packaging/installed-driver.ts).

[^setup]: [Enable TS7 template checks in VS Code](../packages/vscode-extension/MARKETPLACE.md#enable-template-checks) or [install lit-plugin for classic TypeScript](https://marketplace.visualstudio.com/items?itemName=runem.lit-plugin).

[^editor]: [VS Code comparison and reproduction steps](research/2026-12-22-lit-editor.md).

[^speed]: [Completion benchmarks and test setup](research/2026-12-21-performance-report.md#public-comparison-with-legacy).

[^material]: [Material Web CLI results by binding type](research/2026-12-13-material-cli-coverage.md#rerun-on-december-22-2026).

[^property-options]: The [strict CLI test](../packages/analyzer-cli/e2e/playground.test.ts) compares both forms in [the example for #99](../tests/fixtures/reference/apps/playground/examples/property-options.ts). TS7 requires an earlier same-file `const` object used only in verified property decorators. Imported, mutated or escaped objects leave attribute checks incomplete. The [registry tests](../tests/registry-integration.test.ts) cover inheritance, disabled attributes and installed JavaScript.

[^cli]: [Historical CLI](../tests/legacy-cli-baseline.test.ts), [current CLI](../packages/analyzer-cli/e2e/configuration.test.ts) and [TS7 project selection and exit policy](../packages/analyzer-cli/e2e/project.test.ts).

[^migration]: [Migrate a project from lit-analyzer](cli-migration.md).

[^property-hover]: [Issue #100 proposes showing the write type in hover when available](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/100).

[^boolean]: [Three skipped legacy scenarios](../tests/fixtures/legacy/src/test/rules/no-invalid-boolean-binding.test.ts) and [TS7 Boolean target tests](../packages/analyzer-core/src/template/rules/no-invalid-boolean-binding/rule.test.ts).

[^upstream]: [Pinned legacy source and tests](https://github.com/runem/lit-analyzer/tree/a518bf7c84ac338a7e8ab3db9dad006c06144426). The discovery comparison uses `web-component-analyzer` 2.0.0.
