# Architecture proposal for incremental discovery and responsive editing

**Status.** Proposed for planning. The current implementation still has multiple paths for tracking changes and waiting for discovery.

**Decision.** Use the consumer's TypeScript program for covered syntax, resolution and types. Keep Lit and runtime interpretation in the analyzer. Record dependencies where facts are read, reconcile changes once per project revision and let editor requests use independently verified answers while other work continues.

Start with [ownership and invalidation](#ownership-and-invalidation) and the [delivery plan](#rollout-and-acceptance). The [editing contract](#editing-must-stay-responsive) applies to every step.

See the [current architecture](architecture.md), [six investigations and probes](research/2027-01-01-ts7-boundaries.md) and [accepted specifications](../openspec/specs/). Changes to observable behavior require OpenSpec review before implementation.

## Editing must stay responsive

**Applying the next edit must never depend on finishing analysis of the previous one.** This includes incomplete syntax, ordinary TypeScript outside templates, callback bodies, a deleted method, a large paste, rename, multi-cursor changes and Undo or Redo. Even a required full rebuild must respect this boundary.

```mermaid
flowchart TD
  E[Document change] --> R[Record version and revoke stale actions]
  R --> N[Accept next edit]
  R --> Q[Coalesce pending revisions]
  Q --> B[Analyze latest eligible inputs]
  B --> C{Still current?}
  C -->|Yes| P[Publish checked results]
  C -->|No| D[Discard obsolete result and drain reads]
  E --> F[Independent feature request]
  F --> G[Serve proven current answer or await fresh evidence]
```

The change handler records the minimum evidence needed to reconcile all edits since the last commit. Keep project acquisition, traversal, parsing, filesystem validation and checker work off the synchronous input path. An asynchronous call can still block later input if its continuation monopolizes the extension host.

| Test independently   | Reject the design if                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Input delivery       | Analysis stalls the next edit, delays a timer, drops characters, moves the caret or overwrites later typing.                          |
| Interactive features | Fast empty or stale responses hide a delayed usable result. Closing, completion, hover or navigation inherits unnecessary queue wait. |
| Eventual analysis    | Repeated edits starve due work, a cancelled result replaces a current one, or the next query absorbs a postponed rebuild.             |

In a real host, replay the same edits with the analyzer disabled, current and proposed. Keep Native Preview and the project fixed. Send input on a fixed schedule independent of provider replies. Repeat with no explicit request, a request on each edit and a single request after the burst. Hold a slow scan and a necessary broad rebuild open. Require the next change to arrive before releasing either barrier.

Record input dispatch, document changes, longest event-loop gap, provider wait and execution, first useful current result, diagnostic settlement, cancellation drain and idle work. A document-change event alone cannot establish visible keystroke latency. Include a separate UI observation of text and caret. Compare tails as well as paired medians and verify settled results against fresh analysis under the same trigger policy.

### Options and trade-offs

| Hypothesis                                                  | Benefit                                                                        | Cost or failure mode                                                                                                                                                  | Decision                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| A. Cancel superseded work and yield between drained batches | Keeps input and independent projects moving. Limits wasted work during bursts. | A single synchronous operation can still stall the host. A semantic query can still wait behind its own project.                                                      | Protect input during unavoidable work.                           |
| B. Move the analysis owner and its TS7 client to a worker   | Isolates unavoidable synchronous work from the extension host.                 | Extra heap, message traffic, versioning, cancellation and reconnection. A busy worker still delays answers. Native Preview access from the worker needs verification. | Prototype if measured stalls survive A. Keep one compiler owner. |
| C. Read independent evidence for the current edit           | Gives safe answers during a broad update and while the catalog is pending.     | Some local work may repeat. Incorrect independence can expose stale answers or lose import commands.                                                                  | Serve safe requests during A.                                    |
| D. Compute the requested dependency subset first            | Can accelerate a query with a small proven dependency set.                     | Additional graph storage, duplicate traversal and difficult completeness proofs for global declarations.                                                              | Defer until traces justify it.                                   |
| E. Recognize more local edits and reuse verified facts      | Avoids broad work for common edit shapes.                                      | Each extension needs counterexamples for inferred types, metadata and global effects. Genuine API changes can still need a rebuild.                                   | Primary path for routine edits.                                  |

### Decide what changed before counting consumers

Prioritize E for ordinary edits. A and C protect interaction when E cannot avoid a rebuild. A component with many consumers can have a local implementation edit. Even a component with no incoming imports can contribute a global name or resolve a previously missing tag.

```mermaid
flowchart TD
  E[Compare committed and current inputs] --> S{Any outward effect?}
  S -->|Proven absent| L[Update edited markup and local checks]
  S -->|Known change| P[Identify changed facts]
  P --> D{Complete affected set?}
  D -->|Yes| R[Invalidate dependent results only]
  D -->|No| B[Reconcile uncertain scope in background]
  S -->|Unknown| B
  R --> C[Check required open consumers]
  L --> V[Verify next request and idle work]
  B --> V
  C --> V
```

- **Local edit.** Reconcile the current TS7 snapshot, relocate affected ranges and recheck changed templates. Target zero unrelated indexing, package parsing and consumer checks. Count membership verification, repeated artifact checks and unchanged template reparses separately. [A syntax match alone does not establish reuse](research/2027-01-01-ts7-boundaries.md#how-often-does-the-syntax-proof-apply).
- **Changed contract.** Track what consumers relied on, including registration, inheritance, binding role, aliases, events, slots, CSS and missing lookups. Preserve unrelated answers only when the old and new dependencies are known. Compare checker evidence on its own snapshot. Matching printed types cannot establish equivalence.
- **Uncertain impact.** Global contributions, changed order, incomplete observations and dynamic providers can widen the affected set. Invalidate retained answers immediately. Recheck eligible open consumers under the trigger policy. A closed file without retained results can wait until requested.

The [current batch contract](../openspec/specs/editor-host-orchestration/spec.md#requirement-batch-analysis-of-current-editor-consumers) requires all eligible resident consumers after a shared semantic change. Keep that behavior until an OpenSpec delta covers selective rechecking. First reuse [incoming and binding edges](../packages/cem-analyzer/src/graph/lookup.ts) and existing contribution evidence. If rule passes still dominate, record positive and negative dependencies of already analyzed consumers at publication. Avoid scanning every closed template to prove that a component has no consumers.

### Active document during a shared update

Core can prepare a bounded view of the current document from [template documents](../packages/analyzer-core/src/template/documents.ts) and verified project facts. Store local structure, namespace and UTF-16 mappings for the active revision. Refer to shared records only within their valid generation. Drop the candidate on cancellation, supersession, close or reassociation. Avoid duplicating the project registry, retaining a second program or replaying old completion lists.

| Readiness                                      | Available work                                                                                            | Still blocked                                                                       |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Current source acquired, discovery pending     | Prove template identity and context. Try unambiguous closing tags and independent native HTML names.      | Component types, disputed names, import authority and stale prior results           |
| Discovery committed, other consumers preparing | Prepare the requested file first. Use already complete receivers for eligible names under current guards. | Receivers requiring enrichment and names depending on unresolved provider conflicts |
| All required evidence current                  | Use normal feature paths and revalidate the selected action.                                              | Final diagnostics until the whole batch passes validation                           |

The first two rows are design targets. Keep the [prepared name contract](../openspec/specs/lit-template-analysis/spec.md#requirement-current-name-queries-within-a-prepared-editor-batch) intact. Specify any earlier read separately. Drain readers before a generation change and preserve the original order of final results. Test with both a held discovery pass and a held sibling preparation.

### Two waiting points

```mermaid
flowchart TD
  Q[Request for current text] --> P{Current project committed?}
  P -->|No| T{Answer follows from current markup alone?}
  T -->|Yes| L[Offer verified local result]
  T -->|No| W[Await current project or cancel on supersession]
  P -->|Yes| C{Catalog evidence needed?}
  C -->|No| V[Use current committed view]
  C -->|Yes| A[Check catalog readiness and import eligibility]
  W --> C
```

Before commit, an unambiguous closing tag may be derivable from current markup. A property type affected by a global declaration must wait. After commit, use the [catalog readiness rules](#first-useful-completion). Recheck ownership, document lifetime, version, range and applicable generation at both boundaries. Never pass an old registry off as current.

**First experiment.** Compare identical static edits in a method, a function and a field callback, with zero and many consumers. Track all work through the next query. Hold [broad contribution repair](../packages/cem-analyzer/src/session/contributions.ts) after one group, before commit. Test the next edit, an independent project and a local answer while held. Repeat with a held catalog. Trace [interactive promotion](../packages/vscode-extension/src/host/coordinator.ts) separately from actual provider execution. Attribute artifact checks to individual phases even when indexing is zero.

Thread cancellation through framework collection and registration reads. Once superseded, drain started calls, start no new group and publish nothing. Keep one latest successor with its original due deadline under [the scheduling contract](../openspec/specs/editor-host-orchestration/spec.md#requirement-edits-after-analysis-becomes-due). Test a deleted public method that genuinely changes the API alongside the [same-project editing controls](research/2027-01-01-ts7-boundaries.md#editing-controls-for-the-same-project).

## Where the first change pays off

[Prototype results and limits](research/2027-01-01-ts7-boundaries.md#what-the-prototypes-change) separate four paths. Each has a different success condition.

```mermaid
flowchart TD
  A{What changed?}
  A -->|Cold open| B[Offer independently safe items]
  B --> C[Complete external discovery independently]
  A -->|Same inputs| D[Reuse the committed catalog]
  A -->|One package leaf| E[Revalidate inputs and reuse module facts]
  A -->|Only selection| F[Verify reusable framework contributions]
  C --> G[Check the next user action and idle work]
  D --> G
  E --> G
  F --> G
```

A cold start has no local fact cache. Track the first requested tag, first eligible import, complete list and time to idle separately. Trigger settlement without waiting for another keystroke. A warm hit should avoid a catalog rebuild entirely.

## One consumer program

```mermaid
flowchart TD
  CLI[CLI owns bounded roots] --> P[Consumer program and snapshot]
  IDE[VS Code borrows snapshot] --> P
  P --> S[Source and usage resolution]
  P --> T[Checker]
  S --> G[Import occurrences]
  D[Direct dependencies] --> A[Bounded package reader]
  A --> J[TS7 parser for uncovered code]
  A --> M[Manifest and CEM evidence]
  J --> F[Detached module facts]
  F --> R[Runtime entries and registrations]
  M --> R
  G --> C[Discovery and Lit rules]
  R --> C
  T --> C
```

- Include direct development, optional and peer dependencies. Keep the supplied editor program read-only. Adding every installation to a parallel program still leaves public entry selection and runtime reachability unanswered.
- Keep existing private checks for verified JS recovery and contextual expressions isolated. Both sides of an assignability check belong to one project and snapshot. Release native handles with their lease.
- Extend the existing `SnapshotAccess` only for equivalent queries. Use the explicit TS7 resolver for independent freshness checks, hypothetical imports and uncovered queries. Keep owned directory grouping until an alternative passes differential tests and reduces total work.

## Ownership and invalidation

Use one revision mechanism per project. A domain owns the value and the proof that its observable output is unchanged. The project owns the relationship between a result, its inputs and the revision that validated them. A host owns delivery.

```mermaid
flowchart TD
  H[Host events and observation gaps] --> I[Compare inputs once]
  I --> P[ProjectContext candidate]
  P --> D[Domain readers record hits and misses]
  D --> G[Existing graph and registry indexes]
  D --> A[Package and resolution inputs]
  G --> X[Compare old and new dependencies]
  A --> X
  X --> V{Still current?}
  V -->|No| Q[Discard candidate and drain reads]
  V -->|Yes| T[Commit facts and dependencies together]
  T --> B[Embedded transition]
  B --> C[Core plans checks and observation demand]
  C --> W[Provisional watches]
  W --> Y{Continuity confirmed and inputs rechecked?}
  Y -->|Yes| O[Allow observed reuse]
  Y -->|No| N[Require fresh validation]
```

| Owner                                                                                                                                            | Owns                                                                                                                                                                                            | Remove as each path migrates                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery [project context](../packages/cem-analyzer/src/session/project-context.ts)                                                             | Revision identity, input comparison, tracked reads, impact and atomic publication. Expose a versioned, host-neutral `ObservedTransition` through the embedded interface without native handles. | Repeated membership scans for the same transition and independent interpretations of a single stability flag.                         |
| Discovery graph, registry and recovery                                                                                                           | Typed keys, equality proofs, ordered lookup, permissions and coverage. Reuse existing reverse lookups.                                                                                          | Repeated equivalent resolution inside a program lease, after parity checks.                                                           |
| Core [project](../packages/analyzer-core/src/server/project.ts) and [binding context](../packages/analyzer-core/src/template/binding-context.ts) | Register demand, map observations to retained Lit answers and expose required watches and checks.                                                                                               | Lists of consumed catalogs assembled only during preload and feature-specific guesses about cache validity.                           |
| Editor and CLI                                                                                                                                   | Supply change evidence, enforce scheduling and verify delivery against the current request.                                                                                                     | Host attempts to infer semantic impact from file paths. Keep actual watch continuity, document identity and CLI operation boundaries. |

### Revision contract

1. **Begin.** Compare against one committed predecessor. Distinguish membership from order, configuration from scope and content changes from redirects. Preserve the previous view until a replacement is ready. A gap revokes reuse for the affected scope immediately.
2. **Read.** Pass a tracked reader explicitly to each computation. Record the typed input, owner, revision and outcome automatically, including helper reads and cache hits. A verified miss depends on the searched provider set. Pending, truncated and unknown coverage cannot prove absence. Track dependencies of retained answers at the granularity needed to invalidate them.
3. **Propagate.** Follow both previous and candidate edges. A rename affects lookups of both names, including prior misses. A redirect can remove one route and add another. Stop propagation only for outputs proven equal. Moving a declaration can invalidate ranges while preserving import resolution. Widen to the affected scope when proof is missing.
4. **Commit or discard.** Revalidate ownership and publish the candidate and its edges synchronously. Stage new watches separately. Replace committed watches atomically only after the host confirms coverage and inputs are rechecked. Release provisional watches on rejection. Cancellation after commit preserves the obligation to recheck consumers whose results were never accepted. Dropping the last owner releases its edges and watches. Eviction removes reuse rights that relied on discarded evidence.

Keep mutable stores private. Expose read operations and distinct evidence for observation continuity, semantic impact, ranges and readiness. Legacy untracked reads depend conservatively on their entire scope. Test the package boundaries and require a hit, miss, change, removal, restoration, cancellation and observation gap for each new fact family. Count edges and negative results against project memory limits. Avoid retaining revision chains.

### Cost and concurrency

- Share in-flight work only for equivalent requests under the same owner, revision, access policy, resolution conditions and extraction context. A cursor position alone cannot distinguish package reads. Check access and charge each traversal independently.
- Target work proportional to changed facts, their affected dependents and mandatory validation. Attribute work to a request or explicit background demand. Require zero catalog checks for a scope without catalog demand. Track recovery reads separately.
- An incomplete dependency record prevents reuse. Recompute before deciding semantic coverage. A fresh complete result can still be valid for the current request. Leave the existing conservative path available during migration.
- Keep one writer per project. Independent active-document reads must bypass the background queue. A reader of an older immutable view still needs proof of currency before delivery. Recheck the predecessor after yielding. Never share a synchronous filesystem validation pass across a yield.

### First migration

Route preload, explicit completion after `<` and rule lookups through the same catalog reader. The text filter may predict demand. Only actual reads determine the dependencies of a result. A cache hit must register the caller too. Use strict validation until newly requested watches are confirmed. Keep the independent route check before an edit.

**Maintenance test.** Extending the proof for a static method edit to a field callback should change the classifier and its tests alone. Catalogs, rules, subscriptions and completion delivery should use the existing transition unchanged.

## Three decisions for one tag

```mermaid
flowchart TD
  N[Map, CEM or registration] --> L[Suggest a name]
  R[Confirmed external registration] --> K[Recognize external tag]
  R --> U[Unique relevant global site]
  U --> G{Forward path from template?}
  G -->|Present| P[No missing import]
  G -->|Uncertain| I[Report incomplete evidence]
  G -->|Proven absent| W[Warning eligible]
  L --> A{Eligible safe edit?}
  A -->|Yes| O[Opening tag import]
  A -->|Confirmed site| Q[Quick Fix]
  W -->|Active diagnostic| Q
```

| Evidence             | Decision boundary                                                                                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Program import       | Preserve ordered occurrences, edge kind, importer, actual usage mode, query kind, target, provenance and misses. Share equivalent answers within one program lease. A type-only edge gives no runtime path.                  |
| Runtime reachability | Follow supported forward edges. Importing both files in a common parent gives no path from one to the other. Keep current dynamic import and emit policy until separately specified.                                         |
| Public route         | Require a unique eligible entry in the declaring package. A transitive component import or side-effect-only barrel alone cannot authorize an edit. Preserve explicit CEM evidence and labelled map inference for completion. |
| Local route          | Resolve the relative executable target, check ownership and cycles. Revalidate either kind of route at action time, including provider identity, document and revision.                                                      |

The [import study](research/2027-01-01-ts7-boundaries/imports.md) maps these decisions to #82 and #110. An absent public route can block a fix while leaving a warning valid.

## Reuse across revisions

```mermaid
flowchart TD
  E[Candidate revision] --> B{Complete history?}
  B -->|Gap| X[Reconcile affected scope]
  B -->|Yes| D{Old and new inputs valid?}
  D -->|Yes| F[Reuse facts]
  D -->|No| X
  X --> F2[Recompute affected facts]
  F --> C[Update closures and conflicts]
  F2 --> C
  C --> A{Still current?}
  A -->|Yes| P[Publish atomically]
  A -->|No| Z[Discard and reconcile]
```

| Lifetime           | Keep                                                                                                                                | Invalidate or bypass                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Program lease      | Native source, resolution and checker answers                                                                                       | Snapshot replacement, different mode or query                                                        |
| Project            | Bounded detached module facts keyed by canonical path, parse filename, script kind, exact content, parser options, SDK and strategy | Changed helper reads, untracked inputs, permission change, overlay conflict or installation redirect |
| Catalog generation | Entry selection, ordered dependencies, negative lookups, competing providers and coverage                                           | Manifest, conditions, file appearance, link change, budget truncation or watch gap                   |
| Request            | Validated edit and diagnostic evidence                                                                                              | Cancellation, document change, stale route or owner                                                  |

When an owned selection grows, compare source membership, order, metadata, contributions and global effects before preserving full framework fragments. Rebind native queries on the successor. Measure source lookups through the first member read even when both index and strategy counters are zero. Test supplied editor programs separately through tab open and close.

Separate file-local syntax from helper recognition and export tracing. A helper-only edit invalidates interpretation even if the importer text matches. Recompute ordered closures from detached facts first. Add reverse edges only if traversal remains costly.

Check both old and new edges, including failed lookups, ambient changes and writes. Expire expression references and rebind eligible members on a snapshot change.

Check access and charge traversal budgets even on cache hits. Keep the 1,024-path warning and 4,096-path hard stop per installed package. Bound entries and bytes per project, pin active readers and evict unused facts. Keep AST-bearing recovery objects outside the cache.

CLI enumerates candidates before checking membership. Test sharing validation inside one closed `analyzeFiles` group for the same owner, generation, inputs, access policy and continuous observation window. Recheck atomically before publication. Keep the initial full scope and per-file boundaries for `--fail-fast`. Preserve failure ordering and revalidate across callbacks, watch gaps and action boundaries. A successful lookup never grants future edit authority.

## First useful completion

```mermaid
sequenceDiagram
  participant E as Editor
  participant H as Host
  participant C as Core
  participant D as Discovery
  H->>C: Prepare project for current editor revision
  C->>D: Start revision-owned catalog task
  E->>H: Request tags while catalog is pending
  H->>C: Request independent names for current markup
  C-->>H: Verified labels, ranges and readiness
  H-->>E: Incomplete list of safe items
  D-->>C: Candidate with coverage and observations
  C->>C: Validate and commit project evidence
  C-->>H: Settlement for the same revision
  H->>C: Recheck affected consumers under host policy
  H-->>E: Deliver only if editor and request still match
```

Bypass both catalog waits for a verified read. For a bare `<` in a verified HTML position, start or join the same task on demand even if preload skipped the document. Route the read before the ordinary serialized wait, including requests outside an active edit. Core owns the query and catalog lifetime. The host owns delivery. Verify markup, range, profile, generation and all contributing document lifetimes. Recheck them at delivery. Preserve pending status outside the complete `PreparedNames` and continuation paths. Pending evidence cannot establish absence. Truncation has a separate terminal status. Test explicit and automatic requests, continued typing, a stationary caret and widget dismissal. Respect retry and save policies. CLI awaits settled evidence.

### What can safely be accepted?

```mermaid
flowchart TD
  P[Verified project name] --> A{Import decision ready?}
  A -->|No import needed| L[Offer plain item]
  A -->|Eligible| I[Attach single-use command at listing]
  A -->|Pending| W[Keep pending until safe]
  M[Manifest hint] --> W
  W --> V[Resolve competing providers and coverage]
  V --> A
  I --> R[Revalidate on acceptance]
```

A local declaration alone cannot rule out a competing external provider. Ship early plain items only where no import is needed. An early eligible item must preserve [the import and Undo contract](../openspec/specs/vscode-lit-analysis/spec.md#requirement-import-after-opening-tag-completion). If a new deferred command is needed, specify it first. Until then, keep uncertain items behind the existing complete path. Measure how many useful names remain after this filter.

Manifest previews exposed external labels sooner in the trial. Keep speculative hints private. Preserve canonical traversal, merge order and per-package budget accounting regardless of prefix or timing. Test immediate acceptance before preview, typing attributes, a late conflict, cancellation and Undo. A label-only prototype is an upper bound on availability.

## Cooperate inside the existing queue

```mermaid
flowchart TD
  A[One mutation per owner] --> B[Start bounded group]
  B --> C[Save facts and drain reads]
  C --> D{Slice exhausted?}
  D -->|No| F{More work?}
  D -->|Yes| E[Yield an event loop turn]
  E --> V{Still current?}
  V -->|Yes| F
  V -->|No| X[Discard stale progress]
  F -->|Yes| B
  F -->|No| P[Atomic validation and publication]
```

Measure the longest gap separately for traversal, merging, resolution and final validation. Budget cache hits even if no asynchronous parser call occurs. A checkpoint inside the module loop cannot bound a later synchronous validation pass. Reduce duplicate checks first. Preserve the final proof and atomic swap.

Share a slice budget across the four package workers, counting hits and misses. Keep two independent project slots. Bound foreground bursts so due diagnostics and indexing advance. Key shared catalog and package work by the owning project revision. A cancelled first waiter detaches while a second waiter can still receive settlement. On revision loss, stop new work, drain started reads and evict obsolete promises. Keep each synchronous revision pass and its confirmation together.

Yielding lets the host process events while the owner still occupies its slot. Only if queue traces show continued blocking, test releasing the slot between drained slices. Resume detached work after fresh validation. An owner must never await work queued behind itself.

## Rollout and acceptance

The [tracking issue](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/124) records dependencies. Each row is a separately reviewable outcome. Start with measurement, then run the editing and package work in parallel once their prerequisites land. Prepare OpenSpec deltas before changing any accepted behavior.

```mermaid
flowchart LR
  M[0 Controls] --> F[1a Revision contract]
  F --> D[1b Catalog reads]
  M --> S[2 Responsive scheduling]
  F --> L[3 Local edits]
  D --> C[4 Active document]
  S --> C
  D --> V[5 CLI validation]
  D --> P[6 Package reuse]
  L --> G[7a Shadow checks]
  C --> G
  G --> R[7b Selective consumers]
```

| Step                                                                  | Scope and deliverable                                                                                                                                                 | Acceptance and stop condition                                                                                                                                                                                          |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [0](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/125)  | Add work counters and real Extension Development Host controls. Hold both project repair and catalog loading.                                                         | Attribute checks, queue delay, longest turn, cancellation drain, first useful response, next query and idle work. Reproduce cold typing, warm editing and navigation back across two projects.                         |
| [1a](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/126) | Extend the existing project transition. Compare inputs once, record typed observations and publish dependent changes atomically.                                      | Exercise order-only changes, redirects, lost observation, supersession and disposal. Confirm that cancellation preserves the committed view and never grants stale reuse.                                              |
| [1b](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/127) | Connect the project transition to actual catalog reads in discovery, core and the editor. Compare with existing decisions before removing duplicate bookkeeping.      | Preload, bare `<`, first custom tag and rule reads report the same inputs for identical demand. Repair a missing provider and reject obsolete settlement. Unobserved input forces revalidation.                        |
| [2](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/128)  | Bound work in the existing queue and cancel superseded revisions.                                                                                                     | The next edit and an independent project progress during held work. Drain reads on disposal. Profile remaining synchronous stalls before considering a worker.                                                         |
| [3](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/129)  | Expand local edit proofs and reuse unchanged template documents.                                                                                                      | Compare methods, functions, field callbacks and constructors with zero and many consumers. Require zero unrelated reindexing on proven local edits. Inferred API changes and global declarations must still propagate. |
| [4](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/130)  | Serve verified active-document answers during both waits.                                                                                                             | Test continued typing, close and reopen, automatic closing, auto-import and Undo. Settle diagnostics without another edit. Reject stale actions and preserve the accepted completion contract.                         |
| [5](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/131)  | Share CLI validation within a closed batch.                                                                                                                           | Reduce metadata checks. Change an installation during analysis and require fresh results or safe rejection. Preserve failure order and fail-fast boundaries.                                                           |
| [6](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/112)  | Reuse bounded detached package facts for #112.                                                                                                                        | Compare cold, warm and single-leaf repair. Exercise helper edits, missing files, link redirects, competing providers and eviction. Check heap and native RSS through disposal.                                         |
| [7a](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/132) | If broad rechecks still dominate, track positive and negative consumer reads in shadow mode. Connect registrations and collected component records to the transition. | Compare predicted dependents against actual changes after full resident checks. Cover inheritance, setters, global effects and the first registration of a missing tag.                                                |
| [7b](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/133) | Only after a separate batch contract, narrow consumer selection.                                                                                                      | Prove complete coverage of old and new dependents, including prior misses. Compare with full resident rechecks and fall back on any gap.                                                                               |

Keep resolver substitution independent. Compare directory grouping with program resolution on mixed NodeNext modes. Follow scope expansion through the first member query before deciding whether to reuse more fragments.

Compare each change independently and together against fresh discovery through the first dependent query. Require identical order, coverage, provenance, diagnostics, ranges and types. Track SDK calls, transfers and filesystem checks separately. Use the [paired performance policy](performance.md#interpret-the-decision). A faster empty reply or deferred full scan fails the experiment.
