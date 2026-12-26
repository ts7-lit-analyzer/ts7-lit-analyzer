# TypeScript 7 Lit Extension

`ts7-lit-extension` connects [analyzer-core](../analyzer-core/README.md) to the TypeScript server managed by Native Preview. It checks Lit templates in open files and provides completion, hover, Go to Definition and [Quick Fix](MARKETPLACE.md#apply-a-quick-fix).

For installation, settings and examples, see [MARKETPLACE.md](MARKETPLACE.md). VS Code displays that guide in the packaged extension.

## Build a VSIX

Run all commands from the repository root with Node 26 and pnpm 12.14.0.

```sh
pnpm install --frozen-lockfile
pnpm --filter ts7-lit-extension... build
pnpm --filter ts7-lit-extension package:vsix
```

In VS Code, run **Extensions: Install from VSIX...** and select the archive in `packages/vscode-extension/dist/`. Each build clears `dist/`, including builds started by `test:providers`.

The packaged guide loads its [demo GIF](media/live-bindings.gif) from GitHub. Make sure the file is on `main` before distributing the VSIX.

## Local verification

### Native Preview archive

The editor tests and performance scenarios install TypeScript Native Preview 1.0.2 into an isolated VS Code 1.140.0 profile. Use Linux or macOS with `unzip`, `ps` and `lsof`. Linux also needs the [VS Code desktop dependencies](https://code.visualstudio.com/docs/supporting/requirements#_additional-linux-requirements). On headless Linux, install Xvfb and `xauth` and prefix the command with `xvfb-run -a`.

Run the tests in a trusted checkout or a disposable environment. On Linux, both `@vscode/test-electron` and the standalone reload test launch the test editor with `--no-sandbox`. This leaves your normal VS Code profile and system permissions unchanged.

Set `NATIVE_PREVIEW_VSIX` to an absolute path in the shell that runs the checks. Match the platform and architecture of the Node process. The supported targets are `linux-x64`, `linux-arm64`, `darwin-x64` and `darwin-arm64`. You can reuse the corresponding VS Code cache entry, which has no `.vsix` extension.

```sh
target=$(node -p "process.platform + '-' + process.arch")
case "$target" in
  darwin-*) cache="$HOME/Library/Application Support/Code" ;;
  linux-*) cache="${XDG_CONFIG_HOME:-$HOME/.config}/Code" ;;
esac
export NATIVE_PREVIEW_VSIX="$cache/CachedExtensionVSIXs/typescriptteam.native-preview-1.0.2-$target"
```

If the cached file is missing or has a different checksum, download the pinned VSIX from Visual Studio Marketplace into a temporary directory.

```sh
target=$(node -p "process.platform + '-' + process.arch")
archive_dir=$(mktemp -d) &&
  curl -fL --compressed \
    "https://marketplace.visualstudio.com/_apis/public/gallery/publishers/TypeScriptTeam/vsextensions/native-preview/1.0.2/vspackage?targetPlatform=$target" \
    -o "$archive_dir/native-preview.vsix" &&
  export NATIVE_PREVIEW_VSIX="$archive_dir/native-preview.vsix"
```

The [test helper](test/helpers/native-preview.ts) verifies the target-specific SHA-256 digest before installing the archive or launching VS Code. To check a download manually, use `sha256sum "$NATIVE_PREVIEW_VSIX"` on Linux or `shasum -a 256 "$NATIVE_PREVIEW_VSIX"` on macOS.

### Run the checks

Keep the archive exported in the same shell. The [test guide](../../tests/README.md#real-vs-code-runs) explains process isolation, workspace checks and filtering. On headless Linux, run `xvfb-run -a pnpm --filter ts7-lit-extension test:integration` for the real Extension Development Host or `xvfb-run -a pnpm test` for the full functional suite.

```sh
pnpm --filter ts7-lit-extension test:integration
pnpm --filter ts7-lit-extension test:integration orchestration.test.ts -t 'startup waiting'
pnpm --filter ts7-lit-extension test:e2e
pnpm --filter ts7-lit-extension test:e2e -t 'workspace SDK'
```

These commands build their product prerequisites. The desktop-independent `test:unit` runs directly from source. For the standalone checks below, build the packages and run `pnpm fixtures:reference` first.

| What to check                                 | Command                                                |
| --------------------------------------------- | ------------------------------------------------------ |
| The VSIX you just built, in a clean profile   | `pnpm --filter ts7-lit-extension test:installed`       |
| SDK selection and connection                  | `pnpm --filter ts7-lit-extension probe:native-preview` |
| Diagnostics, completion, hover and navigation | `pnpm --filter ts7-lit-extension test:providers`       |

To check Quick Fix, run `pnpm --filter ts7-lit-extension test:providers` for the [development host scenarios](e2e/quick-fixes.ts), then `pnpm --filter ts7-lit-extension test:vsix` to package and test the installed extension. The development driver checks diagnostic filtering, cancellation, atomic edits, replay, changes to a dependency and server restarts. Set `LIT_TEST_SHOW_WINDOW=1` and keep the window focused to exercise Undo. The hidden driver restores the saved fixture between checks. The installed driver applies a Boolean binding correction.

The first run may download VS Code. Test windows start hidden and can briefly take focus. Set `LIT_TEST_SHOW_WINDOW=1` for a visible run.

Run `pnpm --filter ts7-lit-extension test:e2e -t 'native and Lit HTML formatting'` to exercise **Format Document** and **Format Selection**. The [driver](e2e/formatting.ts) first verifies both commands on a separate clean file. It then observes the native response before Lit runs and checks the complete editor buffer afterward. In one document pass, Native Preview indents a `return` and adjusts whitespace inside two interpolations while Lit indents both templates. The selection covers three markup lines and receives an empty native list. Both cases check repeated formatting, cursor movement, an edit, reopening the same URI at the same version and restarting the server during a delayed response.

Native Preview provides the formatting parameters and response edits without a request version or cancellation token. The client handles cancellation and application. The extension adds [current HTML indentation](MARKETPLACE.md#format-html-indentation) through the two response hooks and retires those callbacks on disconnect. An unavailable hook, an expired analysis or a conflicting change leaves the native response intact.

Run `pnpm --filter ts7-lit-extension test:e2e -t 'local element rename'` to exercise **Rename Symbol** against Native Preview. The [driver](e2e/rename.ts) checks cold and warm commands, native symbol handling, unsaved edits, stale input, cancellation and reconnection. Set `LIT_TEST_SHOW_WINDOW=1` and keep the window focused for the Undo check. The [installed test](test/packaging/installed-driver.ts) checks the counter registration and both tag pairs in the packaged extension.

[Tag rename](MARKETPLACE.md#rename-a-local-custom-element) verifies the accepted program, open buffers and local files. It limits a request to 1,024 local source and configuration files and 2,048 observed paths for lookup and directory checks. For projects with wildcard selection it observes directory versions within the local config directory, up to 8,192 entries. It skips installed trees and repository metadata and rejects linked directories. The current program supplies all sources. Fresh native lookups can veto changed import routes, and a final native configuration parse can reject a changed root set. Known inputs are checked again at delivery. There is no filesystem lock. A disk change after the last read can race the editor's preview or application.

For a [manual check](../../docs/editor-acceptance.md), run `pnpm editor:prepare ../lit-editor-check` with a new or empty destination. [Case T23](../../docs/editor-acceptance.md#t23--inline-svg-and-lit-fragments) covers SVG completions, navigation and diagnostics.

### Typing regressions

Run these checks separately on an idle machine.

- `pnpm test:perf editor-catalog` exercises the reference Catalog, diagnostics after disk changes and current provider responses. See the [performance guide](../../docs/performance.md) for comparisons and reports.
- `pnpm test:perf editor-typing` measures how quickly completions respond to edits.
- `pnpm test:perf editor-discovery` checks whether editing one template triggers unnecessary work in another open file.

## Troubleshooting

Open **Output → TypeScript 7 Lit Analyzer**.

| Message                                         | What to check                                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `server.unavailable`                            | Enable Native Preview and [select a compatible SDK](MARKETPLACE.md#enable-template-checks). Confirm that `server.ready` appears. |
| `project.unavailable`                           | Check that the open file belongs to the expected TypeScript project.                                                             |
| `configuration.invalid`                         | Fix duplicate analyzer entries or invalid rules in `tsconfig.json` and save. The editor uses defaults until then.                |
| `analysis.incomplete` or `discovery.incomplete` | Set `ts7LitAnalyzer.logging.level` to `verbose` to identify skipped checks.                                                      |
| `analysis.failed`                               | Save the file. If the error persists, restart the TypeScript server.                                                             |

For stale or slow results, switch logging to `debug` and [trace one edit](../../docs/editor-acceptance.md#read-one-edit-in-output). Review paths and module names before sharing logs.
