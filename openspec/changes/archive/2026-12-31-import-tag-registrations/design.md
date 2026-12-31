# Registration imports for tag completion and Quick Fix

## Context

The registry already exposes a unified lookup. Project registration records carry absolute declaration and registration file names, ranges, scope and strategy before member enrichment. Direct dependency evidence from #110 supplies package ownership, candidate routes and revisions. The same installed component can appear in both sources.

Today `markup-features.ts` adds project names first and skips matching dependency names. Its selected-item branch checks consumer reachability. `BindingContext.dependencyRoute()` alone does not perform that last check. VS Code resolves the displayed detail and inserts just the tag. Existing Quick Fix commands use single-use handles and current diagnostics.

## Goals / Non-Goals

**Goals**

- Derive a serializable edit from existing evidence on demand. Share source selection, duplicate checks and insertion logic across the two actions.
- Preserve inexpensive name listing, member laziness, existing fixes and the independent diagnostic policy.

**Non-Goals**

- No new registration index, package scanner, persistent plan cache, general module resolver or framework factory analysis.
- No changes to CLI output, rule defaults, diagnostic handling of dynamic imports, package manifests or other files in the user's project. No organize-imports or fix-all action.

## Decisions

### Select one route after looking up the tag

Keep the name list read-only. Move the selected-tag eligibility check out of the dependency-only branch so a tag already present in the registry can still receive a plan. Reuse the same core operation for the requested Quick Fix occurrence. Never plan every name on each keystroke. Pending name-only responses during a server check carry no edit authority.

Use existing class, site, scope and physical ownership evidence. Merge duplicate observations of the same tag, class and execution site. A map and a decorator may corroborate one class. Distinct executable sites remain distinct even in one file. Reuse supported unconditional global registration recognition including compiled helpers. Withhold an edit if eligibility cannot be established. Do not query the Lit factory implementation or enrich members to select an import.

- **Local module.** Use the executable registration's file. For a consumer in `src/views/page.ts`, a class in `src/card.ts` and a bootstrap in `src/register.ts`, the candidate is `../register.js` under ordinary TypeScript ESM emit. Compute it from the consumer directory, normalize separators, add the relative prefix and choose the supported emitted extension. Check the actual consumer mode, resolution and target identity with TS7. Require a runtime-capable source within the same project and package. Reject ambiguous emit, self-import and a bootstrap that would read a class from the consumer before initialization.
- **Installed module.** Being in the program does not prove local ownership. Reuse #110's consumer-specific public route, physical installation and revision checks even when another file already imported the tag. Never derive paths into an installation or through another package. Reuse the existing owner-specific reachability policy for positive evidence and strict checks for map inference. Do not use a relative fallback if package selection fails.

Require a fresh route for both actions. A confirmed registration can support either. A verified CEM definition alone and labelled map inference are completion-only. A missing-import diagnostic may exist without a safe import. Preserve the existing diagnostics and suppression checks rather than deriving findings from edit availability.

### Resolve the first runtime import

Keep the TS7 usage-site mode when an ordinary import is available. Otherwise require an existing external module according to TS7. Use the snapshot's implied format for Node resolution. For Bundler, ordinary ESM and Preserve inputs use import conditions unless the file has an explicit CommonJS format. The [first-import comparison](../../../../docs/research/2026-12-31-import-evidence.md#choosing-the-first-registration-import) shows why the raw format alone can select the wrong export. Keep the same resolver and destination checks in both cases. Adding a first import to a global script could hide its declarations.

### Check dynamic arguments for the selected external provider

During edit resolution, retain the literal fast path for `import()` and `require()`. In the existing static traversal, batch nonliteral arguments through the same snapshot's checker and match string literal types and union members against the selected package, its subpaths and root. A match can veto eager insertion without proving execution. An unrelated choice or an unconstrained string alone leaves the route eligible. A loader that receives the package name only at runtime can therefore still lead to an eager import.

Keep local, inferred map, reverse cycle and diagnostic checks unchanged. [#111](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/111) covers shared reachability, unreachable statements and resolution through dynamic local paths and aliases. This edit check cannot determine whether a dynamic `./setup.js` loads the provider transitively.

### Plan a file-local insertion

Return the specifier, evidence kind, exact UTF-16 insertion edit and opaque comparison data tied to consumer, occurrence, registration and route revision. Keep native handles and editor objects out of results. Bind the document lifetime in the host. Quick Fix additionally pins the version and must confirm the occurrence and route again at execution. Comparing the proposed text alone misses redirected exports.

Adapt the experimental branch's insertion boundary and tests. Preserve BOM, shebang, leading comments, directive prologue, trailing comments, quote style and line endings. A template replacement and an import are separate source ranges. A module-level insertion must never be projected through virtual HTML. Reject unsafe spellings or boundaries. Preserve type-only imports and account for runtime edges that survive emit. Reuse existing Quick Fix handles and match the current diagnostic again before committing the edit.

### Share resolution with an acceptance command

Follow the [classic TypeScript extension](https://github.com/microsoft/vscode/commit/d99c218e9b2da6935d467a7566a3de49c406ce90). Assign a command to the original suggestion. Resolve only the selected tag. Keep the primary replacement fixed and return preview detail without additional edits. Use an opaque, single-use reference to extension-owned state. A caller cannot supply a specifier, range or text.

Cancelling a preview when the widget closes must not cancel the accepted command. Let the command adopt the pending lookup within a short grace period or start resolution on demand. A preview is never sufficient authority to edit. Recompute against the accepted document when the version changed. Require the exact tag at its original opening-tag anchor, the same provider and compatible evidence. Preserve the existing list guards. Do not silently switch a displayed route or introduce undisclosed inference.

### Revalidate immediately before insertion

Verify ownership, current context, duplicate suppression, eligible route, dependency inputs and insertion boundary. If typing advances the version during calculation, refresh against the current consumer while the same occurrence remains identifiable. Undo, deletion, conflicting edits, closure and lost ownership invalidate pending work. A manual import wins. Use a single editor edit with its own Undo boundaries. Never replay the tag or combine a command with additional text edits. Quick Fix retains its stricter document version and diagnostic checks.

### Extension Development Host prototype

Run `LIT_TEST_SHOW_WINDOW=1 pnpm --filter ts7-lit-extension exec tsx test/helpers/desktop-driver.ts e2e/run.ts --registration-probe` with the pinned Native Preview archive and keep the test window focused. The current probe exercises the real provider, including a controlled delay in development. Set `LIT_REGISTRATION_VSIX` to an absolute VSIX path to check ready local and package completions and Quick Fix in the installed extension.

The original feasibility experiment used a synthetic provider to isolate native `additionalTextEdits` and Undo from route discovery. The following observations describe that experiment.

On VS Code 1.140.0, accepting from the suggestion widget while resolution was pending cancelled the request. The editor kept the tag alone. Dismissing the widget changed nothing. With a ready edit, one Undo restored the prefix and removed the import. Direct Tab completion without the widget allowed the delayed edit to land. One Undo restored the prefix unless typing intervened, in which case it removed only the import. An intervening header change caused the editor to drop the edit.

Direct Tab followed by Undo before resolution restored the prefix without cancelling the request. An unguarded provider then left an orphan import. During resolution, observe Undo in the originating document and withhold the pending edit if seen. Dispose the listener on completion. This check preserved the prefix without an import in the probe. It does not cover edits already handed to VS Code.

## Risks / Trade-offs

- An import requires a separate Undo. Verify that undoing it keeps the accepted name and later typing.
- A resolved item can outlive its package inputs. Test changes between preview and execution, including a redirect with unchanged spelling.
- A package-owned type map can point to code that does not register the element → keep the inference label visible and exclude it from Quick Fix.
- Comparing all observed inputs on each keystroke would regress typing → revalidate selected items only and measure cold and repeated requests.
- A dependency rebuild may change the meaning of an unchanged specifier → test replacement, removal, restoration and a nearer installation without consumer edits.
- The previous experiment predates #110 → port useful boundary, editor and fixture cases selectively. Leave its installed-package verifier and independent input tracking behind.

## Migration Plan

Keep the current tag-only and ordinary Quick Fix paths usable throughout. Verify the shared plan, then enable each action behind its eligibility checks. Update user guidance only after desktop and installed-extension evidence. Reverting the action integration restores #110 behavior without a data migration.
