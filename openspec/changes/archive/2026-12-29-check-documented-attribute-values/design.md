# Design

## Context

The registry already identifies standalone attributes. Binding analysis lacks a conversion or member type for them. The discovery contract keeps display strings separate from checker evidence. Contextual property writes already have an independent projection mechanism.

## Goals / Non-Goals

Support the explicit HTML vocabulary in #95 across both hosts. Leave name resolution, JavaScript member discovery, editing features, custom converter execution and general JSDoc type resolution outside this change.

## Decisions

1. Gate the lookup on a known, active standalone attribute. Resolve the original class and matching tag from current declaration evidence. Require one eligible declaration. A class tag can carry its own name as a synthetic fieldName in source and lose it during installed recovery. Check actual resolved member ownership and configuration independently of that placeholder. Refuse ambiguous, displaced, field-linked or unverified inputs. Reading presentation records directly would lose provenance.
2. Use TypeScript syntax to recognize the entire type expression. Supply an internal detached parsing callback from the existing client in both spawned and server-backed sessions. Parse a detached type alias with that client and release its lease in a finally block on success, rejection or cancellation. Reject malformed or partially consumed input, extract decoded literal values. Never pass its nodes to a checker or inject it into a project. A projection would add work even for static text.
3. Materialize candidates with the current checker's `getBooleanType`, `getStringType` and `getStringLiteralType`. Reuse Lit value resolution, constraints and serialization. For text, including static text, compare the checker type of each possible input against candidates with awaited `isTypeAssignableTo` calls, stopping at its first match. Reversing the loops would reject a single valid alternative. Keep presence, toggle source classification and failure ownership in their existing paths.
4. Keep these diagnostic facts separate from property and feature eligibility. Any memoization lives within the captured analysis and keys by owner and exact input. Reuse existing cancellation and freshness checks.

## Risks / Trade-offs

- Parser recovery may accept truncated syntax → verify full consumption, delimiters and escaped literals, including negative tests.
- Large unions may increase checker traffic → deduplicate targets and reuse repeated comparisons within the current analysis. Measure actual work and guard the contextual batch with counters.
- Stale tags may override a runtime mapping → test disabled and replaced aliases, edited declarations and unsupported converters against a fresh run.
