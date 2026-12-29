# Published legacy CLI issues reproduced with Lit 3

The [comparison table](../parity.md#verified-fixes-for-reported-legacy-cli-cases) links the original reports. On the two inputs selected for false positives, `lit-analyzer@2.0.3` reported 27 errors and 5 warnings. The TS7 CLI reported zero diagnostics and zero incomplete checks. Several CSS errors can come from one selector.

## Scope and results

On 2026-12-29, the npm registry listed [2.0.3](https://registry.npmjs.org/lit-analyzer/2.0.3) as the latest release. Its tarball integrity matched the [legacy lockfile](../../tests/fixtures/legacy/pnpm-lock.yaml). The comparison used Node 26.12.1, pnpm 12.14.0, Lit 3.3.2 and lit-html 3.3.3. The published CLI loaded TypeScript 5.2.2. The built TS7 CLI used TypeScript 7.1.1-rc at [`99ce3b6`](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/commit/99ce3b60f908dbf5b203c5c2da6a8c3f01bb0e45). Both compilers accepted all three source files. The template checks ran on matching selections with the same strict profile and explicit rule overrides.

| Selection                     | Published legacy CLI                                                                       | TS7 CLI                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `bindings.ts` and `styles.ts` | 11 binding and markup errors, 16 CSS errors and 5 CSS warnings. Exit 1.                    | Clean with `--fail-on-incomplete`. Exit 0.                                                           |
| `controls.ts`                 | 8 errors and 1 warning. Misses both default converter mismatches and the SVG typo. Exit 1. | 11 errors and 1 warning. All 12 findings target the intended mistakes. No incomplete checks. Exit 1. |

Both compilers check the surrounding TypeScript. The Lit analyzers check the bindings. A string array implements `Iterable<string>`, and `this.item!` has both required fields. The controls import the component and supply a numeric array and an object missing `size`. The [binding rules](../../openspec/specs/lit-binding-rules/spec.md#requirement-lit-values-and-directive-placement) distinguish an omitted write from a value that still needs checking. The custom converter case checks only the declaration. No package code from an issue was executed.

### Expected diagnostic locations

Check the printed locations as well as the exit codes. Line numbers refer to the files created below. The event check needs explicit enablement even in strict mode.

| File          | Expected results                                                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bindings.ts` | Legacy flags the converter factory on line 16, assignments on 20 and 28, Lit values on 29–31, three event names on 32–33 and closing tags on 34–35. TS7 reports nothing.    |
| `styles.ts`   | Legacy reports selector errors on 4–6, warnings on 7–11 and syntax errors on 14, 17 and 20. TS7 reports nothing.                                                            |
| `controls.ts` | Both flag each line from 14 through 21 and the unknown CSS property on 24. TS7 additionally reports `no-incompatible-property-type` on 7–8 and `no-unknown-tag-name` on 22. |

## Reproduce

Use the [historical setup](../parity.md#reproducible-baseline) and run `pnpm build` and `pnpm fixtures:legacy` from the repository root. Run the following in a Bash subshell on macOS or Linux. It prints the temporary project path for inspection.

```sh
set -eu
root="$PWD"
legacy="$root/tests/fixtures/legacy/node_modules"
current="$root/packages/analyzer-cli/dist/bin.js"
sample="$(mktemp -d)"
cd "$sample"
ln -s "$legacy" node_modules
echo '{"type":"module","private":true}' > package.json
cat > tsconfig.json <<'JSON'
{
  "compilerOptions": {
    "strict": true, "experimentalDecorators": true, "useDefineForClassFields": false,
    "skipLibCheck": true, "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler",
    "plugins": [
      {"name": "ts-lit-plugin", "strict": true,
       "rules": {"no-unknown-event": "error", "no-invalid-css": "error",
                 "no-unknown-attribute": "error", "no-missing-import": "error"}},
      {"name": "ts7-lit-analyzer", "strict": true,
       "rules": {"no-unknown-event": "error", "no-invalid-css": "error",
                 "no-unknown-attribute": "error", "no-missing-import": "error"}}
    ]
  },
  "include": ["*.ts"]
}
JSON
cat > bindings.ts <<'TS'
import {html, LitElement, noChange, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {ifDefined} from 'lit/directives/if-defined.js';

interface Point { x: number }
interface Size { size: number }
class Quantity { amount = 3; }
function makeConverter() {
  return {fromAttribute: (v: string | null) => ({amount: Number(v)})};
}

@customElement('audit-card')
export class Card extends LitElement {
  @property({attribute: false}) entries?: Iterable<string>;
  @property({attribute: false}) item?: Point & Size;
  @property({converter: makeConverter()}) declare amount: Quantity;
  @property({attribute: false}) action?: () => void;

  override render() {
    return html`<audit-card .item=${this.item!}></audit-card>`;
  }
}
declare global { interface HTMLElementTagNameMap {'audit-card': Card} }

declare const values: string[];
declare const label: string | null;
declare const selected: boolean;
html`<audit-card .entries=${values}></audit-card>`;
html`<span class="${ifDefined(label)}"></span>`;
html`<span .title=${selected ? noChange : 'ok'}></span>`;
html`<a aria-current=${selected ? 'page' : nothing}></a>`;
html`<dialog @close=${() => {}} @cancel=${() => {}}></dialog>`;
html`<section @transitionend=${() => {}}></section>`;
html`<colgroup> ${''} </colgroup>`;
html`<p> <div></div></p>`;
TS
cat > styles.ts <<'TS'
import {css, html} from 'lit';

css`
  .item:has(+ .next) { display: flex; }
  .item:has(~ .other) { display: block; }
  *:has(> input) { color: red; }
  @container (min-width: 24rem) { aside { display: grid; } }
  p { color-scheme: light dark; }
  h1 { text-wrap: balance; }
  section { content-visibility: auto; }
  button { anchor-name: --toggle; }
`;
html`<style>
  @keyframes hue { 0% { opacity: 0.1; } 100% { opacity: 1; } }
</style>`;
html`<style>
  @import url("./local-theme.css");
</style>`;
html`<style>
  @media (min-width: 39em) { aside { color: green; } }
</style>`;
TS
cat > controls.ts <<'TS'
import {html, LitElement, noChange} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import './bindings.js';

@customElement('audit-actions')
export class Actions extends LitElement {
  @property() action?: () => void;
  @property() data?: Record<string, number>;
}
declare global { interface HTMLElementTagNameMap {'audit-actions': Actions} }

declare const label: string | null;
declare const selected: boolean;
html`<audit-card .entries=${[1]}></audit-card>`;
html`<audit-card .item=${{x:1}}></audit-card>`;
html`<span class=${label}></span>`;
html`<span .title=${selected ? noChange : 3}></span>`;
html`<a aria-current=${selected ? 'page' : {x: 1}}></a>`;
html`<dialog @cancell=${() => {}}></dialog>`;
html`<section @transitioned=${() => {}}></section>`;
html`<section>unclosed`;
html`<svg><circel /></svg>`;
html`<style>
  .item { nonexistent-property: hidden; }
</style>`;
TS
node "$legacy/typescript/bin/tsc" -p . --noEmit
"$root/node_modules/.bin/tsc" -p . --noEmit

compare_legacy_cli() {
  node "$legacy/lit-analyzer/cli.js" "$@" --format list --noColor
}
compare_ts7_cli() {
  node "$current" "$@" --format list --no-color --show-incomplete --fail-on-incomplete
}
expect_findings() {
  status=0
  "$@" || status=$?
  test "$status" -eq 1
}

expect_findings compare_legacy_cli bindings.ts styles.ts
compare_ts7_cli bindings.ts styles.ts
expect_findings compare_legacy_cli controls.ts
expect_findings compare_ts7_cli controls.ts
mkdir -p nested/src
cp tsconfig.json nested/base.json
echo '{"extends":"./base.json","include":["src/*.ts"]}' > nested/tsconfig.json
cat > nested/src/a.ts <<'TS'
import {html} from 'lit';
html`<div @notarealevent=${() => {}}></div>`;
TS
cd nested
expect_findings compare_legacy_cli src
expect_findings compare_ts7_cli src
cd src
compare_legacy_cli a.ts
expect_findings compare_ts7_cli a.ts
cd "$root"
printf 'Inputs retained in %s\n' "$sample"
```

## Inherited settings

The final four runs check the same event typo in `nested/src/a.ts`. Both CLIs report it from `nested`. From `nested/src`, legacy exits 0 with no findings, while TS7 still reports `no-unknown-event` at line 2. The [legacy](../../tests/legacy-cli-baseline.test.ts) and [TS7](../../packages/analyzer-cli/e2e/configuration.test.ts) tests separately cover an inherited unknown-tag rule.

## Limits

These are reduced CLI cases. They do not establish VS Code behavior or describe every version of the upstream source. The named interfaces and non-null assertion matter for the intersection case. The whitespace around the expression matters for the `colgroup` case. An empty `colgroup` alone passed in both CLIs.

The screening runs also found cases where both tools accepted the tested input, including a callable `handleEvent`, an explicit Boolean attribute alias and an extensionless import under Bundler resolution. Those cases are excluded. TS7 accepted some arbitrary strings in native attributes such as `formmethod`, so acceptance alone does not establish keyword validation.
