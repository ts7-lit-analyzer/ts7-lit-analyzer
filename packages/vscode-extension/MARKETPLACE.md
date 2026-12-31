<h1 align="center">TypeScript 7 Lit Extension</h1>

<p align="center"><strong>Type checking, IntelliSense and Go to Definition for Lit templates in VS Code</strong></p>

Change a component's API and see which open templates need an update **before you save**. The extension uses the TypeScript 7 checker to compare property bindings with their declared types.

<p align="center">
  <img src="media/live-bindings.gif" width="740" alt="Removing large from the button’s size type flags size=&quot;large&quot; in app.ts. IntelliSense offers medium and small. Choosing small clears the error without saving either file." />
</p>

[Get started](#enable-template-checks) · [Settings](#vs-code-settings) · [Rules](#rules-at-a-glance)

## What you can do

- **Find tags before importing them.** Dependency suggestions show the package name. When the extension can identify a single eligible module, accepting an opening tag adds a side-effect import. The first Undo removes the import and keeps the tag. An import path marked “inferred from types” may need a separate registration module. Look in Output for large dependency indexes. A warning appears if the path limit cuts discovery short.

- **Write templates with IntelliSense.** Complete tags and attributes, type `.` for properties, `?` for Boolean attributes or `@` for events. Choose from valid values when the component declares a set of options.
- **Explore a component.** Hover over a binding for its type and documentation. Press **F12** to jump to the declaration, including inherited properties in installed packages.
- **Edit SVG.** Get diagnostics and IntelliSense in inline `<svg>` elements and [Lit `svg` fragments](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/svg.md).
- **Style a component.** Get suggestions for documented shadow parts in `::part()` and CSS custom properties in `var()`. These work in embedded styles and standalone CSS and SCSS files.

## Enable template checks

You'll need desktop VS Code **1.140.0 or later in the 1.x series** and a compatible TypeScript SDK **7.1.1-rc or newer**.

1. Install [TypeScript Native Preview](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) in VS Code.
2. Open [GitHub Releases](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases). Under **Assets**, download the `.vsix` file for the Lit extension.
3. In the VS Code Command Palette, run **Extensions: Install from VSIX...** and select the file you downloaded.
4. Open a trusted project with `lit` installed and a `tsconfig.json`. Enable `js/ts.experimental.useTsgo` in Settings, reload the window and open a TypeScript file.
5. Run **TypeScript: Select TypeScript Version...** and choose a compatible SDK. If it's missing from the list, set `js/ts.tsdk.path` to the absolute path of your TypeScript package directory and run **TypeScript: Restart TS Server**.
6. Open **Output → TypeScript 7 Lit Analyzer** and look for `server.ready`. Syntax highlighting can appear before the connection is ready.

**Using Native Preview 1.0.2?** Its bundled TypeScript 7.0.2 is too old for template checks. Select a newer SDK in step 5.

## Try a binding

Save this as `example.ts` in your project.

```ts
import {html} from 'lit';

class CounterElement extends HTMLElement {
  count = 1;
}
customElements.define('counter-element', CounterElement);

html`<counter-element .count=${'bad'}></counter-element>`;
```

VS Code underlines `count`. In **Problems**, look for `no-incompatible-type-binding` from `ts7-lit-analyzer`.

```text
Type '"bad"' is not assignable to 'number'.
```

Replace `'bad'` with `2` and leave the file unsaved. The error clears as you type. Hover over `count` to see `number`, then press **F12** to jump to the field.

## Apply a Quick Fix

Add this example to the file above.

```ts
html`<input disabled=${false} />`;
```

Place the caret on `disabled`, open **Quick Fix** and choose **Use '?disabled'**. This changes only the binding modifier. A single **Undo** restores the original text.

Quick fixes follow your [rule settings](#rules-at-a-glance). They can correct an unambiguous property, attribute, toggle or event name, a direct child's explicit slot name, or both names of a matching custom element in HTML. Other fixes can remove `?` for a string attribute, switch a complex value to its verified writable property, or move a direct Lit `classMap` or `styleMap` call to `class` or `style` by changing the binding name.

Each fix applies once in the active file. If you edit a dependency, reopen the file or restart the server, request a fresh fix. With `onSave`, save pending changes first. Quick fixes preserve expressions. Only the registration fix inserts an import.

## Rename a local custom element

In the counter example, place the caret on either `counter-element` tag and press **F2** (**Rename Symbol**). Enter an unused custom element name such as `x-tally`. Review the changes before applying them. You can also start on the quoted name in a direct top-level `customElements.define` call, a recognized Lit class's `@customElement` decorator or a matching global `HTMLElementTagNameMap` key in a source file.

One edit covers the registration, all matching quoted global map keys and paired HTML tags in recognized Lit templates across the configured project, including unopened files. A local declaration file can contribute a key. Start the rename in a TypeScript, JavaScript, TSX or JSX implementation file. F2 in a declaration file uses TypeScript's own rename and can change just the keys.

Use a trusted local workspace with one configured project and writable sources. Save deferred edits in `onSave` mode first. A missing or ambiguous registration, conflicting key, uncertain tag pair, generated target, project reference, unresolved import, unsupported resolution layout, linked folder, excessive project size or changing input can prevent a complete edit. After correcting the problem, request a fresh rename.

Check other references separately. The extension leaves properties, attributes, dynamic names, arbitrary strings such as `document.createElement('counter-element')`, JSX, CSS selectors, installed packages and other projects untouched.

## Close tags while typing

In an analyzed Lit template, type `>` to finish an opening tag such as `<x-card>`. With `onType` analysis and Native Preview tag closing enabled, the editor can insert `</x-card>` for you. This works with directly written HTML, custom element and SVG names. It skips dynamic names, HTML void elements such as `input`, self-closing tags and openings that already have a matching close.

Native Preview controls automatic insertion through `js/ts.autoClosingTags.enabled`. It must support auto-insert middleware. An unsaved change deferred by `onSave` prevents automatic closing. You can also type `</` and invoke **Trigger Suggest** to complete the nearest open name when analysis is current, even with automatic closing disabled.

## Fold markup

Use the folding control beside the line that ends an opening tag with `>`. VS Code can collapse the lines inside a paired HTML, custom or SVG element while keeping the opening and closing lines visible. Nested elements can fold separately. If two elements start on the same line, the extension offers the outer one. VS Code combines these ranges with TypeScript folds and can choose one when their starts coincide.

The body needs at least one full line between the tags. Dynamic or escaped names, implicit closing tags and ambiguous markup cannot supply a fold. The extension waits for current analysis, so with `onSave` you may need to save changes before folds reappear.

## Format HTML indentation

Run **Format Document** or **Format Selection** with **TypeScript Native Preview** as the formatter. In a recognized multiline Lit HTML template, each root tag on a new line starts one level beyond the line containing the opening backtick. Children and attribute continuations add a level. Closing tags and a separate `>` or `/>` align with the opening tag. A final backtick on its own line returns to the surrounding indentation.

The extension uses the requested spaces or tabs. For a selection, include each line's leading whitespace and the start of its tag, attribute or delimiter. Native Preview still formats the surrounding script and can format code inside expressions.

Lit only changes indentation on existing lines. It preserves prose, comments, attribute values and expressions, including nested templates. It skips preformatted text, code, raw text, CSS, SVG and MathML. Custom CSS such as `white-space: pre` can still make indentation visible.

The extension leaves your formatter choice alone. If the markup is incomplete, the analysis is still pending or a native edit conflicts, you may get only the TypeScript edits. With `onSave`, save the file before requesting formatting again.

## Analyze the active file

With [Native Preview connected](#enable-template-checks), open a local TypeScript, JavaScript, TSX or JSX source file. Run **TypeScript 7 Lit Analyzer: Analyze Active File** from the Command Palette.

The status bar briefly shows the number of Lit errors and warnings for this file. Open **Problems** for the individual findings. A message about incomplete file analysis or project discovery means some checks may be missing, even if both counts are zero. See **Output → TypeScript 7 Lit Analyzer** for details.

The command reuses current results or brings a pending `onType` check forward. It does not scan the workspace. With `onSave`, an unsaved change in a dependency can delay the check even if the active file is saved. Save the changed files and run the command again. If analysis is unavailable, check the selected SDK and project in Output.

## VS Code settings

Open **Settings** and search for `@ext:ts7-lit-analyzer.ts7-lit-extension`. Use **User** settings for all projects or **Workspace** settings for this workspace.

| Setting                                       | Default  | When to change it                                                                                                                          |
| --------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `ts7LitAnalyzer.analysis.trigger`             | `onType` | `onType` checks unsaved edits as you type. With `onSave`, outdated results disappear and checks wait until you save, open or close a file. |
| `ts7LitAnalyzer.analysis.debounceMs`          | 100 ms   | Increase the pause after your last keystroke to run fewer checks in `onType` mode. Set it to `0` to skip the pause.                        |
| `ts7LitAnalyzer.analysis.maxWaitMs`           | 500 ms   | Set how long continuous typing can postpone a check in `onType` mode. Use at least 1 ms. The check itself can take longer.                 |
| `ts7LitAnalyzer.analysis.maxResidentProjects` | 8        | Lower this to keep fewer projects in memory (minimum 1). The least recently used project may need to reload when you return to it.         |
| `ts7LitAnalyzer.logging.level`                | `normal` | Choose `verbose` for timing, memory and incomplete checks, or `debug` to see how VS Code changes trigger analysis.                         |

## Configure project rules

To share checks with your team and the [CLI](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/packages/analyzer-cli/README.md), add an entry to `compilerOptions.plugins` in `tsconfig.json`. Keep your existing plugins. No separate TypeScript plugin is required.

This example turns on strict Lit checks and makes unknown tags an error.

```json
{
  "compilerOptions": {
    "plugins": [
      {
        "name": "ts7-lit-analyzer",
        "strict": true,
        "rules": {"no-unknown-tag-name": "error"}
      }
    ]
  }
}
```

- **`strict`** defaults to `false`. It selects the Lit rule profile independently of TypeScript's `compilerOptions.strict`.
- **`rules`** overrides individual checks. Use `"off"`, `"warn"` or `"error"`. An explicit level wins over the profile.
- **`htmlTemplateTags`, `cssTemplateTags` and `scssTemplateTags`** let you register additional template tags. For example, add `"scssTemplateTags": ["theme.scss"]` to check templates tagged with `theme.scss` as SCSS. Use each name in only one list. Standard Lit imports work without these settings.

Save `tsconfig.json` to refresh open files. If you extend another configuration, your `plugins` array replaces the inherited one.

The extension includes a local schema for `tsconfig.json`, `jsconfig.json` and variants such as `tsconfig.app.json`. It suggests rule IDs and levels inside the `ts7-lit-analyzer` entry.

VS Code combines this schema with others, including a remote TypeScript schema. If a schema is unavailable offline, you may still see suggestions without validation messages in the JSON editor. The analyzer independently checks the effective saved settings, including inherited entries and custom configuration names.

[Replace retired switches](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/cli-migration.md#replace-retired-rule-switches) such as `skipUnknownTags` with explicit `rules` entries. Delete false switches and keep existing rule levels. If any switch remains, Output reports `configuration.invalid` and the editor uses defaults for that project until you save the correction.

## Rules at a glance

| What the extension checks                                                                   | Default | Strict  |
| ------------------------------------------------------------------------------------------- | ------- | ------- |
| Type mismatches, invalid Boolean bindings, invalid event listeners and misplaced directives | Error   | Error   |
| Missing global `HTMLElementTagNameMap` entries for generic components                       | Error   | Error   |
| Unclosed tags, invalid CSS and mismatches between Lit property options and TypeScript types | Warning | Error   |
| Unknown tags, properties, attributes and slots, plus missing component imports              | Off     | Warning |
| Unknown event names                                                                         | Off     | Off     |

If **Problems** shows `no-missing-generic-element-type-definition` on a tag registration, [declare the tag in the global `HTMLElementTagNameMap`](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/parity.md#generic-element-registration). This lets TypeScript determine the type arguments for property bindings, even when the class has defaults.

To catch misspelled event names, add `"no-unknown-event": "warn"` to `rules`. See [all 24 rules and their default levels](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/parity.md#rule-matrix) for the full list.

## Switching from lit-plugin

Keep [lit-plugin](https://marketplace.visualstudio.com/items?itemName=runem.lit-plugin) if you need the classic TypeScript service. With Native Preview, this extension checks local components and installed packages. In our [VS Code comparison](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/parity.md#choosing-a-vs-code-extension), both extensions caught the counter error above. On a Material Web button, only the TS7 extension flagged a numeric ID bound to the inherited `.value` property and showed that it expects a string.

In strict mode, a missing registration import can offer a Quick Fix for an existing tag. The fix requires a confirmed registration. Completion can also use an explicit manifest definition or a labelled inference from types. If several routes compete, choose the module manually.

## Missing results?

- **No template errors** — Check the selected SDK and `server.ready`. For `project.unavailable`, check that your file belongs to the TypeScript project.
- **Results disappear while editing** — If you use `onSave`, save the file. If `analysis.failed` persists, restart the TypeScript server.
- **TypeScript could not synchronize project files** — After repeated attempts, Lit offers **Restart TS Server** once per connection. Restarting affects all projects in this window. You can restart the same connection even after editing files or a successful analysis. If the original connection is no longer active, Lit explains why it skipped the restart. You can still run **TypeScript: Restart TS Server** from the Command Palette. The other button opens [TypeScript issue 66082 about new files shared by two projects](https://github.com/microsoft/TypeScript/issues/66082).
- **Only some checks run** — Look for `analysis.incomplete` or `discovery.incomplete` in Output. Set the logging level to `verbose` to see which checks were skipped.
- **Your settings have no effect** — Look for `configuration.invalid` in Output. The editor uses defaults until you fix and save the configuration.

See [troubleshooting](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/packages/vscode-extension/README.md#troubleshooting) and [known limitations](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/parity.md).
