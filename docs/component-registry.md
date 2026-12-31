# Component registry

The CLI and VS Code use the registry to find the component behind a tag, resolve its attributes to properties and obtain the types that TypeScript needs to check a binding.

## Role

`cem-analyzer` discovers public component APIs, maintains the index for lazy collection and publishes read-only views. The `RegistrySession` in `analyzer-core` coordinates updates for one TypeScript project. Template analysis uses the same program and checker as discovery.

A component can come from another file or an installed dependency. Including it in discovery makes its API available to the selected templates. The host still decides which files to check.

For a full index, call `collect` on an eager session. In a lazy session, start with `collectScope` to index the selected files and their dependencies. Calling `collect` alone returns the current view without expanding that scope.

## Tags outside the TypeScript program

Tag completion also checks installed direct dependencies of the consumer, including development, optional and peer dependencies. It reads package metadata, manifests, declarations and supported registration syntax without adding program roots. A declaration or manifest can supply a name. Members and navigation still require ordinary discovery after a real import. The CLI and editor recognize an otherwise unknown external tag for diagnostics only with supported runtime registration evidence.

A public import route requires a unique provider and entry under the consumer's conditions. An entry can register the tag directly, declare its own CEM definition, or export the same class at runtime and reach its registration or definition. Named re-exports, aliases and unambiguous star exports preserve identity. Importing another component for side effects can make it reachable, but does not make the importer a candidate for that component. A side-effect-only barrel needs its own explicit CEM definition.

For registration and CEM evidence the index considers concrete exports. It does not expand patterns. A pattern targeting the component, competing routes, truncation or uncertainty about an import from the same provider can prevent a suggestion from carrying a route. Only the declaring package can supply the import. The consumer may already load the component incidentally through a different package. That intermediary cannot replace or veto the direct route. This can miss a hidden transitive import or an alternative barrel behind a pattern. The missing-import diagnostic still requires a complete reachability check. Inference from a global tag map requires full enumeration and a complete graph and is labelled separately.

Each installed package has its own path budget for this lookup. At 1024 distinct attempted paths the hosts report a size notice and indexing continues. An attempt beyond 4096 stops further reads for that package and reports incomplete coverage. Missing paths count and repeated requests for the same path count once. File size and total byte guards still apply. The CLI writes size notices to stderr separately from rule warning totals. Use `--fail-on-incomplete` to fail a check on incomplete coverage.

## Query discovery directly

Import the view and lookup functions from `@ts7-lit-analyzer/cem-analyzer` to build an index without loading the Lit analyzer. This example starts a consumer session in the project directory and checks an installed component.

```ts
import {
  createDiscoverySession,
  createRegistryView,
  memberDeclaration,
  resolveAttribute,
} from '@ts7-lit-analyzer/cem-analyzer';

const session = await createDiscoverySession({
  mode: 'consumer',
  configFileName: 'tsconfig.json',
});

try {
  const view = createRegistryView(await session.collect());
  const card = view.byTagName('x-direct');
  const field = card && resolveAttribute(card, 'appearance')?.property;
  if (card && field) {
    console.log(field.name, memberDeclaration(card, field.name));
  }
} finally {
  await session.dispose();
}
```

Pass each new result from `update` or lazy `enrich` to `createRegistryView`. A view keeps its snapshot ID, generation, overlays, issues and any observed importers or module-resolution fallback count. You can reuse the input arrays. The view shares the original `ProjectIdentity` object, component records and their nested evidence. Treat those objects as immutable. After disposal you can still inspect the view, but the closed session can no longer resolve semantic references.

`components()` returns all records in collection order. A tag lookup includes alternate and scoped registrations and returns the first matching record. For competing declarations, inspect each record's `registrations` and `declarationEvidence`. Lit analysis in core withholds ambiguous or scoped binding targets.

**Compatibility for the [indexing API audit](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/10).** Existing imports from `@ts7-lit-analyzer/analyzer-core` remain valid. Both roots export `createRegistryView`, the record lookup and coverage helpers below and the types `RegistryView`, `AttributeResolution`, `CapabilityStatus` and `MetadataCoverage`. With a shared installation of discovery, the functions are identical. Core sessions already return views and continue to own project coordination, overlay updates and the presentation of provisional documentation.

## Key entities

| To find                                           | Use                                                                                                                                                       |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A component by tag or declaration                 | `RegistryView.byTagName` or `byDeclarationId`. A miss returns `undefined`.                                                                                |
| A field, method or attribute                      | `findMember`, `findProperty` and `resolveAttribute` return the recorded member, field or attribute mapping.                                               |
| Inherited declarations                            | `superclassReference` gives the base class reference. `memberDeclaration` locates the declaring member.                                                   |
| Optional metadata                                 | `findEvent` and `findSlot` retrieve documented items. `optionalMetadataCoverage` distinguishes documented, undocumented, incomplete and uncollected data. |
| Its public API, registration and source locations | The returned `WebComponentRecord`. Its `declaration` follows the Custom Elements Manifest (CEM) format.                                                   |
| How the consumer imports the component            | `consumerProvenance` records import paths and export aliases. Re-exports and symlinks can lead to the same declaration.                                   |
| A property's read or write type                   | Core sessions use `memberType` and `memberWriteType`. Lazy discovery sessions use `getMemberType` and `getMemberWriteType`.                               |

**Check coverage before interpreting a missing member.** Use `capabilityStatus` separately for registration, semantics, attributes, events, slots and CSS.

| Status          | What to do                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `not-collected` | In a lazy session, pass a list of declaration IDs to `enrich` and look up the record in the returned view.                                 |
| `incomplete`    | Inspect `record.analysis.issues`. You can still use independently verified facts.                                                          |
| `complete`      | Collection finished for this capability. An empty list of documented slots, events or CSS parts leaves their runtime availability unknown. |

## Member configuration

For a Lit property named `readOnly`, use `findProperty(record, 'readOnly')`. To look up its default attribute, use `resolveAttribute(record, 'readonly')`. Attribute lookup matches the recorded spelling exactly.

| Lit configuration                 | Effective attribute                                                         |
| --------------------------------- | --------------------------------------------------------------------------- |
| Default mapping                   | The lowercase property name                                                 |
| Explicit alias                    | The alias replaces the default name and retains its spelling                |
| State or `attribute: false`       | No reactive attribute                                                       |
| Unresolved override in a subclass | The inherited alias is unavailable until discovery can resolve the override |

`memberConfigurations` records the origin and syntax of the mapping, including separate evidence for `type` and `converter`. Discovery never runs a converter. Even when conversion is unknown, the checker can still validate a direct property assignment.

## Declaration-backed dependencies

An installed package may declare a property in a `.d.ts` file and configure its attribute only in JavaScript. For example, a declaration can give `variant` its type while a decorator or manifest maps the attribute `appearance` to it.

| Source                        | What it establishes                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Consumer's TypeScript program | The declaring class, members, checker types and declaration locations                                        |
| Installed JavaScript          | Supported Lit decorators and static property maps, vanilla observed attributes and registrations             |
| Optional local CEM            | Explicit attribute names, field mappings and documentation for a matching package instance, module and class |

Discovery follows verified exports and inherited members, including supported bundled mixins. It inspects JavaScript in a temporary, isolated program without executing package code. Only serializable metadata returns to the consumer. Editing original source through a declaration map leaves the installed API unchanged until the package is rebuilt.

**When sources disagree**, a verified Lit rename or disablement wins. A unique manifest mapping can supply a missing name even when JavaScript is unavailable. Competing aliases with no decisive evidence remain unresolved. A manifest can document a standalone attribute without creating a property or a checker type.

Use `resolveAttribute` for the active mapping. To explain a decision, inspect `bindingEvidence`. A `confirmed` entry supplies a name, `disabled` records a verified opt-out and `unverified` means this source cannot establish the binding. Missing evidence makes no claim.

### Inherited attributes through a local mixin

The [field example](../tests/fixtures/reference/packages/metadata/src/fields.ts) declares `MixedField` with `extends withExtra(BaseField)`. TypeScript emits a base of type `Constructor<{active: boolean}> & typeof BaseField`. The installed JavaScript supplies the local helper and the Lit decorators. Discovery keeps `name` and the Boolean alias `is-ready` on both `MixedField` and the direct subclass `PlainField`. The new field `active` has no attribute mapping.

This check covers a module-local function that takes one base and returns its local subclass unchanged. The emitted constructor forwards its arguments and initializes simple instance fields with literals. The checker verifies the constructor contribution and checks for conflicts with the base, including consumer augmentations. A replaced helper, competing bases, a conflicting field or missing JavaScript leaves unsupported mappings incomplete. The declaration still supplies property types. A verified subclass can rename or disable a mapping.

### Finding a manifest

Discovery reads the `customElements` field in `package.json`. API callers can override the path per package through `metadata.manifests`. Use a relative JSON path inside the resolved package root and CEM schema `1.0.0`. The optional `metadata.allowRead` callback can restrict access further.

| Input                                          | Per file |   Total |
| ---------------------------------------------- | -------: | ------: |
| Manifests per recovery or editor preload       |   32 MiB | 128 MiB |
| Other supplementary package files per recovery |    1 MiB |   8 MiB |

A rejected manifest leaves independent implementation evidence available. A standalone host calls `update` with the current changes to pick up rebuilt artifacts. The editor watches them while the project remains active.

## Early editor documentation

VS Code can show names and descriptions from a local manifest before discovery finishes. These suggestions carry no checker types or navigation targets.

After discovery, the editor keeps documentation that matches the verified class or a verified ancestor. A confirmed mapping replaces a stale alias. A complete inventory of public fields can remove obsolete suggestions. A partial inventory leaves independent documentation available.

## Invariants

- **Identity.** The canonical module path and qualified symbol identify a declaration. Source ranges can move without changing that identity.
- **Views.** Each `RegistryView` is immutable. Lazy enrichment can advance the generation within a snapshot. Use the latest view even if some records keep their identity.
- **Types.** Both sides of an assignability check must resolve in the same project and snapshot. A `SemanticReference` is an opaque key. Only explicitly retained member references can survive a snapshot change. Reacquire expression references after a refresh. CEM type text is for display.
- **Cancellation.** Cancellation before commit preserves the previous view. After commit, the registry returns the new view even if cancellation arrives during cleanup. Native requests may still finish.

## Server snapshot ownership

The CLI uses `createRegistrySession` with its own TypeScript client. An editor host can share one connection across projects through `@ts7-lit-analyzer/analyzer-core/server`. Each project retains its own view and reader lifetime.

1. Connect to the running server with `connectToServer(pipe)`. Ask `defaultProject(fileName)` for the current association before calling `openProject`.
2. Call `refreshProject` with the complete next file selection. Supply `expected` text for open consumers and tracked dependencies, and use `isCurrent` to reject obsolete work. If the selection includes restored disk text, pass only open documents in `metadataOverlays`. Open a new project if the association changes.
3. Publish results only after checking all open consumers against the final generation. A failed refresh leaves the previous program and registry view together. On `ServerSynchronizationError`, recheck the association and allow TypeScript to catch up before retrying.
4. Release individual projects with `project.dispose()`. The connection owner calls `connection.dispose()` to release all remaining projects and close the pipe.

A closed file can still supply declarations or imports to another consumer. Before clearing a previous import issue, check `observedImporters` in the same view as `issues`. An empty issue list alone cannot tell you whether discovery revisited the file.

## Boundaries and intentional differences

- A superclass inside a dependency can retain both its package and canonical module, even through relative imports. Local bases carry a module and built-in bases carry a class name.
- Subclass documentation takes precedence over inherited JSDoc. Slots and CSS parts rely on documentation. Direct `this.dispatchEvent` calls can also supply event information. Discovery does not infer a public API from rendered markup.

## Where to look

See the [core package guide](../packages/analyzer-core/README.md) to start a session and the [architecture guide](architecture.md) for host responsibilities.
