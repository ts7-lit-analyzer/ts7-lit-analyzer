# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0-alpha.4] - 2026-12-31

### Added

- VS Code suggests custom element tags from direct dependencies and devDependencies before the first import. Suggestions show the package name and flag import paths inferred from types.
- Accepting an opening tag in VS Code can add a side-effect import for a local or packaged component, even with import diagnostics disabled. Undo removes the import separately from the tag.
- For a `no-missing-import` warning, VS Code offers a Quick Fix when it can confirm a single safe path to the registration.

### Changed

- With both rules enabled, the CLI and VS Code report `no-missing-import` for a verified dependency registration that the template cannot reach. Tags known only from external metadata still trigger `no-unknown-tag-name`.
- The CLI and VS Code report large dependency indexes and warn when discovery limits leave diagnostics incomplete.

### Fixed

- Respect TypeScript 7 defaults when `moduleResolution` is omitted so projects using `Preserve` or `ESNext` select the same package exports in the CLI and VS Code.

## [1.0.0-alpha.3] - 2026-12-30

### Added

- Check HTML attribute values against JSDoc `@attr` and `@attribute` declarations for strings, booleans and unions of string literals.
- Check directive placement in reachable branches of `when` and `choose`, optional `repeat` renderers and `guard` callbacks.

### Changed

- In VS Code, hovering over a property binding shows the type accepted by its setter and marks confirmed read-only properties.
- Incomplete analysis reports identify unnamed expressions by their position and enclosing element when available.
- The CLI shares discovery work across selected files. Incremental analysis reuses verified registrations when a template edit leaves them unchanged.

### Fixed

- Recover reactive attributes from mixins and installed packages while respecting renamed and disabled attributes.
- Check stored `classMap` and `styleMap` directives at each use. Recognize element-only directives from installed packages when their update is proven to return `noChange`.
- Distinguish genuine Lit exports from unrelated packages and same-named symbols in conditional `ref` bindings.
- Prevent stale component registrations when the TypeScript server still lists a deleted file.

## [1.0.0-alpha.2] - 2026-12-29

### Added

- VS Code now offers to restart the TypeScript server when repeated attempts to synchronize project files fail.

### Changed

- **Breaking:** The VS Code extension now requires TypeScript `7.1.1-rc` or newer. [Select a compatible SDK in VS Code](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/packages/vscode-extension/MARKETPLACE.md#enable-template-checks). The CLI uses its own TypeScript SDK.

### Fixed

- Detect registrations through `window.customElements.define()` and tag names stored in same-file string constants. Report missing element types at the registration argument.
- Report incompatible `unknown` values assigned directly to typed Lit properties, including values read through destructuring.
- Accept valid inline object literals bound to properties inherited from a base class or mixin.

## [1.0.0-alpha.1] - 2026-12-28

### Changed

- Only CI and npm publishing changed. The libraries, CLI and VS Code extension have no functional changes since `1.0.0-alpha.0`.

## [1.0.0-alpha.0] - 2026-12-27

### Added

- Check Lit templates from a terminal or CI with the TypeScript 7 analyzer CLI.
- Discover custom elements and query their public members through a standalone registry.
- Analyze bindings, index markup references and query code actions through the core API.
- Install the VS Code extension from a VSIX to get diagnostics, navigation and quick fixes.

[Unreleased]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/compare/v1.0.0-alpha.4...HEAD
[1.0.0-alpha.4]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases/tag/v1.0.0-alpha.4
[1.0.0-alpha.3]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases/tag/v1.0.0-alpha.3
[1.0.0-alpha.2]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases/tag/v1.0.0-alpha.2
[1.0.0-alpha.1]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases/tag/v1.0.0-alpha.1
[1.0.0-alpha.0]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases/tag/v1.0.0-alpha.0
