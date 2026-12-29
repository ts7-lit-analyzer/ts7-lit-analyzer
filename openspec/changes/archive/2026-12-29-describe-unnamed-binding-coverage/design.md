# Design

## Context

An element part can have a parser-generated name. A root child has no receiver. Both already have an expression range. TypeScript can also return an error type for an unresolved declaration inside a recognized directive.

## Goals / Non-Goals

Keep host results traceable to the original source. Maintain checker-based classification and rule precedence. Do not copy expressions into messages, execute directives, broaden async support or change the parser.

## Decisions

1. Format coverage in core from the part kind and available source tag. Use a position description for a root child or an unnamed element without a known tag. Preserve named binding messages, codes and UTF-16 ranges. Keep host filtering unchanged.
2. Follow existing canonical identity, effective update and render rules. An unavailable type at the binding or a verified output is missing information. A recognized directive without a provable effective behavior is opaque. Preserve independent union outcomes the checker still exposes. Do not reconstruct branches erased by TypeScript.
3. Exercise package repair in both discovery modes and compare with fresh results. Check the detailed report separately from abbreviated summaries.

## Risks / Trade-offs

- A generated tag could leak into messages. Use a source-backed name only.
- An error type can carry the Any flag. Check for error types before treating a result as opaque or permissive.
- Preserve versioned CLI expectations. Change the reference contract only if the current fixture output changes.
