# Design

## Context

The #129 vocabulary indexes generated global and local data, including documentation. Native diagnostics still require a matching property and membership in a separate list. This drops valid reflected names such as `datetime` and ordinary names such as `srcset`. Generated data also has gaps such as `inert` and `playsinline`.

## Goals / Non-Goals

Use applicable positive HTML evidence on verified receivers. Preserve the checker for property access, custom element configuration, SVG casing, session data and existing conversion precedence. No new dependencies, global enumeration of DOM properties or expansion of the data-attribute policy.

## Decisions

1. Keep globally applicable evidence distinct from tag-local evidence in the shared vocabulary. Let the existing namespace and component resolution run first. A local built-in needs a valid native receiver. An explicit platform supplement can cover omissions in generated data. Extending the legacy allowlist with the two examples would repeat the divergence.
2. Keep reflection mappings as metadata, including `datetime` to `dateTime`. Use the original spelling for a property binding and validate against the current checker. Native text, presence, numeric conversions and supported keyword constraints keep their separate roles. Generated completion choices alone do not close a value domain.
3. Exercise the same receivers under the default, strict and disabled profiles, including the shared #129 case. Record the pinned legacy result separately. Use the existing CLI and real editor harnesses for product evidence.

## Risks / Trade-offs

- Partial DOM or custom evidence can turn uncertainty into a false absence. Retain the existing unavailable and positive session-data paths.
- Global event attributes and historical gaps in generated HTML data can expose name collisions. Check scoped lookup independently of DOM inheritance and document remaining metadata limits.
- A public fixture can affect performance assertions. Keep the existing app findings stable and isolate intentional invalid cases.
