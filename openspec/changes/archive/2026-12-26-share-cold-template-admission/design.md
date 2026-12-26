## Context

A provider may arrive during connection setup or before a restored file's first project association. The existing host scanner recognizes template segments and substitutions. Positionless requests have their own coarse admission. Restored tabs without text models must remain dormant. The current installed reload exercise issues completion and definition together, so one could mask a failure to admit the other.

## Goals / Non-Goals

- Share the lexical decision without moving scheduling, cancellation or validation out of the editor.
- Preserve the existing scanner's role and canonical template identity checks. Leave positionless admission, tag resolution, trigger prefixes (#132), diagnostics and discovery untouched.

## Decisions

1. Export `possibleTemplate(text, offset)` from the existing core root beside host-neutral template features. Use the existing TypeScript SDK scanner, validating the offset before scanning. Keep no cache or reference to a document. Scan only to the requested position, using the existing substitution stack for nested templates. A lexical scan can over-admit ambiguous syntax such as regular expressions. A miss can skip the initial wait only.
2. Keep the warm shortcut, closed document and token checks ahead of text access. Move no lifecycle state. A hit allows the host to join its existing startup path. Current program and document guards still control delivery, including the limited manifest documentation path. A provisional match cannot authorize F12.
3. Exercise completion and F12 on separate cold starts with a valid active file and dormant controls. Observe that the provider joined before readiness, then check the exact answer, the active project and a warm request. Keep the passive restore and simultaneous provider controls. Exercise token cancellation, timeout, editing, document closure and deferred saves with controllable orchestration in a real host. Use a scoped import check on production code alongside existing distribution checks. A development type dependency alone reveals nothing about the runtime graph.

## Risks / Trade-offs

- Scanner token boundaries can shift after escapes and substitutions. Compare with the pre-move behavior on complete, incomplete, resumed and nested text including UTF-16 boundaries. Keep malformed cases conservative.
- Reload timing can mask late requests. Assert the observed preconditions for each cold request and avoid timing-based sleeps. Distinguish readiness from activation, association and first publication. Production bundle and installed VSIX checks cover accidental external dependencies.
- Another public subpath would add packaging and versioning work. Use the existing export with no new service, compiler or feature state.
