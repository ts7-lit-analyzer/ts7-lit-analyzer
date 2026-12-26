import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'vitest';
import {AnalysisCapability} from '../packages/analyzer-core/dist/index.js';
import {fieldBindings, separateBase} from './helpers/declaration-metadata.js';
import {modes, names, setup, type CheckContext} from './metadata-project.js';

const independentControl =
  fieldBindings + '\nhtml`<x-direct appearance="wide"></x-direct>`;';

function evidence({view, result}: Pick<CheckContext, 'view' | 'result'>) {
  const mixed = view.byTagName('mixed-field');
  assert.ok(mixed);
  return {
    aliases: names(mixed).sort(),
    bindings: mixed.bindingEvidence,
    configurations: mixed.memberConfigurations,
    incomplete: mixed.analysis.incomplete,
    direct: names(view.byTagName('plain-field')).sort(),
    gaps: result.issues.map((issue) => issue.code),
    diagnostics: result.diagnostics.map(({source, range, message}) => ({
      source,
      range,
      message,
    })),
  };
}

for (const mode of modes) {
  test(
    mode +
      ' rejects unproven local mixin heritage without losing the direct subclass',
    async (t) => {
      const {dist, file, check} = await setup(t.onTestFinished, {
        includeFields: true,
        installed: true,
      });
      await writeFile(file, fieldBindings);
      const js = join(dist, 'cards.js');
      const dts = join(dist, 'cards.d.ts');
      const runtime = await readFile(js, 'utf8');
      const declarations = await readFile(dts, 'utf8');
      const edits: [string, string | RegExp, string][] = [
        [js, 'return WithExtra;', 'return TextField;'],
        [js, 'extends Parent', 'extends TextField'],
        [
          js,
          'return WithExtra;',
          'WithExtra.properties = {}; return WithExtra;',
        ],
        [
          js,
          'return WithExtra;',
          'if (unknown) return Parent; return WithExtra;',
        ],
        [js, 'this.active = false;', 'this.ready = false;'],
        [js, 'withExtra(BaseField)', 'withExtra(TextField)'],
        [
          js,
          'export class MixedField',
          'withExtra = replace([], withExtra); export class MixedField',
        ],
        [
          js,
          'export class MixedField',
          '({withExtra} = overrides); export class MixedField',
        ],
        [
          js,
          'function withExtra(Parent)',
          'const withExtra = other; function withExtra(Parent)',
        ],
        [
          js,
          /function withExtra\(Parent\) \{[\s\S]*?\n\}/,
          'const withExtra = () => TextField; function unrelated() { $& }',
        ],
        [
          js,
          'class WithExtra extends Parent',
          '@replace class WithExtra extends Parent',
        ],
        [
          js,
          'class WithExtra extends Parent {',
          'class WithExtra extends Parent { static properties = {};',
        ],
        [dts, 'active: boolean;', 'ready: boolean;'],
        [
          dts,
          'type Constructor<T> = new (...args: any[]) => T;',
          'type Constructor<T> = new (...args: any[]) => { ready: boolean };',
        ],
        [
          dts,
          /Constructor<\{\s*active: boolean;\s*\}> & typeof BaseField/,
          'typeof TextField & typeof BaseField',
        ],
      ];

      for (const [path, from, to] of edits) {
        const original = path === js ? runtime : declarations;
        const changed = original.replace(from, to);
        assert.notEqual(changed, original, to);
        await writeFile(path, changed);

        const current = await check(mode, evidence);
        assert.deepEqual(current.direct, ['is-ready', 'name'], to);
        assert.deepEqual(current.aliases, [], to);
        assert.ok(current.incomplete & AnalysisCapability.attributes, to);

        if (path === js) {
          assert.deepEqual(
            current.diagnostics.map((item) => item.source),
            ['no-incompatible-type-binding', 'no-incompatible-type-binding'],
            to
          );
        }

        await writeFile(path, original);
      }
    }
  );

  test(
    mode +
      ' requires the declared base import at the installed local mixin call',
    async (t) => {
      const {app, pkg, dist, file, check} = await setup(t.onTestFinished, {
        includeFields: true,
        installed: true,
        manifest: true,
      });

      await separateBase(pkg, join(app, '../node_modules'));
      await writeFile(file, independentControl);
      const js = join(dist, 'cards.js');
      const dts = join(dist, 'cards.d.ts');
      const runtime = await readFile(js, 'utf8');
      const declarations = await readFile(dts, 'utf8');
      const imported = declarations.replace(
        '& typeof BaseField;',
        '& typeof Base;'
      );
      assert.notEqual(imported, declarations);
      assert.ok(
        declarations.includes('{ Base }') && runtime.includes('{ Base }')
      );

      for (const [declaration, implementation, verified] of [
        [imported, runtime, false],
        [
          declarations
            .replace('{ Base }', '{ Base, Base as Shared }')
            .replace('& typeof BaseField;', '& typeof Shared;'),
          runtime.replace(
            'export class MixedField extends withExtra(BaseField)',
            'class Shared extends LitElement {} export class MixedField extends withExtra(Shared)'
          ),
          false,
        ],
        [
          declarations,
          runtime
            .replaceAll('BaseField', 'HiddenField')
            .replace('{ Base }', '{ Base, Base as BaseField }')
            .replace('withExtra(HiddenField)', 'withExtra(BaseField)'),
          false,
        ],
        [
          imported,
          runtime.replace('withExtra(BaseField)', 'withExtra(Base)'),
          true,
        ],
      ] as const) {
        await writeFile(dts, declaration);
        await writeFile(js, implementation);
        await check(mode, ({view}) => {
          assert.deepEqual(names(view.byTagName('x-direct')), ['appearance']);
          const mixed = view.byTagName('mixed-field');
          assert.ok(mixed);
          assert.deepEqual(names(mixed), verified ? ['appearance'] : []);
          if (!verified) {
            assert.ok(
              mixed.analysis.incomplete & AnalysisCapability.attributes
            );
          }
        });
      }
    }
  );

  test(
    mode +
      ' requires a stable local mixin argument even when its binding is restored',
    async (t) => {
      const {dist, file, check} = await setup(t.onTestFinished, {
        includeFields: true,
      });
      await writeFile(file, independentControl);
      const js = join(dist, 'cards.js');
      const runtime = await readFile(js, 'utf8');
      const receive =
        /export class MixedField extends withExtra\(BaseField\) \{\s*\}/;
      for (const edit of [
        'const original = BaseField; [BaseField] = [TextField];\n$&\n[BaseField] = [original];',
        '({BaseField} = {BaseField: TextField});',
        '({nested: [BaseField]} = {nested: [TextField]});',
        'for (BaseField of [TextField]) {}',
        'function swap() { [BaseField] = [TextField]; } swap();',
        'eval("BaseField = TextField");',
        '(eval)("withExtra = () => TextField");',
      ]) {
        const changed = runtime.replace(
          receive,
          edit.includes('$&') ? edit : edit + '\n$&'
        );
        assert.notEqual(changed, runtime);
        await writeFile(js, changed);
        await check(mode, (context) => {
          const mixed = evidence(context);
          assert.deepEqual(mixed.aliases, [], edit);
          assert.ok(mixed.incomplete & AnalysisCapability.attributes, edit);
          assert.deepEqual(names(context.view.byTagName('x-direct')), [
            'appearance',
          ]);
        });
      }

      await writeFile(
        js,
        runtime + '\nconst options = {withExtra: true}; options.withExtra;'
      );
      const unchanged = await check(mode, evidence);
      assert.deepEqual(unchanged.aliases, ['is-ready', 'name']);
    }
  );

  test(
    mode +
      ' refreshes mixed field aliases after a JS-only rebuild and restoration',
    async (t) => {
      const {dist, file, check} = await setup(t.onTestFinished, {
        includeFields: true,
      });
      await writeFile(file, fieldBindings);
      const js = join(dist, 'cards.js');
      const original = await readFile(js, 'utf8');
      await check(mode, async (context) => {
        const initial = evidence(context);
        assert.deepEqual(initial.aliases, ['is-ready', 'name']);
        assert.deepEqual(initial.gaps, []);
        const saved = structuredClone(initial);

        for (const alias of ['available-now', 'is-ready']) {
          await writeFile(
            js,
            original.replace("'is-ready'", "'" + alias + "'")
          );
          await context.registry.update([]);
          const refreshed = evidence(await context.analyze());
          assert.deepEqual(refreshed, await check(mode, evidence));
          assert.deepEqual(refreshed.aliases, [alias, 'name']);
          assert.deepEqual(refreshed.direct, refreshed.aliases);
          const old = fieldBindings.lastIndexOf('is-ready');
          const hover = await context.session.hover(file, old + 1);
          assert.equal(!!hover, alias === 'is-ready');
          assert.equal(
            refreshed.bindings?.find(
              (binding) => binding.memberName === 'ready'
            )?.name,
            alias
          );
          assert.deepEqual(evidence(context), saved);
        }
      });
    }
  );

  test(
    mode + ' invalidates local mixin proofs on base augmentation and repair',
    async (t) => {
      const {file, check} = await setup(t.onTestFinished, {
        includeFields: true,
        installed: true,
      });
      const second =
        'html`<mixed-text-field status="ok" .ready=${"yes"}></mixed-text-field>`;';
      const source = fieldBindings + '\n' + second;
      const collision =
        "\ndeclare module 'metadata-kit/cards' { interface BaseField { active: boolean } }";
      const both = collision + collision.replace('BaseField', 'TextField');
      await writeFile(file, source);

      const counts = {reads: 0, parses: 0};
      await check(
        mode,
        async (context) => {
          const initial = evidence(context);
          const before = {...counts};
          assert.ok(before.reads && before.parses);
          await context.registry.update([
            {fileName: file, text: source.replace('"one"', '"two"')},
          ]);
          assert.deepEqual(evidence(await context.analyze()), initial);
          assert.deepEqual(counts, before);

          // Block both bases so the next refresh depends on rejected proofs alone.
          for (const suffix of [collision, both, collision, '']) {
            const text = source + suffix;
            await writeFile(file, text);
            const fresh = await check(mode, evidence);
            await context.registry.update([{fileName: file, text}]);
            const next = await context.analyze();
            const current = evidence(next);
            assert.deepEqual(current, fresh);
            assert.deepEqual(current.direct, ['is-ready', 'name']);
            assert.deepEqual(current.aliases, suffix ? [] : current.direct);
            assert.deepEqual(evidence(context), initial);

            const independent = next.view.byTagName('mixed-text-field');
            assert.ok(independent);
            assert.deepEqual(
              names(independent),
              suffix === both ? [] : ['status']
            );

            if (suffix !== both) {
              const status = independent.bindingEvidence?.find(
                (item) => item.name === 'status'
              );
              assert.ok(status);
              assert.match(status.owner, /cards\.d\.ts#TextField$/);
            }
          }
        },
        {observe: (event) => counts[event]++}
      );
    }
  );
}
