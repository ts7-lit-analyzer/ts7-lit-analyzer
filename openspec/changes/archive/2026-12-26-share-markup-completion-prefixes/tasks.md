## 1. Baseline

- [x] 1.1 Record the baseline revision, extend the real editor driver for delayed dotted events, caret movement, cancellation, lone quotes and disabled automatic triggers. Keep the focused property, toggle, space and indentation cases. Gate a pending value fallback, request the same position explicitly while triggers remain enabled, count list attempts and verify the current choice before and after releasing the response. Run the new controls before moving runtime code and identify any existing gaps.

The extended markup driver passed in both hidden and focused Extension Development Hosts on `2048f570bf275bf07c596cfb0f284fc2094d4a6f` before the runtime changes. The new scenarios exposed no baseline regression.

## 2. Implementation

- [x] 2.1 Export pure prefix and continuation recognition from core. Add independent tests for modifiers, whitespace, dotted events, Unicode, UTF-16 offsets, value delimiters and unsafe positions. Keep the public name helper compatible.
- [x] 2.2 Consume the shared syntax from VS Code without moving scheduling, preference checks or the current-result gate into core. Verify the public import boundary, update documentation and record the resolution of BD-10.
- [x] 2.3 Check formatting, lint, type safety, affected core and installed consumer tests and strict OpenSpec.

## 3. Acceptance

- [x] 3.1 Review the integrated diff and run builds, static checks, all package and CLI parity checks, real desktop tests and installed VSIX checks. Verify focused automatic and manual acceptance, exact replacement and absence of duplicate or late lists.
- [x] 3.2 Register the editor typing and completion workloads in the scheduled three-change comparison and keep measurements local.
