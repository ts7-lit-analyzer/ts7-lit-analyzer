# Lit presence bindings on data attributes

Can `?data-loading=${busy}` drive a CSS selector? **Yes.** Lit adds and removes the attribute. For [#108](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/108), TS7 accepts this use of a generic `data-*` name and still checks the expression against `boolean | null | undefined`. An explicit alias or HTML data entry keeps its own conversion policy.

## Browser observation

On 2026-12-26 a Chromium webview in VS Code 1.140.0 rendered the same template repeatedly with lit-html 3.3.3. A div, an autonomous custom element and an SVG group agreed on every render.

| Value     | `hasAttribute('data-loading')` | `matches('[data-loading]')` | `getAttribute('data-loading')` | Input `disabled` | Input `type` |
| --------- | ------------------------------ | --------------------------- | ------------------------------ | ---------------- | ------------ |
| `true`    | true                           | true                        | `""`                           | true             | `"text"`     |
| `false`   | false                          | false                       | `null`                         | false            | `"text"`     |
| `null`    | false                          | false                       | `null`                         | false            | `"text"`     |
| `"false"` | true                           | true                        | `""`                           | true             | `"text"`     |

To reproduce in a fresh browser document, load `html` and `render` from the pinned `lit` package. For example, use the following module as the entry point in a disposable copy of the [Vite Playground](../../tests/fixtures/reference/apps/playground/src/main.ts) and run `pnpm --dir tests/fixtures/reference dev` from the repository root in that copy. Inspect the console on the Playground page.

```js
import {html, render} from 'lit';

customElements.define('x-thing', class extends HTMLElement {});
const root = document.querySelector('main');
for (const busy of [true, false, true, false, null, 'false']) {
  render(
    html`<div ?data-loading=${busy}></div>
      <x-thing ?data-loading=${busy}></x-thing>
      <input ?disabled=${busy} ?type=${busy} />
      <svg><g ?data-loading=${busy}></g></svg>`,
    root
  );

  const input = root.querySelector('input');
  for (const element of root.querySelectorAll('div, x-thing, g')) {
    console.log(
      busy,
      element.localName,
      element.hasAttribute('data-loading'),
      element.matches('[data-loading]'),
      element.getAttribute('data-loading'),
      input.disabled,
      input.type
    );
  }
}
```

The string `"false"` is truthy and activates the selector. TS7 flags this surprising input. Ordinary `data-loading=${busy}` serializes a boolean as text, so both resulting strings leave the attribute present. Use `?` for presence or convert to text explicitly. The probe covers one browser engine and a custom element without its own converter.

## Analyzer comparison

Both profiles agreed within each build. With the [issue's two templates](https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/issues/108), TS7 at `f922687` rejected `?data-loading` and `?type`. The pinned legacy CLI rejected only `?type`. Both accepted `?disabled`.

The [reference example](../../tests/fixtures/reference/apps/playground/examples/data-presence.ts) adds the cases below. The historical comparison used the same bindings in separate templates in a disposable copy of the legacy project, selecting the extended source alongside a separate configured root for the two controls. The TS7 reference run selects only this example in the Playground examples project. Both projects use strict TypeScript, DOM declarations and Lit 3.3.2.

| Binding                                          | Legacy 2.0.3, TS 5.2.2 | TS7 7.1.0-beta at `f922687` | TS7 with #108               |
| ------------------------------------------------ | ---------------------- | --------------------------- | --------------------------- |
| Generic native boolean or custom nullable toggle | Accepted               | Invalid target              | Accepted                    |
| Inline SVG group with boolean toggle             | Parser skips child     | Invalid target              | Accepted                    |
| Generic toggle with string source                | Accepted               | Invalid target              | Incompatible source         |
| Explicit String alias and input `type`           | General type error     | Invalid target              | Invalid target              |
| Boolean alias and input `disabled`               | Accepted               | Accepted                    | Accepted                    |
| Ordinary data text                               | Accepted               | Accepted                    | Accepted                    |
| Ordinary data boolean                            | Accepted               | Boolean serialization error | Boolean serialization error |

The [CLI assertions](../../packages/analyzer-cli/e2e/playground.test.ts) check the four remaining errors and their exclusive UTF-16 ranges. The [rule interactions](../../tests/lit-rules.test.ts) check that disabling a rule never transfers its error to another rule.

## Reproduce the comparison

Use Node 26 and pnpm 12.14.0 at the repository root. Each analyzer should exit 1 for the selected example. The historical commands are optional and use a separate project with the example as its only source root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm fixtures:reference
example=tests/fixtures/reference/apps/playground/examples
for profile in --no-strict --strict; do
  node packages/analyzer-cli/dist/bin.js --project "$example/tsconfig.json" "$profile" --format list --no-color "$example/data-presence.ts"
done

pnpm fixtures:legacy
mkdir -p .test-dist
sample=$(mktemp -d .test-dist/data-presence.XXXXXX)
mkdir "$sample/src"
cp tests/fixtures/legacy/package.json tests/fixtures/legacy/tsconfig.json "$sample/"
ln -s "$PWD/tests/fixtures/legacy/node_modules" "$sample/node_modules"
cp "$example/data-presence.ts" "$sample/src/"
(
  cd "$sample" || exit 1
  ./node_modules/.bin/lit-analyzer src/data-presence.ts --format list --noColor
  ./node_modules/.bin/lit-analyzer src/data-presence.ts --strict --format list --noColor
)
```
