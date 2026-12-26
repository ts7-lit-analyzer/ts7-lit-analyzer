## Context

At `f922687` both CLI profiles reject `?data-loading` and `?type`, accepting `?disabled`. Pinned lit-analyzer 2.0.3 in strict mode rejects only `type`. A broader fixture shows it also rejects an explicit string alias but permits a generic data toggle with a string source and ordinary boolean text, both outside the desired source policy.

A local DOM fixture rendered identical Lit templates with lit-html 3.3.3 in a VS Code 1.140.0 Chromium webview. Repeated true and false toggles on a div, an autonomous custom element and an SVG group updated both `hasAttribute('data-loading')` and `matches('[data-loading]')`. True set an empty value and false removed it. Null removed the attribute. The string `"false"` set it because it is truthy. The disabled control reflected true and false, while the input's effective type stayed text.

## Goals / Non-Goals

Allow generic presence without extending truthiness to analyzer inputs. Keep arbitrary string names, explicitly declared targets, ordinary text serialization and current names and definitions outside the change.

## Decisions

1. Attach the presence capability to shared generic data evidence in `template/semantics`, after namespace selection and existing stronger evidence. Preserve the string conversion used for text. Respect explicit session entries and component aliases, including unavailable evidence. Check receiver availability independently of the generic name. Native HTML and SVG require the current platform receiver. A known component can supply its own receiver without a global tag mapping. Preserve independent name and ordinary text evidence even when toggle semantics are unavailable. Do not match the prefix again in visitors or hosts.
2. Carry one consistent target capability to the toggle source classifier and target rule. Keep rule visitors responsible for failure and ranges. An invalid target still takes priority independently of rule settings. No host configuration or special case for the playground.
3. Keep the existing stricter source check even though the pinned legacy analyzer accepts more sources. Retain the ordinary text rule. Verify both CLI profiles and the same saved input in a real Extension Development Host and check the reference scenario. Record this choice in parity documentation including reproducible DOM steps and limits.

## Risks / Trade-offs

- Treating every data attribute as boolean would silently change text serialization, custom converters and completion. Cover these independently, including stricter explicit configuration and uncertainty.
- The generic fallback has no finite completion list. Do not invent candidates or a property declaration to express presence.
