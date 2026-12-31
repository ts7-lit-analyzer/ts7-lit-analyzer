import {mkdir, readFile, symlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function dependencyTags(root: string) {
  const ui = join(root, 'installed/ui');
  const config = join(root, 'tsconfig.json');
  const settings = JSON.parse(await readFile(config, 'utf8'));
  settings.compilerOptions.plugins[0].rules = {
    'no-unknown-tag-name': 'warn',
    'no-missing-import': 'warn',
  };
  await writeFile(config, JSON.stringify(settings));
  await mkdir(join(root, 'node_modules/@example'), {recursive: true});
  await mkdir(ui, {recursive: true});
  await symlink(ui, join(root, 'node_modules/@example/ui'), 'junction');
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({
      type: 'module',
      devDependencies: {'@example/ui': '1.0.0'},
    })
  );
  const entries: Record<string, {types: string; default: string}> = {};
  for (const name of ['Button', 'Icon']) {
    const tag = 'ui-' + name.toLowerCase();
    const file = './' + name.toLowerCase();
    entries[file + '.js'] = {types: file + '.d.ts', default: file + '.js'};
    await writeFile(
      join(ui, file + '.d.ts'),
      `export declare class ${name} extends HTMLElement { active: boolean }
declare global { interface HTMLElementTagNameMap { '${tag}': ${name} } }`
    );
    await writeFile(
      join(ui, file + '.js'),
      `export class ${name} extends HTMLElement {}
customElements.define('${tag}', ${name});`
    );
  }

  // This public component loads the button but does not export it.
  entries['./panel.js'] = {types: './panel.d.ts', default: './panel.js'};
  await writeFile(
    join(ui, 'panel.js'),
    "import './button.js'; export class Panel {}"
  );
  await writeFile(join(ui, 'panel.d.ts'), 'export declare class Panel {}');
  await writeFile(
    join(ui, 'custom-elements.json'),
    JSON.stringify({
      schemaVersion: '1.0.0',
      modules: [
        {
          kind: 'javascript-module',
          path: 'panel.js',
          declarations: [
            {
              kind: 'class',
              name: 'Panel',
              customElement: true,
              tagName: 'ui-panel',
            },
          ],
        },
      ],
    })
  );
  await writeFile(
    join(ui, 'package.json'),
    JSON.stringify({
      name: '@example/ui',
      version: '1.0.0',
      type: 'module',
      customElements: './custom-elements.json',
      exports: entries,
    })
  );
}
