import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';

const require = createRequire(resolve('package.json'));
const {API} = require('typescript/async');
const {getTokenAtPosition, isBinaryExpression} = require('typescript/ast');

const cwd = resolve('tests/fixtures/reference');
const file = resolve(cwd, 'src/context-check.ts');
const config = resolve(cwd, 'context-check.json');
const api = new API({cwd, runExternalCode: false});
const declarations = `import {html} from 'lit';

type IconType = 'back' | 'search';

class MyHeader extends HTMLElement {
  readonlyIcons!: readonly IconType[];
  tuple!: [IconType,IconType];
  config!: {side: 'left' | 'right'};
  icons!: {name: IconType}[];
  leftIcons: IconType[] = [];
}

customElements.define('my-header', MyHeader);

const typed: IconType[] = ['back'];
const wide = ['back'];

const frozen = ['back'] as const;`;
const cases = [
  ['leftIcons', "['back']"],
  ['leftIcons', "['back', 'search']"],
  ['leftIcons', "['typo']"],
  ['leftIcons', "['back', 'typo']"],
  ['leftIcons', 'typed'],
  ['leftIcons', 'wide'],
  ['leftIcons', "['back'] as const"],
  ['leftIcons', "['back'] satisfies IconType[]"],
  ['leftIcons', 'frozen'],
  ['leftIcons', "[...typed, 'search']"],
  ['leftIcons', "[...wide, 'search']"],
  ['readonlyIcons', 'frozen'],
  ['readonlyIcons', "['back']"],
  ['tuple', "['back', 'search']"],
  ['tuple', "['back']"],
  ['config', "{side: 'left'}"],
  ['config', "{side: 'typo'}"],
  ['icons', "[{name: 'back'}]"],
  ['icons', "[{name: 'typo'}]"],
];
const expected = [3, 4, 6, 9, 11, 15, 17, 19];

function fixture(mode) {
  let text = declarations + '\ndeclare const header: MyHeader;\n';
  const ranges = [];
  for (const [member, expression] of cases) {
    const start = text.length;
    let left;
    if (mode === 'direct') {
      left = start + 'header.'.length;
      text += 'header.' + member + ' = ' + expression + ';\n';
    } else {
      text += 'html`<my-header .' + member + '=${';
      if (mode === 'projected') {
        text += '((null! as MyHeader).';
        left = text.length;
        text += member + ' = (' + expression + '))';
      } else {
        text += expression;
      }
      text += '}></my-header>`;\n';
    }
    ranges.push({start, end: text.length, left});
  }

  return {text, ranges};
}

async function rejects(project, input) {
  const {program} = project;
  assert.equal((await program.getSourceFile(file)).text, input.text);
  assert.deepEqual(await program.getSyntacticDiagnostics(file), []);
  const failures = new Set();
  for (const diagnostic of await program.getSemanticDiagnostics(file)) {
    const index = input.ranges.findIndex(
      ({start, end}) => diagnostic.pos >= start && diagnostic.end <= end
    );
    assert.ok(index >= 0);
    failures.add(index + 1);
  }
  return [...failures];
}

async function compare(base, project) {
  const original = fixture('original');
  assert.deepEqual(await rejects(project, original), []);
  for (const mode of ['direct', 'projected']) {
    const input = fixture(mode);
    const child = await base.update({
      fileSystem: {kind: 'layer', files: {[file]: input.text}},
      ensurePrograms: [project.id],
    });
    assert.notEqual(child, base);
    try {
      const current = child.getProject(project.id);
      assert.equal(current.id, project.id);
      const rejected = await rejects(current, input);
      assert.deepEqual(rejected, expected);
      if (mode === 'projected') {
        const source = await current.program.getSourceFile(file);
        const {checker} = current;
        const byTypes = [];
        for (const [index, {left}] of input.ranges.entries()) {
          const name = getTokenAtPosition(source, left);
          assert.equal(name.getText(), cases[index][0]);
          const assignment = name.parent.parent;
          assert.ok(isBinaryExpression(assignment));
          assert.equal(assignment.right.getText(), '(' + cases[index][1] + ')');
          const [target, value] = await checker.getTypeAtLocation([
            assignment.left,
            assignment.right,
          ]);
          assert.equal(
            (await checker.getContextualType(assignment.right)).id,
            target.id
          );
          if (!(await checker.isTypeAssignableTo(value, target))) {
            byTypes.push(index + 1);
          }
        }
        assert.deepEqual(byTypes, rejected);
      }
      console.log(mode, JSON.stringify(rejected));
    } finally {
      await child.dispose();
    }
    assert.deepEqual(await rejects(project, original), []);
  }
}

const fileSystem = {
  kind: 'layer',
  files: {
    [file]: fixture('original').text,
    [config]: JSON.stringify({
      extends: './tsconfig.base.json',
      compilerOptions: {
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        types: [],
        noEmit: true,
      },
      include: ['src/context-check.ts'],
    }),
  },
};

try {
  const configured = await api.createSnapshot({
    fileSystem,
    openProjects: [config],
    ensurePrograms: true,
  });
  try {
    const project = configured.getConfiguredProject(config);
    assert.deepEqual(project.parsedCommandLine.fileNames, [file]);
    await compare(configured, project);
    const synthetic = await api.createSnapshot({
      fileSystem,
      createPrograms: [
        {rootFiles: [file], compilerOptions: project.parsedCommandLine.options},
      ],
    });
    try {
      await compare(
        synthetic,
        synthetic.operation.createdPrograms[0].getProject()
      );
    } finally {
      await synthetic.dispose();
    }
  } finally {
    await configured.dispose();
  }
} finally {
  await api.close();
}
