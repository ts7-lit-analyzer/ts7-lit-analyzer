# Lit analysis with TypeScript 7

The CLI and VS Code extension use the same rules to check Lit templates. For property bindings, both ask the TypeScript 7 checker whether the expression is assignable to the target property.

For planned changes to discovery, see the [incremental discovery proposal](incremental-discovery.md). This page describes the current implementation.

## Editing responsiveness

**Analysis must never make ordinary editing wait.** Typing, deleting a method, pasting, renaming, undoing and redoing must stay responsive even when the change invalidates the entire project. This is a design constraint for every editor feature. See the [editing contract and verification plan](incremental-discovery.md#editing-must-stay-responsive) for the target and current gaps.

## Goal and scope

The analyzer checks Lit templates in TypeScript projects. It discovers component APIs from source files and installed dependencies, including declarations and JavaScript. Discovery reads code without executing it.

The first release targets the developer experience of `lit-analyzer` and `lit-plugin`. JavaScript-first projects and a browser host are outside the project's scope. We may support other frameworks in the future. The [compatibility guide](parity.md) distinguishes verified behavior from remaining gaps.

## Architecture

Arrows show workspace dependencies. Each host calls the core independently.

```text
analyzer-cli     ──┐
                   ├──▶ analyzer-core ──▶ cem-analyzer
vscode-extension ──┘
```

The [CLI](../packages/analyzer-cli/README.md) checks saved files in a configured project. The [VS Code extension](../packages/vscode-extension/README.md) also sees unsaved edits and can withdraw results as soon as a document changes. Sharing [analyzer core](../packages/analyzer-core/README.md) gives both hosts the same binding decisions for the same project inputs and rule settings.

The discovery engine can run on its own. It describes the public API of a component from registrations, declarations and metadata. Core uses that evidence to check a template. This separation is what lets the analyzer flag a misspelled property even when many templates use the same spelling.

Some responsibilities still overlap. For example, discovery extracts tagged templates and the editor scans text while the project starts up. The [known deviations](known-deviations.md) explain why these paths exist and which changes [#43](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/43) proposes.

## Shared semantics in analyzer core

A rule and a language feature often ask about the same binding. For example, an attribute can have a public alias that differs from its property name. The diagnostic needs the property's conversion settings, hover needs its documentation and Go to Definition needs the declaration. All three depend on the same mapping from attribute to property.

The target design separates the facts about a binding from the decisions each caller makes. The arrows below show the flow of information within one project snapshot.

```text
Template documents      Component registry      TypeScript checker
         └───────────────────────┼────────────────────────┘
                         Shared Lit semantics
                    ┌────────────┴────────────┐
             Rules and rule engine      Language features
                    │                         │
                Diagnostics       Completion, hover, definition
```

A confirmed attribute name can support completion and navigation even when the analyzer lacks enough information to check a value. Conversely, suppressing a diagnostic leaves the declaration available for navigation. Each caller requests the facts it needs. A completion request need not wait for unrelated checks.

Core shares native, alias and event target evidence across rules and language features. The [HTML vocabulary](../packages/analyzer-core/src/template/semantics/html-data.ts) indexes global attributes and each tag's own attributes separately. A native tag must resolve in the project's DOM map before its local names can establish a binding. The vocabulary supplies HTML spelling, documentation and conversion. For example, `datetime` and `dateTime` both name the text attribute on `<time>`. A property binding such as `.dateTime` keeps its exact spelling and needs the checker's write type. [BD-7](known-deviations.md#bd-7-rules-and-language-features-resolve-some-facts-separately) describes the remaining metadata limits.

### Verifying Lit exports

[Core](../packages/analyzer-core/src/template/semantics/lit-exports.ts) reuses the declaration recorded during template extraction for tags and resolves the callee symbol for directives. Both paths check the declaring module against package metadata in the current TypeScript program.

An object typed as a module can expose the same member symbols. For [qualified references](parity.md#namespace-imports-and-re-exports), core traces each receiver through parentheses, non-null assertions, `satisfies` and immutable aliases to a namespace import or a resolved `await import('…')` with a literal specifier. A cycle, mutable alias or borrowed type leaves the origin unverified.

The [language selector](../packages/analyzer-core/src/template/language.ts) also accepts explicitly configured tags. The [placement rule](../packages/analyzer-core/src/template/rules/no-invalid-directive-binding/rule.ts) needs a verified directive and the receiving part. Recovering a rendered value additionally requires a supported declaration and enough information about the arguments. These checks do not emit TypeScript call diagnostics.

## How a binding is checked

1. **Select the files to check.** The CLI selects saved files in one configured project. VS Code checks open project files and includes unsaved changes. Other files in the program can supply component types and registrations even if the host never asks to check their templates.
2. **Locate the binding.** The core recognizes Lit tags through imports, aliases and re-exports. It also accepts configured tag names. It builds virtual markup and stylesheet documents and maps their contents to UTF-16 offsets in the original file. Each markup element and its bindings share a namespace. [Lit SVG fragments](svg.md) start in SVG, while HTML templates enter SVG at `<svg>`.
3. **Resolve the target.** The core uses the project's `HTMLElementTagNameMap` or `SVGElementTagNameMap` to distinguish native elements such as HTML and SVG anchors. For custom elements in HTML, the [component registry](component-registry.md) supplies the tag and its members. With lazy discovery, the core requests details for the components the selected templates use. An installed package can supply property types through declarations and attribute names through JavaScript or a Custom Elements Manifest. A type printed in a manifest cannot replace a checker type.
4. **Apply the rule.** A property write can use the setter type even when the getter returns a different type. An attribute binding can depend on how Lit converts text into a property value. Each [rule](../docs/adding-a-rule.md#adding-a-rule) decides when to report a problem and which source range to highlight.
5. **Return results.** The core separates diagnostics from checks it could not complete. The CLI can fail a run on incomplete coverage. VS Code reports coverage gaps in Output and displays diagnostics in Problems.

Discovery can find a component registered in another file even if the template never imports it. The optional missing-import rule checks static import paths separately. Neither check can prove that the registration module runs at runtime.

### Installed factories

In an embedded session, discovery can pair a public ES module export with a callable declaration over a local class. It checks the declaration path and the installed export using observed package files after component recovery has had priority. The snapshot reader can look up the paired implementation under the current lease. No extra source enters the TypeScript program or the public component records.

Core interprets this evidence for [element directives](./parity.md#installed-element-directives). It parses the installed text without executing it and checks the consumer's selected signature, constructor, Lit identities and update type in the same snapshot. A missing wrapper alone cannot establish an outcome or supply an operand for assignability.

### Why a valid binding can look wrong on hover

Suppose `<x-counter>` has a `count` setter that accepts `number | string` and a getter that returns `number`. The binding `.count=${"42"}` passes because the setter accepts strings. Hover over `.count` shows both accepted types. Hover over the corresponding HTML attribute still uses the getter's `number` type.

Both hover APIs use [the binding target](../packages/analyzer-core/src/template/semantics/targets.ts) from the current checker snapshot. If the write type is unavailable, hover can display a known read type. A getter without a public setter or a `readonly` field has a read-only indication. An unresolved generic alone supplies no such evidence. Assignment checks still report incomplete coverage when they cannot establish the write type.

## Project and snapshot ownership

| Host    | TypeScript connection                                                                 | Project lifetime                                                                                                      |
| ------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| CLI     | The core starts a TypeScript client for the registry session.                         | The CLI disposes the session when the command finishes.                                                               |
| VS Code | The core connects to the API pipe of the server managed by TypeScript Native Preview. | Projects share the connection. Each has its own registry, template session and access to a specific program snapshot. |

**Both types in an assignability check must come from the same project and snapshot.** A snapshot identifies a version of the TypeScript program. A registry generation identifies the component information available for that version. Loading more member details can advance the generation without changing the snapshot.

Core can query the active program before an eager session publishes its first registry view. A lazy session first needs a scope. A position selects the deepest containing node, while an exact range can select the complete call around it. Discovery reuses the nodes registered during template extraction and owns opaque references. Core resolves both operands and calls the checker within one snapshot lease. An overlapping update can replace the active program while that comparison finishes on its original checker.

A batch checks its files against one final generation. If a competing refresh replaces that view, the old operation cannot publish its results. The core keeps the snapshot alive until pending reads finish, even if the caller cancels the request. A new snapshot resolves any reusable member references through its own checker.

### Contextual property writes

Lit accepts substitutions as `unknown`, so TypeScript can infer `string[]` for both `['back']` and `['typo']` in a template. For a property typed `('back' | 'search')[]`, the ordinary type comparison rejects both. After such a failure, the [property rule](../packages/analyzer-core/src/template/rules/no-incompatible-type-binding/rule.ts) can ask TypeScript to check the literal in an assignment context. An in-memory copy replaces just the substitution expression with a write such as `((null! as MyHeader).leftIcons = (['back']))`. The original expression keeps its lexical scope and narrowing. The assignment is never emitted or executed.

This is the sole exception to checking every binding on the published program. After all file groups finish their rule passes, [core](../packages/analyzer-core/src/template/semantics/contextual-writes.ts) submits the eligible sites together. The embedded owner derives [one private layer](../packages/cem-analyzer/src/session/file-layer.ts) from the current final snapshot on its existing client. Both operands must resolve on the layer's checker. Core verifies the class and write declaration at their mapped UTF-16 locations and requires a positive assignability result with no compiler errors affecting the assignment. A rejected or unverifiable write keeps the original diagnostic. No generated locations, diagnostics or semantic references reach the host.

Each owner serializes layer reads. An identical set of changed files and exact contents on the same base can reuse the child. Changing the selection or editing a consumer or its target can require another update. An edit that replaces the base retires the layer even if history retains that base. A superseded reader holds its leases until pending work settles and cannot publish an answer. If releasing the layer fails, the parent still follows the retention policy. Shutdown drains readers and attempts all remaining releases before closing the client. The [checker study](research/2026-12-26-contextual-property-checks.md) describes the cost of updating multiple files together and the SDK limitations.

The [supported cases](../tests/inline-property-literals.test.ts) cover direct array and object literals, parentheses, spreads and inline const assertions under a fixed-result Lit HTML tag. The receiver needs a unique global tag mapping or a verified local class in the same file. The non-generic component can declare the annotated field or setter itself or inherit it from another non-generic class. This includes a concrete class exposed by a mixin constructor. Core checks the receiver and the effective member against their own files, source text and mapped spans. A second declaration on an inherited member blocks recovery unless it is the getter paired with the setter. TypeScript supplies the effective field type under either setting of `exactOptionalPropertyTypes` and the parameter type for setters.

Generic declaring classes, structural signatures, configured custom tags, unchecked or suppressed files and overlapping sites retain the ordinary result. The same applies inside a generator without an explicit return type. Giving `yield` a contextual type there could change the inferred input of `next()` at another site. Only compiler directives in comment trivia suppress the recheck. Text inside strings and template segments can contain the same examples safely. A named widened array or stored readonly tuple keeps its actual type. A successful ordinary comparison is final, so the recheck will miss excess-property errors on already assignable objects.

### Continuous editor observation

An unsaved change to a component's public type can invalidate a binding in another open file. The extension tracks the documents and dependencies that contribute to each project, including changes on disk.

- **On edit**, the extension withdraws stale results. With `onType` it schedules checks as you type. With `onSave` it waits until you open, close or save an eligible file.
- **Before analysis**, the core checks that the server's program reflects the expected inputs. An edit confined to one template can reuse existing component information. Changes to imports, registrations or public types can require a wider check. If the extension lost track of changes, the analyzer verifies the project's inputs again before reusing results.
- **Before publishing**, the extension checks project ownership and document versions again. It discards stale replies. An early completion can be available while diagnostics are still pending.

For [markup folding](../packages/vscode-extension/MARKETPLACE.md#fold-markup), the editor keeps pairs of source offsets with the accepted diagnostics for each open file. Core projects the pairs from parsed tags during publication. A folding request checks that every contributing document is still current and translates the offsets to lines. It never advances a pending analysis, even if an older template has left the feature cache.

To investigate an unexpected refresh, [trace one edit in Output](editor-acceptance.md#read-one-edit-in-output).

### Project rule configuration

Both hosts read the `ts7-lit-analyzer` entry in `compilerOptions.plugins` as configuration. They share the rule profile, overrides and template tag lists. The CLI also accepts command-line overrides and custom HTML data. VS Code settings control scheduling and logging.

Invalid rule settings stop the CLI. VS Code logs `configuration.invalid` and uses defaults for the affected project until the configuration is fixed and saved.

## Testing and packaging

- **Shared behavior.** The cross-host tests compare CLI diagnostics with VS Code Problems on the same saved project. The [editor checks](../packages/vscode-extension/README.md#local-verification) also exercise unsaved changes in an isolated Extension Development Host.
- **Distribution.** Packaging tests install the package archives in a standalone project and the VSIX in a clean editor profile. The VSIX bundles the core, discovery engine and TypeScript JavaScript client. Native Preview supplies the server.
- **Performance.** Use the [measurement guide](performance.md) to compare work and latency before and after changes to discovery, analysis or editor updates.

## Planned work

See the [accepted specifications](../openspec/specs/) for current requirements and [OpenSpec changes](../openspec/changes/) for proposals and implementation tasks.
