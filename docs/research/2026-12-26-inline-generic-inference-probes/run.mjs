import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {basename, resolve} from 'node:path';

const require = createRequire(resolve('package.json'));
const {API, SymbolFlags, TypeFlags} = require('typescript/async');
const {
  isCallExpression,
  isTemplateSpan,
  isArrowFunction,
  isVariableDeclaration,
} = require('typescript/ast');
const {createFileSystemLayer} = require('typescript/fs');

const original = `import {html} from 'lit';
import {when} from 'lit/directives/when.js';

declare const ready: boolean;
const value = when(ready, () => html\`<b>OK</b>\`);
html\`<div>\${when(ready, () => html\`<b>OK</b>\`)}</div>\`;
html\`<div>\${value}</div>\`;
html\`<div>\${when(ready, () => 'yes', () => 'no')}</div>\`;
`;

if (process.argv.includes('--original')) {
  process.stdout.write(original);
  process.exit(0);
}

const declarations = `
import {when as show} from 'lit/directives/when.js';
import * as real from 'lit/directives/when.js';
declare const fake: typeof import('lit/directives/when.js');
declare const selected: {name: string} | undefined;
declare const mystery: unknown;
declare const sameSignature: typeof when;
declare function choose<C, Y, N = undefined>(
  condition: C, yes: () => Y, no?: () => N
): C extends false ? N : Y;
declare function guarded<C, Y, N = undefined>(
  condition: C, yes: () => Y, no?: () => N
): C extends false ? NoInfer<N> : Y;
declare function either<Y, N = undefined>(
  condition: boolean, yes: () => Y, no?: () => N
): Y | N;
declare function maybe<Y>(condition: boolean, yes: () => Y): Y | undefined;
declare function opaque<Y>(condition: boolean, yes: () => Y): unknown;
declare function unsafe<Y, N = {hidden: true}>(
  condition: boolean, yes: () => Y, no?: () => N
): Y | N;
declare function extra<Y, N = undefined>(
  condition: boolean, yes: () => Y, no?: () => N
): Y | N | {hidden: true};
`;

const pairs = {
  bothTemplates: 'when(ready, () => html`<b>OK</b>`, () => html`<i>no</i>`)',
  primitive: "when(ready, () => 'yes')",
  bothPrimitives: "when(ready, () => 'yes', () => 'no')",
  unknownCallback: 'when(ready, () => mystery)',
  unknownBranch: "when(ready, () => 'yes', () => mystery)",
  falsy: "when(false, () => 'yes')",
  truthy: "when(true, () => 'yes')",
  explicitFallback: "when(ready, () => 'yes', () => undefined)",
  explicitUndefined: "when(ready, () => 'yes', undefined)",
  explicitKnownType: "when<boolean, string, undefined>(ready, () => 'yes')",
  explicitUnknownType: "when<boolean, string, unknown>(ready, () => 'yes')",
  alias: "show(ready, () => 'yes')",
  namespace: "real.when(ready, () => 'yes')",
  borrowedNamespace: "fake.when(ready, () => 'yes')",
  object: 'when(selected, (item) => item.name)',
  borrowed: "sameSignature(ready, () => 'yes')",
  conditional: 'choose(ready, () => html`<b>OK</b>`)',
  conditionalBoth: "choose(ready, () => 'yes', () => 'no')",
  guard: "guarded(ready, () => 'yes')",
  guardBoth: "guarded(ready, () => 'yes', () => 1)",
  guardUnknown: "guarded(ready, () => 'yes', () => mystery)",
  union: "either(ready, () => 'yes')",
  fixedFallback: "maybe(ready, () => 'yes')",
  unknownReturn: "opaque(ready, () => 'yes')",
  differentDefault: "unsafe(ready, () => 'yes')",
  extraOutcome: "extra(ready, () => 'yes')",
};

function child(expression) {
  return 'html`<div>${' + expression + '}</div>`;';
}

const controls = Object.entries(pairs).flatMap(([name, expression]) => [
  'const ' + name + ' = ' + expression + ';',
  child(expression),
  child(name),
]);

const source = [
  original,
  declarations,
  ...controls,
  "const contextual: unknown = when(ready, () => 'yes');",
  "const narrow: string | undefined = when(ready, () => 'yes');",
  child('mystery'),
  '{',
  '  function when(_ready: boolean, _yes: () => string): unknown { return mystery; }',
  "  const unrelated = when(ready, () => 'yes');",
  '  ' + child("when(ready, () => 'yes')"),
  '  ' + child('unrelated'),
  '}',
].join('\n');

function expressions(file) {
  const cases = [];

  function visit(node) {
    if (
      isCallExpression(node) ||
      (isTemplateSpan(node.parent) && node === node.parent.expression)
    ) {
      cases.push(node);
    }

    node.forEachChild(visit);
  }

  file.forEachChild(visit);
  return cases;
}

async function observe(checker, node) {
  const describe = (type) => type && checker.typeToString(type, node);
  const type = await checker.getTypeAtLocation(node);
  const context = await checker.getContextualType(node);
  const result = {
    expression: node.getText(),
    range: [node.getStart(), node.end],
    node: isCallExpression(node) ? 'CallExpression' : 'Identifier',
    site: isTemplateSpan(node.parent) ? 'child' : 'initializer',
    variable: isVariableDeclaration(node.parent)
      ? node.parent.name.getText()
      : undefined,
    context: (await describe(context)) ?? null,
    type: await describe(type),
    unknown: !!(type.flags & TypeFlags.Unknown),
  };

  if (!isCallExpression(node)) {
    return result;
  }

  const signature = await checker.getResolvedSignature(node);
  assert.equal(await checker.isUnknownSignature(signature), false);
  const symbol = await checker.getSymbolAtLocation(node.expression);
  const callee =
    symbol.flags & SymbolFlags.Alias
      ? await checker.getAliasedSymbol(symbol)
      : symbol;
  const origin = await callee.declarations[0].resolve();
  const receiver = node.expression.expression;
  const receiverSymbol =
    receiver && (await checker.getSymbolAtLocation(receiver));
  const declaration = await signature.declaration.resolve();
  const returnType = await signature.getReturnType();
  const generic = (await signature.getTarget()) ?? signature;
  const defaults = [];
  for (const parameter of await generic.getTypeParameters()) {
    defaults.push({
      name: await describe(parameter),
      default:
        (await describe(
          await checker.getDefaultFromTypeParameter(parameter)
        )) ?? null,
    });
  }

  const parameters = [];

  for (const parameter of await signature.getParameters()) {
    parameters.push(await describe(await checker.getTypeOfSymbol(parameter)));
  }

  const callbacks = [];
  for (const argument of node.arguments.filter(isArrowFunction)) {
    const callback = await checker.getTypeAtLocation(argument);
    const [call] = await callback.getCallSignatures();
    callbacks.push({
      context: await describe(await checker.getContextualType(argument)),
      return: await describe(await call.getReturnType()),
    });
  }

  return {
    ...result,
    callee: {
      name: callee.name,
      receiver: receiverSymbol?.name,
      receiverAlias:
        receiverSymbol && !!(receiverSymbol.flags & SymbolFlags.Alias),
      file: basename(origin.getSourceFile().fileName),
      start: origin.getStart(),
    },
    signature: {
      file: basename(declaration.getSourceFile().fileName),
      start: declaration.getStart(),
      defaults,
      declaredReturn: await describe(await generic.getReturnType()),
      parameters,
      return: await describe(returnType),
      sameType: returnType.id === type.id,
    },
    callbacks,
  };
}

const fixture = resolve('tests/fixtures/reference');
const config = resolve(fixture, 'tsconfig.json');
const fileName = resolve(fixture, 'src/conditional.ts');
const {compilerOptions} = JSON.parse(
  readFileSync(resolve(fixture, 'tsconfig.base.json'), 'utf8')
);
const api = new API();

try {
  const snapshot = await api.createSnapshot({
    openProjects: [config],
    ensurePrograms: true,
    fileSystem: createFileSystemLayer([
      [
        config,
        JSON.stringify({compilerOptions, files: ['src/conditional.ts']}),
      ],
      [fileName, source],
    ]),
  });

  try {
    const {checker, program} = snapshot.getConfiguredProject(config);
    const file = await program.getSourceFile(fileName);
    assert.equal(file.text, source);
    const nodes = expressions(file);
    const reports = [];

    for (const node of nodes) {
      reports.push(await observe(checker, node));
    }

    const diagnostics = [
      ...(await program.getSyntacticDiagnostics(fileName)),
      ...(await program.getSemanticDiagnostics(fileName)),
    ];
    assert.deepEqual(
      diagnostics.map(({code, pos}) => [code, pos]),
      []
    );
    assert.ok(reports.every((report) => report.signature?.sameType !== false));

    for (const [index, node] of nodes.slice(0, 4).entries()) {
      assert.deepEqual(await observe(checker, node), reports[index]);
    }

    console.log(JSON.stringify(reports, null, 2));
  } finally {
    await snapshot.dispose();
  }
} finally {
  await api.close();
}
