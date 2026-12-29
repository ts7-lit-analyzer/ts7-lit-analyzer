## Installation

Use Node.js 26 and pnpm 12 in a Lit project with a `tsconfig.json`.

```sh
pnpm add -D @ts7-lit-analyzer/analyzer-cli
pnpm exec ts7-lit-analyzer
```

For editor support, install TypeScript Native Preview in VS Code 1.140 or later and use **Extensions → Install from VSIX** with the attached archive. Verify its SHA-256 against SHA256SUMS first.

## Migration

The VS Code extension now requires an active TypeScript SDK of **7.1.1-rc or newer**. The previous 7.1 beta server cannot resolve project requests from the new client. In the Command Palette, run **TypeScript: Select TypeScript Version...** and choose a compatible SDK. If it is missing, [configure the SDK path](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/packages/vscode-extension/MARKETPLACE.md#enable-template-checks). The CLI uses its own SDK.

Remove local links before installing registry packages. For older Lit Analyzer configurations, follow the [CLI migration guide](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/cli-migration.md).
