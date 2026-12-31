# Design

## Context

Today discovery indexes the TypeScript program. Core's `tagNames` enumerates registrations in the current view, and both name rules consult semantic targets. The import rule walks from the template file and can lose visibility at a declaration boundary. Simply appending every dependency to the program would affect globals, checker identity and startup cost. The previous #82 draft starts from a semantic target, which a first-use tag often lacks.

## Goals / Non-Goals

**Goals**

- Answer which tags exist, which registrations a consumer can reach and which public paths deserve consideration using shared evidence.
- Keep the cost of checking a specific import off the per-keystroke path.

**Non-Goals**

- No import insertion, Quick Fix transaction, synthetic TS roots, substitute checker, execution of package code or independent audit of Lit internals.
- No binding types, navigation or rename inferred from external names. No general bundler simulation.

## Decisions

### Select packages from the consumer

Start at the validated consumer's owning package. Treat its declared dependencies, installed optional and peer dependencies and development dependencies as direct inputs. Resolve from the consumer under the active project conditions. Do not list node_modules, walk sibling workspaces or advertise transitive packages. A linked installation must pass the same identity checks as an installed copy.

In discovery, reuse package artifact access limits, supported registration strategies and manifest reading. Inspect explicit public exports, paired declaration and runtime entries and statically traceable re-exports. Respect package encapsulation. For packages without exports consider the resolved public root. Require full enumeration for inference. For verified registrations and explicit CEM definitions, consider concrete entries and reject conflicting patterns or missing evidence. Do not infer a specifier by reversing a private file path.

### Combine names without manufacturing components

Expose an immutable, consumer-scoped lookup alongside the semantic view. Combine project and package evidence by tag, physical installation and declaration or definition identity. Merge matching observations, retain competing providers and prefer existing canonical semantics for bindings. Keep the existing snapshot view's component list and semantic references intact. Core owns the joining policy. Hosts receive serializable results and displayable package names.

Read CEM definitions from the module that declares the definition export. Its class reference may point elsewhere. A plain tag name is name evidence only. A matching public runtime path to a definition supports completion even without inspecting the factory implementation. Only a supported runtime registration can make an otherwise unknown external tag known to the rules. A CEM definition or global map outside the program can offer a suggestion while the enabled unknown-tag rule still reports the name. Preserve existing project and HTML data lookups. Changes to dynamic import policy belong to #111.

### Distinguish public exports from incidental imports

Collect named imports, exports, aliases and type-only star information in the existing statement loops using shared syntax helpers. Keep recovery-specific safety checks and framework recognition local. Retain compact references after releasing each AST. Follow cached runtime references on demand with cycle and ambiguity checks. A registration or CEM definition in the entry itself qualifies. Otherwise require both an export of the same class and a path to the definition. Side effects alone may prove reachability but never export intent.

Do not expand wildcard exports. Compare target patterns with known definition and component paths. Reject matching or undecidable patterns, missing relevant modules and truncation. An unexpanded pattern could hide a second barrel. Uniqueness for positive evidence is limited to concrete exports. Keep diagnostics and type inference conservative.

### Resolve only when needed

Share per-consumer static reachability between the rule and route lookup. Trace runtime edges across public entries, re-exports and cycles, skipping erased edges. At a declaration boundary use verified runtime counterparts when available. A path to the registration settles presence. Absence requires closing every branch that could reach it. Treat unclassified opaque branches as potentially relevant. Avoid a traversal per tag by retaining checked edges for the current inputs.

Route lookup distinguishes a supported registration, an explicit manifest definition, a type-derived candidate and no actionable route. Require one eligible provider and public route across all evidence kinds. Prefer stronger evidence only for the same route. A class-only entry is ineligible when a separate registration is established. Distinct competing registration paths remain ambiguous. A package-owned global map can support inference only after checking all public alternatives for the same class. One types file can correspond to several runtime entries. Resolve each candidate under the consumer's conditions, including package identity. Distinguish unknown implementation details from a verified class-only module or a separate registration. Block conflicting, stale, loaded or target-uncertain paths. Only the package declaring the component supplies its import. For positive evidence stop duplicate checks at other packages, even if they import or re-export the component internally. A hidden transitive duplicate remains possible. Preserve full graph checks for type inference and missing-import diagnostics. Report the reason so #82 can decline the edit. Keep observed inputs private to the session. Supply an opaque revision for a fresh comparison by #82 before editing, even if the specifier and document text are unchanged.

Reuse discovery's existing symbol, DOM and compiled helper checks. Record whether the site is unconditional at module scope. Re-parsing the Lit factory body would couple support to a particular build of Lit. The trust boundary is the recognized API. An inferred entry may still load a class without registering it. Preserve its label throughout the request.

### Publish a consistent result

Keep initial document-scoped preload unchanged. After the first ordinary discovery commit, schedule bounded work for eligible consumers and share immutable package facts across equivalent input revisions. Index names once, then defer candidate-specific route checks to a request for that candidate. Reuse the consumer's TS7 resolver where available. Validate prospective resolution support against Native Preview before relying on it. If the owner cannot establish it, report uncertainty.

Key package facts by physical installation, selected conditions and observed revisions including negative lookups. Key consumer results additionally by project generation, owner, importer, overlay and graph revisions. Recheck manifests, exports, declarations, implementations, links and resolution inputs on change or observation gaps. Discard superseded work. Keep the CLI on the same core path and settle relevant evidence before returning final results. The editor can show current project names while indexing and recheck affected consumers when results arrive.

## Risks / Trade-offs

- Large packages → bound reads and concurrency, propagate incomplete coverage and measure cold work separately from warm queries.
- Conflicting installs or stale metadata → retain origin, withhold automatic selection and compare refreshed results with fresh analysis.
- A map can associate a class with a module that has no side effect → label the inference and prohibit its use for diagnostics and Quick Fix.
- Unresolved JS can hide a registration → prefer incomplete coverage over a false missing-import warning.

## Migration Plan

Land discovery and lookup first, then connect rules, completion and editor refresh. Keep #82 edits independent until the shared results are available. Roll back the additional consumers and lookup together if parity or startup regresses. No stored index or user configuration migration is required.

## Dependency size feedback

The existing recovery limit of 512 observations was designed for supplementary reads. A public entry may require both a declaration and a runtime lookup. Count unique attempted paths per package and warn at 1024. Allow up to 4096 paths, keeping byte guards and bounded parsing. Treat truncation as incomplete coverage and preserve results from other packages. Size advisories are user-facing notices separate from optional debug logging and rule warnings. Keep recovery and startup preload limits unchanged.
