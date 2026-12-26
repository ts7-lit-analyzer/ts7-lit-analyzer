# analyzer-core

`@ts7-lit-analyzer/analyzer-core` checks Lit templates for the CLI and VS Code. It builds a component registry with `cem-analyzer-ts7` and uses the TypeScript 7 checker to compare binding values with their targets in the same project and snapshot.

## Analyze a file

From the repository root, [build the workspace](../../README.md#build-from-source) and install the counter fixture's dependencies.

```sh
pnpm fixtures:reference
```

Run this example as an ES module from `packages/analyzer-core`. The [fixture](../../tests/fixtures/reference/apps/playground/inputs/src/incompatible-type-binding.ts) passes a number to `.count` in the first template and a string in the second.

```ts
import {resolve} from 'node:path';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '@ts7-lit-analyzer/analyzer-core';

const registry = await createRegistrySession({
  mode: 'consumer',
  currentDirectory: resolve(
    '../../tests/fixtures/reference/apps/playground/inputs'
  ),
  configFileName: 'tsconfig.json',
  eagerness: 'lazy',
});

try {
  const templates = createTemplateAnalysisSession(registry);
  const result = await templates.analyzeFile(
    'src/incompatible-type-binding.ts'
  );

  console.log(result.diagnostics);
  console.log(result.issues);
} finally {
  await registry.dispose();
}
```

Expect one `no-incompatible-type-binding` error on the second `count` and an empty `issues` array. Always check both lists. `diagnostics` contains rule violations, while `issues` identifies checks the analyzer could not complete.

## Work with a project

Keep one registry per TypeScript project. Reuse it across requests and dispose of it after the last operation. Pass `{signal}` to `analyzeFile` or `analyzeFiles` to cancel a request. Native calls already in progress can still finish.

| Task                                     | API                                                                                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check several files together             | `templates.analyzeFiles(fileNames)` checks the batch against one registry generation and returns results in input order.                                  |
| Analyze unsaved edits                    | Pass the changed files to `registry.update(overlays)` before analysis. Call `registry.removeOverlays(fileNames)` to return to disk or configured content. |
| Query markup                             | `templates.complete`, `templates.hover` and `templates.definition` take a file name and a UTF-16 offset in the original source.                           |
| Connect to an existing TypeScript server | Use `connectToServer(pipe)` from `@ts7-lit-analyzer/analyzer-core/server`. The host synchronizes files and routes requests to projects.                   |

A lazy registry loads component details on demand. This can advance the registry generation even within one snapshot. Refresh stale results before reusing them. See the [component registry guide](../../docs/component-registry.md) for lookup and snapshot ownership.

### Before the first analysis

An editor can call `possibleTemplate(text, offset)` from the package root to decide whether a request should wait for startup. The function scans source tokens synchronously at a UTF-16 offset without opening a project. It recognizes unfinished template text, nested literals and text after a substitution.

An untagged literal or an unrelated tag can also return `true`. Only the current program can establish template identity. Once analysis is available, use its verified ranges and feature queries directly.

### Retrying completion while typing

The package root exports synchronous helpers that work on text without opening a project.

- Use `markupCompletionPrefix(line, start, end)` with the updated line and the half-open UTF-16 span of one inserted character. A match gives the kind and column to track. For example, typing `i` after `@` starts an event at the `i`. A lone `?` starts a toggle after the modifier.
- Omit `end` to check a caret at a possible empty ordinary assignment, including after a lone opening quote. Whitespace after `=` can precede another attribute.
- Use `isMarkupCompletionContinuation(text)` to check further input, including `.ch` in `@item.ch` or digits in a value. Use `isMarkupCompletionName(text)` for a complete bare name.

These hints can also match unrelated text. Before displaying a list, check the current template, candidate kind and replacement range with `templates.complete`.

### Reading markup documents

`result.documents` contains both HTML templates and [Lit SVG fragments](../../docs/svg.md). A fragment has `document.svgFragment === true`. An inline `<svg>` stays in its enclosing HTML document.

For individual elements and bindings, check `namespace === 'svg'`. The document flag alone cannot distinguish an SVG `<a>` from an HTML `<a>` inside `<foreignObject>`. The core resolves the two anchors against separate DOM types in the same project snapshot.

### Closing a tag

After analysis, call `await templates.closingTag(fileName, offset, {signal})` with the original UTF-16 position immediately after a newly typed `>`. It returns a zero-width source edit such as `{range: {start: offset, end: offset}, newText: '</x-card>'}` for an unmatched static opening tag. It returns `undefined` for unsafe positions, cancellation and files without a current cached result. It never starts analysis or changes the source. Check the editor version before using the edit.

For an empty name after `</`, call `templates.complete`. Use the item's `insertText` and `range` to preserve an existing `>`.

### Format HTML indentation

After analysis, call `await templates.formatHtml(fileName, {insertSpaces: true, tabSize: 2}, {signal})`. The result contains only indentation edits in original UTF-16 offsets. Check the source version before applying them. To limit edits, pass a half-open source `range` alongside `tabSize`. Include the whole indentation and at least the first character of the structural token.

Pass other edits to be applied at the same time as `concurrentEdits`, using the same original offsets. A change to leading whitespace on the opening backtick's line becomes the new base indentation. An ambiguous base or a conflict with template markup yields no HTML edits. Neither a cache miss nor a stale result starts analysis.

The operation accepts tab sizes from 1 to 16. The total requested indentation across selected lines, including unchanged prefixes, is limited to 1,048,576 UTF-16 units. Exceeding either limit returns an empty list. See the [editor guide](../vscode-extension/MARKETPLACE.md#format-html-indentation) for supported lines and protected regions.

### Projecting edits

Choose a document from `result.documents` (HTML and SVG) or `result.cssDocuments` (CSS and SCSS). Call `templates.projectEdits(result, document, edits)` on the same session to map virtual edits back to source. Each edit uses a half-open UTF-16 range in the virtual document.

Keep edits within exact static text. Expressions, escaped characters and names projected from Lit literals are protected. On success, check the source version before applying the returned edits. On failure, inspect `reason` and discard the batch. If the result is stale, analyze the file again.

### Query markup quick fixes

Pass the original UTF-16 selection to `templates.codeActions`. A caret can touch either edge of a finding. Nonempty selections use half-open ranges.

```ts
const actions = await templates.codeActions(fileName, {start, end}, {signal});
for (const {title, source, range, edits} of actions) {
  console.log(title, source, range, edits);
}
```

Each immutable `MarkupCodeAction` identifies one current diagnostic by its rule ID (`source`) and original `range`. The `edits` array is one complete batch of `{range, newText}` entries for that file, already mapped to source. A matched pair like `<x-crad></x-crad>` can have two edits. If the user selects an action, check that the source and contributing project inputs are still current and apply all edits together against the original text. Query again after any changes. Cancellation or supersession rejects the query.

Only active, unsuppressed findings can produce actions. Name corrections require a unique case correction or one insertion, deletion, substitution or adjacent transposition backed by the receiving element's metadata. A spelling fix can leave an unrelated value error. The [editor guide](../vscode-extension/MARKETPLACE.md#apply-a-quick-fix) covers the supported bindings. Inexact ranges, ambiguous names, duplicate assignments, invalid selections and uncertain markup yield no correction.

## Index markup references

The [legacy iterator](https://github.com/runem/lit-analyzer/blob/a518bf7c84ac338a7e8ab3db9dad006c06144426/packages/lit-analyzer/src/lib/analyze/lit-analyzer.ts#L82) took a TypeScript `SourceFile` and returned references tied to that program. To migrate, open a TS7 registry for the project and await `templates.indexFile(fileName)` for each consumer file. Supply a project path instead of a classic compiler object. The index contains plain data that you can store after disposal.

```ts
import {
  createRegistrySession,
  createTemplateAnalysisSession,
  type MarkupIndexResult,
} from '@ts7-lit-analyzer/analyzer-core';

export async function collect(currentDirectory: string, fileName: string) {
  const registry = await createRegistrySession({
    mode: 'consumer',
    currentDirectory,
    configFileName: 'tsconfig.json',
    eagerness: 'lazy',
  });

  try {
    const templates = createTemplateAnalysisSession(registry);
    const index: MarkupIndexResult = await templates.indexFile(fileName);
    return JSON.stringify(index);
  } finally {
    await registry.dispose();
  }
}
```

Each immutable `MarkupIndexResult` contains `fileName`, `projectId`, `snapshotId`, `generation` and a readonly `entries` array in source order. Each `MarkupIndexEntry` identifies a `tagName`, `name`, `namespace` (`html` or `svg`) and `kind`. An opening tag contributes at most one reference. Repeated occurrences have separate entries.

| Legacy entry          | Template example       | TS7 `kind`          |
| --------------------- | ---------------------- | ------------------- |
| `NODE-REFERENCE`      | `<x-card>`             | `tag`               |
| `ATTRIBUTE-REFERENCE` | `.itemCount=${n}`      | `property`          |
| `ATTRIBUTE-REFERENCE` | `label="Inbox"`        | `attribute`         |
| `ATTRIBUTE-REFERENCE` | `?is-active=${active}` | `boolean-attribute` |
| `ATTRIBUTE-REFERENCE` | `@changed=${listen}`   | `event-listener`    |

Use `source.slice(entry.originRange.start, entry.originRange.end)` for the original spelling, excluding binding modifiers. Ranges are half-open UTF-16 offsets. For every occurrence, visit `[entry.target, ...(entry.additionalTargets ?? [])]`. As with `definition`, each target gives the canonical `fileName`, full `range` and `identifierRange`. An inherited attribute may select a field in a base class's `.d.ts` file. The index does not follow declaration maps.

Code declarations take precedence over named JSDoc for tags and members. Events require matching documentation or a verified dispatch. A property with the same name is insufficient. A constructor assignment, an `observedAttributes` string or a `static properties` entry alone may lack a declaration target. The index skips uncertain names, escaped or synthetic name ranges, presentation-only hints, closing tags, values and stylesheets. A missing entry means no reference was established. An index cannot establish that a rename is safe.

An optional `exportName` on a target cannot establish an import path on its own. Consult the component's [`consumerProvenance`](../../docs/component-registry.md) and independently verify that the module exposes the intended declaration through a public path available to this consumer.

For repeated queries, keep the registry open and index again after `registry.update(overlays)` or `registry.removeOverlays(fileNames)`. Lazy enrichment can change the generation even within a snapshot. Pass `{signal}` as the second argument to cancel. A cancelled or superseded request rejects as a whole. [The offline consumer](../../tests/installed-consumer.ts) exercises cancellation, recovery and stored results through the installed package.

## Resolve a definition through a declaration map

Call `resolveDefinition` on the server project that owns the template. Pass the origin filename, UTF-16 offset, your implementation of the `NavigationHost` type from `@ts7-lit-analyzer/analyzer-core/server` and a cancellation signal. Core queries that project's template session and checks each mapped location in isolation. The point and index APIs continue to return canonical targets.

```ts
const finish = await project.resolveDefinition(fileName, offset, host, signal);
if (finish && isCurrent()) {
  return finish();
}
```

Provide a fresh host for each request. Capture each canonical input in `declaration`. In `matches`, compare the project's text with the live buffer or, for a closed file, the current disk contents. The [VS Code adapter](../vscode-extension/src/host/navigation-files.ts) bounds that disk read by the size of the project's text plus an optional UTF-8 BOM. Authorize each supplemental `input` against its own declaration before reading. VS Code permits at most 32 supplemental files and 8 MiB of supplemental reads per request, including at most 1 MiB per map and 2 MiB per original source.

To reuse verified inputs across requests, supply a stable `cacheDomain` symbol shared only by hosts that assign identical stamps to the same file revision and buffer lifetime. Include physical identity, file revision, buffer lifetime and version in each stamp. Omit the symbol to disable reuse across requests. Core skips repeat content comparisons only for the same project, view, domain and freshly acquired input identity. At delivery, `refreshBuffers` and `current` must synchronously recheck the inputs and allowed roots.

Call `finish` synchronously after checking the origin document and project ownership. An obsolete request yields no links. Other requests return the original `originRange` in UTF-16 offsets and ordered targets with a `fileName`, full `range` and exact `identifierRange` in zero-based lines and UTF-16 columns. Core attempts mapping for the first 64 targets, retains independent canonical fallbacks and caches up to 128 declaration stamps and verified locations combined. Each reuse requires current host authorization.

## Rule policy

Pass options as the second argument to `createTemplateAnalysisSession`. The session reads them once at creation. Hosts can use `@ts7-lit-analyzer/analyzer-core/project-settings` to read the shared profile from `tsconfig.json`. Its `ruleLevel(id, input)` validator accepts project values. Hosts that used the optional third argument must [convert command-line arguments before validation](../../docs/cli-migration.md#update-a-host-using-rulelevel).

| Option                                                    | Effect                                                                                                                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strict`                                                  | Selects the [strict rule profile](../../docs/parity.md#rule-matrix) when true. The default profile applies otherwise.                                                 |
| `rules`                                                   | Overrides individual levels with `off`, `warn` or `error`. Unknown IDs and invalid levels fail at creation.                                                           |
| `htmlTemplateTags`, `cssTemplateTags`, `scssTemplateTags` | Recognize additional tags by exact spelling, including dotted names. Assign each name to one language only.                                                           |
| `htmlData`                                                | Adds attributes, values and events globally or by tag. Custom values and event names are case-sensitive. This data cannot establish component types or registrations. |

To suppress diagnostics for one element and its HTML descendants, put `<!-- @ts-ignore -->` before it in the same sibling list. Whitespace and comments can intervene. Nested templates, declaration checks and coverage issues remain independent.

## Adding a rule

1. Create `rule.ts` and `rule.test.ts` in `src/template/rules/<rule-id>/`. The [slot rule](src/template/rules/no-unknown-slot/rule.ts) shows how to request metadata for lazy discovery.
2. Use `defineRule` to set `id`, `defaults`, `strict` and any required metadata. Keep shared facts in `src/template/semantics/` and the decision, message and original UTF-16 range in the rule. Include the document with template findings so suppression works.
3. Register the rule in [builtins.ts](src/template/rules/builtins.ts). Add its ID to the [project settings table](src/project-settings/index.ts) and the [editor schema](../vscode-extension/src/project-settings.schema.json). The tests compare both lists with the built-in rules.

Use `create` for independent visitors. Keep mutable state inside this factory so each file and snapshot gets fresh state. A `binding` visitor sees the original part, `write` runs after structural checks and `value` receives shared facts from the current checker.

For checks that compete for a single diagnostic, use `syntax`, `directive` or `attribute`. Return a finding or `undefined` synchronously. The first match in registration order wins even when its level is `off`. Test that disabling the winning rule suppresses its message without triggering a fallback.

### Test a rule

Write one case per entry. The test helper runs each case in a fresh project with only that rule enabled, once in eager mode and once in lazy mode.

```ts
import {markup, testRule} from '../../../../test/rule-fixture.js';

testRule('no-expressionless-property-binding', {
  valid: [markup('<input .value=${"ok"}>')],
  invalid: [
    {
      code: markup('<input .[|value|]="text">'),
      message: "Binding 'value' requires an expression.",
    },
  ],
});
```

In each invalid case, use TypeScript FourSlash-style markers `[|...|]` around the exact range of one expected diagnostic. Here the range covers `value` and excludes the dot. Valid cases have no markers and must produce no diagnostics.

From the repository root, run `pnpm --filter @ts7-lit-analyzer/analyzer-core test:integration src/template/rules/` to prepare the fixture and run all rule examples. Put precedence, suppression and multiple findings in the [integration tests](../../tests/lit-rules.test.ts) and run them with `pnpm test:integration`.
