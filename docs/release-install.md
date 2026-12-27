## Installation

Use Node.js 26 and pnpm 12 in a Lit project with a `tsconfig.json`.

```sh
pnpm add -D @ts7-lit-analyzer/analyzer-cli@alpha
pnpm exec ts7-lit-analyzer
```

For editor support, install TypeScript Native Preview in VS Code 1.140 or later and use **Extensions → Install from VSIX** with the attached archive. Verify its SHA-256 against SHA256SUMS first.

## Migration

Remove local links before installing registry packages. For older Lit Analyzer configurations, follow the [CLI migration guide](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/blob/main/docs/cli-migration.md).
