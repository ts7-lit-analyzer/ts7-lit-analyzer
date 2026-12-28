# Migrate from lit-analyzer to the TS7 CLI

[Install the CLI](../README.md#check-lit-templates) and run it from your project root. The command reads configuration from `tsconfig.json`. You can use it without installing a TypeScript plugin.

## Update the project settings

Rename the `ts-lit-plugin` entry in `compilerOptions.plugins` to `ts7-lit-analyzer` and remove unsupported options. If you still use both tools, keep both entries. With only the legacy entry, TS7 warns and uses defaults and command-line flags. Duplicate TS7 entries fail configuration.

For a shared profile, save this example as `base.json` beside `tsconfig.json`.

```json
{
  "compilerOptions": {
    "plugins": [
      {
        "name": "ts7-lit-analyzer",
        "strict": true,
        "rules": {"no-unknown-event": "error", "no-unclosed-tag": "warn"},
        "htmlTemplateTags": ["view"],
        "globalEvents": ["ready"],
        "customHtmlData": "./names.json"
      }
    ]
  }
}
```

Add `"extends": "./base.json"` to `tsconfig.json`. Create `names.json` as shown below or omit `customHtmlData` if you do not need it.

- Relative bases and HTML data paths resolve from the file that declares them. This keeps settings intact when you run from a subdirectory, where the legacy CLI could lose a relative base.
- The last explicit `plugins` array replaces earlier arrays. Use `"plugins": []` in a child to reset the settings. An unresolved base fails even if a later file overrides its settings.
- Lit imports and aliases work automatically. Add other spellings such as `view` or `theme.sheet` to exactly one of `htmlTemplateTags`, `cssTemplateTags` or `scssTemplateTags`.
- If you listed Lit's `svg` tag or its alias in `htmlTemplateTags`, remove that entry. It forces HTML parsing and prevents [SVG fragment checks](svg.md).

## Migrate rule levels

The CLI selects the [default or strict profile](parity.md#rule-matrix) first. Use `--strict` or `--no-strict` to change it for one run. Then it applies configured `rules` followed by command-line overrides. The last override for each rule wins.

```sh
pnpm exec ts7-lit-analyzer --strict --rules.no-unknown-tag-name off src
```

| Level   | Accepted settings                          |
| ------- | ------------------------------------------ |
| Off     | `"off"`, `false`, `0`                      |
| Warning | `"warn"`, `"warning"`, `"on"`, `true`, `1` |
| Error   | `"error"`, `2`                             |

A single level can also appear in a one-element array. In project settings, write numbers and Booleans without quotes. For example, `2` and `[2]` select error. The strings `"2"`, `"1"`, `"0"`, `"true"` and `"false"` are invalid even in arrays. The CLI accepts these five spellings as arguments. A command-line override cannot repair a malformed project. VS Code reports the problem in Output and uses defaults for that project until you save a valid profile.

### Replace retired rule switches

Remove all eight switches from the effective `ts7-lit-analyzer` entry. Both hosts now use one explicit level per rule. [The CLI](../packages/analyzer-cli/e2e/project.test.ts) exits with status 2 and leaves any existing report untouched if a switch is still present, even when it is false or a flag overrides the same rule. [VS Code](../tests/editor/editor-driver.ts) reports `configuration.invalid` in Output and uses defaults for that project until you save the repaired profile.

- For `false`, delete the key and let the profile determine the level.
- For `true`, add the entries below to `rules` only where a level is missing. **Keep any existing explicit level**, including a value in a one-element array.

| Remove                  | Add to `rules` when true              |
| ----------------------- | ------------------------------------- |
| `skipCssChecks`         | `"no-invalid-css": "off"`             |
| `skipMissingImports`    | `"no-missing-import": "off"`          |
| `skipUnknownTags`       | `"no-unknown-tag-name": "off"`        |
| `skipUnknownAttributes` | `"no-unknown-attribute": "off"`       |
| `skipUnknownProperties` | `"no-unknown-property": "off"`        |
| `skipUnknownSlots`      | `"no-unknown-slot": "off"`            |
| `checkUnknownEvents`    | `"no-unknown-event": "warn"`          |
| `skipTypeChecking`      | Set all seven rules below to `"off"`. |

For example, if you used `skipTypeChecking: true`, merge these seven entries into your existing `rules` object.

```json
{
  "no-invalid-boolean-binding": "off",
  "no-noncallable-event-binding": "off",
  "no-boolean-in-attribute-binding": "off",
  "no-complex-attribute-binding": "off",
  "no-nullable-attribute-binding": "off",
  "no-incompatible-type-binding": "off",
  "no-incompatible-property-type": "off"
}
```

If you also set `"no-incompatible-type-binding": [2]`, keep that entry and copy only the other six.

Hosts using [the public settings export](../tests/installed-consumer.ts) should remove imports of `ruleAliases` and use the read-only `ruleIds` array for the supported rule names. Use `ruleIds.toSorted()` to get a sorted copy. Calling `ruleIds.sort()` on the frozen array throws a `TypeError`. Use `ruleProfile` to validate the selected entry.

The CLI still uses `externalHtmlTagNames` when `globalTags` is absent. An explicit `"globalTags": []` disables the fallback.

Remove editor formatting and suggestion options and import-depth limits. The CLI rejects these settings and Closure Safe Types. Omit `securitySystem` or set it to `"off"`.

## Register generic elements

TS7 adds `no-missing-generic-element-type-definition` as an error in both profiles. If a global registration of a generic class lacks an entry in `HTMLElementTagNameMap`, the [CLI reports the error at the registration](../packages/analyzer-cli/e2e/project.test.ts) and exits with status `1`. The opt-in `no-missing-element-type-definition` rule can stay off.

[Declare the tag and its type arguments](parity.md#generic-element-registration) to restore property checks. During migration, you can lower the severity for one run and see which bindings still lack type information.

```sh
pnpm exec ts7-lit-analyzer --rules.no-missing-generic-element-type-definition warn --show-incomplete
```

For both the CLI and VS Code, add `"no-missing-generic-element-type-definition": "warn"` to the analyzer's `rules` in `tsconfig.json`. Setting it to `"off"` hides the registration error. In either case, `--fail-on-incomplete` still rejects incomplete checks.

## Custom HTML data

Use `globalTags`, `globalAttributes` and `globalEvents` for extra names. For value lists, `customHtmlData` accepts HTML Data 1 or 1.1 objects, local JSON paths or an array of both. It cannot load URLs or Custom Elements Manifests, register a component or establish its property types. Only the CLI reads `customHtmlData` and `disable`.

Save this example as `names.json`.

```json
{
  "version": 1.1,
  "globalAttributes": [{"name": "tone", "values": [{"name": "dark"}]}],
  "tags": [
    {
      "name": "button",
      "attributes": [
        {"name": "tone", "valueSet": "extra"},
        {"name": "busy", "valueSet": "v"},
        {"name": "ondone"}
      ]
    }
  ],
  "valueSets": [{"name": "extra", "values": [{"name": "light"}]}]
}
```

| Configuration                              | Allowed on a button | Allowed on a div |
| ------------------------------------------ | ------------------- | ---------------- |
| As shown                                   | `dark`, `light`     | `dark`           |
| Remove the button's `valueSet` from `tone` | Any text            | `dark`           |
| Remove the global `values` from `tone`     | Any text            | Any text         |

Custom choices are case-sensitive. The first row rejects `Dark`. The reserved `v` set models Boolean presence. Platform and component constraints still apply. An unresolved conversion can still leave a check incomplete.

The `ondone` attribute adds the event `done` on buttons. For the global event `ready`, legacy lowercases names and accepts both `@ready` and `@Ready`. TS7 follows DOM event casing and reports `@Ready` when the unknown-event check is enabled.

## Update a host using ruleLevel

The core `./project-settings` entry point now exposes `ruleLevel(id, input)`. Remove a third argument of `false` or `undefined`. If you passed `true`, convert your command-line tokens before calling the validator. This migration also works with the previous package.

```ts
import {ruleLevel} from '@ts7-lit-analyzer/analyzer-core/project-settings';

const scalars = new Map<string, boolean | number>([
  ['false', false],
  ['true', true],
  ['0', 0],
  ['1', 1],
  ['2', 2],
]);

function argumentLevel(id: string, token: string) {
  return ruleLevel(id, scalars.get(token) ?? token);
}
```

If your parser supplied a one-element array of argument text, apply the conversion to that element. Pass saved project values directly to `ruleLevel`. TypeScript now rejects the old three-argument call. JavaScript ignores the extra argument, so an unconverted `"2"` fails validation.

## Update CI scripts

Replace `--noColor`, `--maxWarnings`, `--failFast` and `--outFile` with `--no-color`, `--max-warnings`, `--fail-fast` and `--out-file`. The old spellings fail.

```sh
pnpm exec ts7-lit-analyzer --max-warnings 0 --fail-on-incomplete --fail-fast --out-file report.txt src
```

| Area       | TS7 behavior                                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Inputs     | Legacy scans `src` by default. TS7 scans the working directory. Pass `src` to limit it. Quoted globs resolve from the working directory even with `--project`.                                                                                   |
| Selection  | Only project source files qualify. Overlapping inputs count once. Unmatched globs, empty selections and explicit dependencies, declaration files or files outside the project fail.                                                              |
| Warnings   | `--max-warnings N` permits N warnings. The default `-1` permits any number. Legacy filtered warnings before counting. TS7 counts them even with `--quiet`.                                                                                       |
| Coverage   | `--fail-on-incomplete` rejects incomplete or disabled analysis independently of strict mode. With `disable: true`, the CLI skips selection and leaves the report untouched.                                                                      |
| Early exit | `--fail-fast` stops after the first failing file. Later files can still supply component metadata.                                                                                                                                               |
| Reports    | `code`, `list` and `markdown` use one-based UTF-16 positions with exclusive ends. Legacy list columns started at zero.                                                                                                                           |
| Output     | On exit 0 or 1, the CLI prints the report to stdout or atomically replaces the file specified by `--out-file`. File reports omit color. Status 2 preserves the previous report. See [exit codes](../packages/analyzer-cli/README.md#exit-codes). |
| Logging    | Operational messages go to stderr. `logging` accepts `off` (default), `error`, `warn`, `debug` and `verbose`. Use `--debug` for the project, profile and stop reason. Failures and migration notices always appear.                              |

The default `code` report now prints a file heading once per severity and labels each finding. In VS Code, follow the link on the start of a range to open the source. The first summary line reports errors and warnings with a separate incomplete count when needed. The next line gives checked and affected file counts. Add `--show-incomplete` to inspect the gaps. If a script expects a path on each finding, switch to `--format list`. Both `list` and `markdown` keep their previous layouts and include issue details automatically.

The [CLI comparison](parity.md#cli-compatibility) summarizes verified differences. The [legacy baseline](../tests/legacy-cli-baseline.test.ts), [TS7 CLI configuration](../packages/analyzer-cli/e2e/configuration.test.ts), [TS7 CLI projects](../packages/analyzer-cli/e2e/project.test.ts) and [HTML data tests](../tests/lit-rules.test.ts) cover these cases.
