## Context

The coordinator already owns project admission, deferred work, the current server and publication guards. Each accepted resident tracks per-file display evidence with diagnostics and local issues. Project discovery issues belong to the same view. An external call to the CLI would miss overlays and the host trigger policy.

## Goals / Non-Goals

Give a user explicit feedback for the active supported file. Keep the existing scope of analysis, scheduling, diagnostic publication, coverage accounting and settings. Workspace scanning, forcing a deferred edit, terminal output and a second result cache are out of scope.

## Decisions

1. Register one command with the extension lifecycle. Restrict its palette entry to supported file editors and check the active document at runtime as well. A programmatic call cannot choose an arbitrary file. Keep the ID stable across reconnects. A temporary status message and a small, plain return value permit feedback and verification without changing the public extension API.
2. Use existing startup admission for eligible files, subject to its normal time bound. Ask the coordinator to join or promote any current eligible work through its normal per-project feature path. An accepted, current result already answers the command. Do not call global idle, schedule a duplicate revision, force a new traversal, collect another project, open a document or change the trigger. If there is no eligible publication, report unavailability or the need to save.
3. Derive error and warning counts from the active document's accepted display evidence only. Report incomplete analysis for that file and incomplete discovery for its owning project separately. Use the existing logging and Problems surfaces for details. Never infer success from an empty collection or provisional metadata. Avoid paths, input text and individual messages in the summary.
4. Tie delivery to the same active document, lifetime, version, coordinator, ownership, accepted run and generation. Use the existing feature guard for all contributors. Cancel or ignore a superseded invocation, including a change of editor or a newer invocation, without cancelling shared work. Dispose transient listeners and UI handles when replaced or shut down.

5. Separate admission from delivery. During initial acquisition a second tab can restart the same owner's run. Normal admission can itself reconcile a previously changed background source. Validate the admitted run after this work. A different owner, stale delivery or cancellation must still win. A terminal first connection failure gives actionable feedback to a still-current command, while a connection replacement cancels an earlier request.

## Risks / Trade-offs

The command can encounter ordinary code with no eligible startup wait. Show unavailability until a corresponding accepted result exists. A dirty dependency can defer a consumer even if the active file is saved. Give guidance that applies to all contributing files. Preserve the separation between failed rendering and accepted counts.

## Migration Plan

Document the palette label, requirement for a compatible Native Preview connection, the active-file scope, save behavior, summary and Output guidance. This is additive and has no legacy settings migration.
