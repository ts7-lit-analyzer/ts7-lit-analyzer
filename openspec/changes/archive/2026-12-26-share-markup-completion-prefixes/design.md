## Context

`NameContinuation` observes edits, selection changes and provider requests. It duplicates Lit name and assignment syntax already needed in core. The provider can be cancelled by continued typing, so a scheduling check must work on the latest line even while analysis of an earlier version is pending.

## Goals / Non-Goals

- Share prefix syntax and keep current behavior for tags, indentation, modifiers, paired and lone quotes, literal values and direct slots.
- Preserve the existing `isMarkupCompletionName` public contract and its Unicode support.
- Keep the startup scanner, full markup projection, scoring, filtering, trigger settings and scheduling unchanged. No general HTML parser or new semantic state is needed.

## Decisions

1. Place pure operations alongside the completion syntax helpers in core. Use current line text, validated UTF-16 offsets and edit spans. Distinguish the start of a binding, a continuation of an already tracked name or value and a caret in an empty assignment. Share character predicates with the existing name helper. Keep all modifier and whitespace interpretation for these operations in core. Return the least information the host needs to track the prefix. Do not copy a document on every keystroke or ask the server to classify text.
2. Keep `NameContinuation` responsible for event sequencing, selection, preferences, cancellation and ownership of the prepared list. A dot in a growing event cannot replace that pending event with a property request. Core's syntax answer is provisional even if the previous template location admits a retry. Preserve current item, range, version, validity and no-op guards and the existing publication barrier. Trigger registration remains host configuration.
3. Exercise the public root export from an installed consumer and keep the extension on published core entry points. Use a gated real request for the dotted event. Observe current ranges, cancellation and list attempts independently of the visible accept command. Check the whole document for actual insertion in a focused real window, including manually invoked completion with automatic triggers disabled. Keep instrumentation in the editor driver only.

## Risks / Trade-offs

- A lexical hint can occur in an interpolation or plain text. Retain the host's scope gate and require semantic authorization before showing a list.
- The editor can report text before the caret. Preserve the existing coalescing and wait logic. Do not hide lost focus by simulating acceptance.
- A single-character accepted choice can look like typing. Preserve suppression of duplicate fallback lists and test the case with a second longer candidate.

## Migration Plan

Add baseline cases to the existing driver, verify the original implementation, move the syntax and re-run the same scenarios. Preserve existing imports and roll back the host and core change together if retries regress.
