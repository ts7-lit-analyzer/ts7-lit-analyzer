import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const require = createRequire(resolve('package.json'));
const {API, ModuleKind} = require('typescript/async');
const {
  getTokenAtPosition,
  isBinaryExpression,
  ScriptTarget,
} = require('typescript/ast');
const cwd = resolve('tests/fixtures/reference');
const file = resolve(cwd, 'src/context-guards.ts');
const api = new API({cwd, runExternalCode: false});
const options = {
  module: ModuleKind.NodeNext,
  target: ScriptTarget.ESNext,
  strict: true,
  types: [],
  noEmit: true,
  skipLibCheck: true,
};

function scenario(mode) {
  const cases = [];
  let text = mode === 'uncheckedFile' ? '// @ts-nocheck\n' : '';
  text += `import {html} from 'lit';
type Icon = 'back' | 'search';
class Header extends HTMLElement {
  get icons(): number {return 1;}
  set icons(value: Icon[]) {}
  config!: {side: 'left' | 'right'};
}
customElements.define('x-header', Header);
declare function tag<T>(s: TemplateStringsArray, value: T): T;
`;
  function assignment(name, expression, member = 'icons') {
    text += 'html`<x-header .' + member + '=${';
    const start = text.length;
    text += '((null! as Header).' + member + ' = (' + expression + '))';
    cases.push({name, start, end: text.length});
    text += '}></x-header>`;\n';
  }

  assignment('typo', "['typo']");
  text += '// @ts-ignore\n';
  assignment('ignored', "['typo']");
  assignment('missing', '[unresolved]');
  assignment('duplicate', "{side:'right',side:'left'}", 'config');
  assignment('extra', "{side:'left',extra:true}", 'config');
  text += "function show(input:string) { if(input === 'back'){\n";
  assignment('narrow', '[input]');
  text += '}\n';
  assignment('wide', '[input]');
  text += '{class Header {icons!: string[]}\n';
  assignment('shadow', "['typo']");
  text += '}}\n';
  const previous =
    mode === 'both' ? "((null! as Header).icons = (['back']))" : "['back']";
  text +=
    'const prior = tag`<x-header .icons=${' + previous + '}></x-header>`;\n';
  assignment('downstream', '[...prior]');
  return {text, cases};
}

async function check(mode) {
  const {text, cases} = scenario(mode);
  const snapshot = await api.createSnapshot({
    fileSystem: {kind: 'layer', files: {[file]: text}},
    createPrograms: [
      {
        rootFiles: [file],
        compilerOptions: {...options, noCheck: mode === 'uncheckedProject'},
      },
    ],
  });
  try {
    const {checker, program} =
      snapshot.operation.createdPrograms[0].getProject();
    const source = await program.getSourceFile(file);
    assert.deepEqual(await program.getSyntacticDiagnostics(file), []);
    const diagnostics = await program.getSemanticDiagnostics(file);
    const results = {};
    for (const {name, start, end} of cases) {
      let node = getTokenAtPosition(source, start + 3);
      while (node && !isBinaryExpression(node)) {
        node = node.parent;
      }

      assert.equal(node.getStart(), start + 1);
      assert.equal(node.end, end - 1);
      const [left, right] = await checker.getTypeAtLocation([
        node.left,
        node.right,
      ]);
      const accepted = await checker.isTypeAssignableTo(right, left);
      const codes = diagnostics
        .filter((d) => d.pos >= start && d.end <= end)
        .map((d) => d.code);
      const symbol = await checker.getSymbolAtLocation(node.left.name);
      const declarations = await Promise.all(
        symbol.declarations.map((d) => d.resolve())
      );
      const sameOwner = declarations.every(
        (d) => d.parent.getStart() === text.indexOf('class Header')
      );
      results[name] = {accepted, codes, sameOwner};
    }

    console.log(mode, JSON.stringify(results));
    assert.equal(results.narrow.accepted, true);
    assert.equal(results.wide.accepted, false);
    assert.equal(results.shadow.accepted, true);
    assert.equal(results.shadow.sameOwner, false);
    assert.equal(results.typo.sameOwner, true);
    assert.equal(results.typo.accepted, false);
    assert.equal(results.ignored.accepted, false);
    assert.deepEqual(results.ignored.codes, []);
    const unchecked = mode === 'uncheckedFile' || mode === 'uncheckedProject';
    assert.equal(results.typo.codes.length > 0, !unchecked);
    assert.equal(results.duplicate.accepted, true);
    assert.equal(results.missing.accepted, true);
    assert.equal(results.duplicate.codes.length > 0, !unchecked);
    assert.equal(results.missing.codes.length > 0, !unchecked);
    assert.equal(results.extra.codes.length > 0, !unchecked);
    assert.equal(results.downstream.accepted, mode === 'both');
  } finally {
    await snapshot.dispose();
  }
}

try {
  for (const mode of [
    'secondOnly',
    'both',
    'uncheckedFile',
    'uncheckedProject',
  ]) {
    await check(mode);
  }
} finally {
  await api.close();
}
