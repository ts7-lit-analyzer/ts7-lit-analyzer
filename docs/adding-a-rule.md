# Adding a rule

1. Create `rule.ts` and `rule.test.ts` in `src/template/rules/<rule-id>/`. The [slot rule](../packages/analyzer-core/src/template/rules/no-unknown-slot/rule.ts) shows how to request metadata for lazy discovery.
2. Use `defineRule` to set `id`, `defaults`, `strict` and any required metadata. Keep shared facts in `src/template/semantics/` and the decision, message and original UTF-16 range in the rule. Include the document with template findings so suppression works.
3. Register the rule in [builtins.ts](../packages/analyzer-core/src/template/rules/builtins.ts). Add its ID to the [project settings table](../packages/analyzer-core/src/project-settings/index.ts) and the [editor schema](../packages/vscode-extension/src/project-settings.schema.json). The tests compare both lists with the built-in rules.

Use `create` for independent visitors. Keep mutable state inside this factory so each file and snapshot gets fresh state. A `binding` visitor sees the original part, `write` runs after structural checks and `value` receives shared facts from the current checker.

For checks that compete for a single diagnostic, use `syntax`, `directive` or `attribute`. Return a finding or `undefined` synchronously. The first match in registration order wins even when its level is `off`. Test that disabling the winning rule suppresses its message without triggering a fallback.

### Test a rule

Write one case per entry. The test helper runs each case in a fresh project with only that rule enabled, once in eager mode and once in lazy mode.

```ts
import {markup, testRule} from '../../../../test/rule-fixture.js';

testRule('no-expressionless-property-binding', {
  valid: [markup('<input .value=${"ok"}>')],
  invalid: [
    {
      code: markup('<input .[|value|]="text">'),
      message: "Binding 'value' requires an expression.",
    },
  ],
});
```

In each invalid case, use TypeScript FourSlash-style markers `[|...|]` around the exact range of one expected diagnostic. Here the range covers `value` and excludes the dot. Valid cases have no markers and must produce no diagnostics.

From the repository root, run `pnpm --filter @ts7-lit-analyzer/analyzer-core test:integration src/template/rules/` to prepare the fixture and run all rule examples. Put precedence, suppression and multiple findings in the [integration tests](../tests/lit-rules.test.ts) and run them with `pnpm test:integration`.
