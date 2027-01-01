import {globSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {API} from 'typescript/async';
import {
  isTaggedTemplateExpression,
  isClassDeclaration,
  isSourceFile,
  SyntaxKind,
} from 'typescript/ast';
import {methodTemplateEdit} from '../../../packages/cem-analyzer/dist/templates/method-edit.js';
import {implementationEdit} from '../../../packages/cem-analyzer/dist/session/implementation-edit.js';

function positions(source) {
  const cases = [];
  function visit(node) {
    if (isTaggedTemplateExpression(node) && node.tag.getText() === 'html') {
      const template = node.template;
      const parts =
        template.kind === SyntaxKind.NoSubstitutionTemplateLiteral
          ? [template]
          : [
              template.head,
              ...template.templateSpans.map((span) => span.literal),
            ];
      for (const part of parts) {
        const at = part.getStart();
        const match = /<[a-z][.\w-]*/.exec(source.text.slice(at, part.end));
        if (!match) continue;
        let owner = node;
        while (
          owner.parent &&
          !isClassDeclaration(owner.parent) &&
          !isSourceFile(owner.parent)
        )
          owner = owner.parent;
        cases.push({
          kind: SyntaxKind[owner.kind],
          offset: at + match.index + 1,
        });
        break;
      }
    }
    node.forEachChild(visit);
  }
  visit(source);
  return cases;
}

async function screen(api, root) {
  const counts = {};
  let files = 0;
  let total = 0;
  for (const name of globSync('**/*.ts', {cwd: root}).sort()) {
    if (
      /(^|\/)(tests?|stories|__tests__|fixtures|node_modules)\/|\.(test|spec|stories|d)\.ts$/.test(
        name
      )
    )
      continue;
    const file = resolve(root, name);
    const text = readFileSync(file, 'utf8');
    if (!text.includes('html`')) continue;
    const before = await api.createSourceFile(file, text);
    try {
      const cases = positions(before.sourceFile);
      if (cases.length) files++;
      for (const {kind, offset} of cases) {
        const after = await api.createSourceFile(
          file,
          text.slice(0, offset) + 'e' + text.slice(offset)
        );
        try {
          const proof = methodTemplateEdit(before.sourceFile, after.sourceFile)
            ? 'template'
            : implementationEdit(before.sourceFile, after.sourceFile)
              ? 'body'
              : 'other';
          const group = (counts[kind] ??= {template: 0, body: 0, other: 0});
          group[proof]++;
          total++;
        } finally {
          await after.dispose();
        }
      }
    } finally {
      await before.dispose();
    }
  }
  return {files, total, counts};
}

const api = new API({runExternalCode: false});
try {
  const roots = process.argv.slice(2);
  if (!roots.length) roots.push('tests/fixtures/reference/apps/catalog/src');
  for (const root of roots)
    console.log(JSON.stringify(await screen(api, resolve(root))));
} finally {
  await api.close();
}
