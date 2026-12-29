# Design

## Context

Value classification currently returns incomplete for every unknown source, before property lookup. Issue #85 isolates the difference between an actual declared input and context lost during inference. The existing property visitor already checks live native types and reports the binding name.

## Goals / Non-Goals

Handle a direct expression-only write from an identifier, a named property access or a simple object binding whose referenced value has explicit unknown syntax. A named container type may hold an explicitly annotated field. Keep aliases of unknown itself, casts, indirect copies, nested patterns, arbitrary calls, contextual results and directive unwrapping outside this proof. No inference from printed types or execute-time behavior.

## Decisions

- Check at the outer expression only, after reading the current flow type and only for a non-error unknown property source. A blanket change inside recursive resolution would change children, constraints, helper arguments and directive outcomes.
- Unwrap parentheses and resolve the referenced value symbol in the captured checker. Require an unambiguous variable, parameter, field or property signature with a direct unknown annotation. For a simple object binding without rest or a default, resolve the original named property on the checked initializer type. Reject unresolved, ambiguous and synthetic origins without suitable declaration evidence.
- Pass the original type to existing target lookup and assignment. A setter's parameter can explicitly permit unknown even if the getter returns a number. The checker also handles permissive targets and flow narrowing. No parallel rule, type serialization or new snapshot.
- Keep the existing default and strict severity, range and suppression. This matches the legacy error on the reported write. Unverified child results still carry separate incomplete evidence.

## Risks / Trade-offs

- Broadening inference could flag helper results. Use negative cases for contextual calls, error types, directives and unavailable targets.
- Reusing stale symbols could report after an edit. Resolve against the current session and compare updated and fresh results.
- The intentionally limited syntax leaves some writes incomplete. Extend it only with separate provenance tests.
