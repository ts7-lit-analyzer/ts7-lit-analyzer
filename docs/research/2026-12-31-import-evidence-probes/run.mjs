import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {withTemporaryProject} from '../../../tests/project-builder.ts';
import {getDiagnostics} from '../../../tests/fixtures/legacy/src/test/helpers/analyze.ts';

const core = await import(
  pathToFileURL(
    resolve(process.argv[2] ?? '.', 'packages/analyzer-core/dist/index.js')
  ).href
);
const rules = {'no-missing-import': 'warn', 'no-unknown-tag-name': 'warn'};
const registration =
  "export class Button extends HTMLElement {} customElements.define('ui-button', Button);";
const cases = {
  absent: '',
  static: "import 'TARGET';",
  named: "import {Button} from 'TARGET';\nlet b: Button;",
  explicit: "import type {Button} from 'TARGET';\nlet b: Button;",
  inline: "import {type Button} from 'TARGET';\nlet b: Button;",
  literal: "void import('TARGET');",
  unrelated: "void import('./empty.js');",
  variable: "const name = 'TARGET'; void import(name);",
  require: "require('TARGET');",
};

for (const target of ['./button.js', 'ui-kit']) {
  for (const [scenario, statement] of Object.entries(cases)) {
    await withTemporaryProject(async ({root, write}) => {
      const local = target.startsWith('.');
      const app =
        "import './empty.js';\n" +
        statement.replace('TARGET', target) +
        '\nhtml`<ui-button></ui-button>`;';
      const file = write('app.ts', app);
      write('empty.ts', 'export {}');
      write(
        'package.json',
        JSON.stringify({
          type: 'module',
          dependencies: local ? {} : {'ui-kit': '1'},
        })
      );
      const configFileName = write(
        'tsconfig.json',
        JSON.stringify({
          compilerOptions: {
            module: 'esnext',
            moduleResolution: 'bundler',
            types: [],
          },
          files: local
            ? ['app.ts', 'empty.ts', 'button.ts']
            : ['app.ts', 'empty.ts'],
        })
      );
      let legacy;
      if (local) {
        write('button.ts', registration);
        legacy = getDiagnostics(
          [
            {fileName: 'button.ts', text: registration},
            {fileName: 'empty.ts', text: 'export {}'},
            app,
          ],
          {rules}
        ).diagnostics.map((d) => d.source);
      } else {
        const lib = 'node_modules/ui-kit/';
        write(
          lib + 'package.json',
          JSON.stringify({
            name: 'ui-kit',
            type: 'module',
            exports: {'.': {types: './button.d.ts', import: './button.js'}},
          })
        );
        write(lib + 'button.js', registration);
        write(
          lib + 'button.d.ts',
          "export declare class Button extends HTMLElement {} declare global {interface HTMLElementTagNameMap {'ui-button': Button}}"
        );
      }
      const registry = await core.createRegistrySession({
        mode: 'consumer',
        configFileName,
        currentDirectory: root,
        eagerness: 'lazy',
      });
      try {
        const session = core.createTemplateAnalysisSession(registry, {
          htmlTemplateTags: ['html'],
          rules,
        });
        const result = await session.analyzeFile(file);
        const start = app.indexOf('ui-button');
        const items = await session.complete(file, start + 3, {
          dependencyTag: 'ui-button',
        });
        const actions = await session.codeActions(file, {
          start,
          end: start + 9,
        });
        console.log(
          JSON.stringify({
            target,
            scenario,
            legacy,
            diagnostics: result.diagnostics.map((d) => d.source),
            issues: result.issues.map((i) => i.code),
            completion: items.some((i) => i.registration?.edit),
            fix: actions.some((a) => a.source === 'no-missing-import'),
          })
        );
      } finally {
        await registry.dispose();
      }
    });
  }
}
