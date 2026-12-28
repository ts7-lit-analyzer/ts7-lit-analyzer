# ts7-lit-analyzer

We started `ts7-lit-analyzer` to bring the [runem/lit-analyzer](https://github.com/runem/lit-analyzer) developer experience to TypeScript 7. We aim to preserve the familiar command-line checks and VS Code features for Lit templates while catching more binding errors and reporting fewer false positives.

The key difference is **how we check property bindings**. The original `lit-analyzer` uses `ts-simple-type` to compare simplified representations of the value and property types. We use the TypeScript 7 API to ask TypeScript's own checker whether the value is assignable to the property.

The CLI and VS Code extension check Lit templates in TypeScript projects, including projects with JavaScript dependencies. Both report incomplete checks separately from errors.

## Key features

- **Template diagnostics** — Check property types, attribute conversions, Boolean bindings and event listeners.
- **Generic components** — The analyzer flags globally registered generic components missing from `HTMLElementTagNameMap`. TypeScript uses that mapping to determine type arguments for property bindings.
- **SVG** — Check inline `<svg>` and Lit `svg` fragments, including HTML inside `foreignObject`.
- **Component discovery** — Check local and installed components, including inherited properties. For installed packages, the analyzer reads property types from `.d.ts` files and looks up attribute names and aliases in JavaScript and [Custom Elements Manifests](https://github.com/webcomponents/custom-elements-manifest#readme) (CEM).
- **VS Code IntelliSense** — Complete tags, attributes, properties and events as you type. Hover for types and documentation or jump to the declaration.
- **Template editing** — Apply quick fixes and format HTML indentation in VS Code.
- **Styles** — Check embedded CSS and configured SCSS templates. In both templates and standalone CSS and SCSS files, VS Code suggests documented shadow parts in `::part()` and CSS custom properties in `var()`.
- **Shared rules** — Configure rule levels in `tsconfig.json` for both the CLI and VS Code. In CI, set a warning limit or fail when the analyzer cannot complete a check.

## Quick start

### Try the VS Code extension

Download the `.vsix` file from **Assets** on [GitHub Releases](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases).

In the Command Palette, run **Extensions: Install from VSIX...** and select the file. Enable `js/ts.experimental.useTsgo` in Settings, reload the window and run **TypeScript: Select TypeScript Version...** to choose the SDK.

The extension uses the Node.js runtime bundled with desktop VS Code.

- **VS Code** — Desktop version 1.140.0 or later in the 1.x series.
- **TypeScript Native Preview** — Install and enable the extension. We tested version 1.0.2.
- **TypeScript SDK** — Select a compatible version starting at 7.1.0-beta.

### Check Lit templates

The CLI works independently of VS Code. From your Lit project root, install it from npm and run the analyzer.

**npm**

```sh
npm install --save-dev @ts7-lit-analyzer/analyzer-cli
npx ts7-lit-analyzer
```

**pnpm**

```sh
pnpm add -D @ts7-lit-analyzer/analyzer-cli
pnpm exec ts7-lit-analyzer
```

The CLI finds `tsconfig.json` in the current directory or a parent and scans the current directory recursively.

- **TypeScript** — The CLI uses its own copy of 7.1.0-beta.
- **Node.js** — We tested the built CLI on 22.23.4 and 26.12.1. It has no declared minimum version.

## For developers

| Package                                        | Responsibility                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------- |
| [cem-analyzer](packages/cem-analyzer/)         | Discover components and their public APIs with TypeScript 7.                    |
| [analyzer-core](packages/analyzer-core/)       | Analyze Lit templates, report diagnostics and index markup references per file. |
| [analyzer-cli](packages/analyzer-cli/)         | Select project files, format reports and set exit codes.                        |
| [vscode-extension](packages/vscode-extension/) | Connect to Native Preview and provide diagnostics and IntelliSense in VS Code.  |

### Build from source

From the repository root, build with Node.js 26 and pnpm 12.14.0.

```sh
pnpm install --frozen-lockfile
pnpm build
```

To package the VS Code extension, run the following command after the build.

```sh
pnpm --filter ts7-lit-extension package:vsix
```

The VSIX appears in `packages/vscode-extension/dist/`.

### Run checks

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test:unit
```

The full suite (`pnpm test`) also runs VS Code and requires TypeScript Native Preview.

## Documentation

[Browse the guides](docs/README.md) for configuration, migration, testing and releases.
