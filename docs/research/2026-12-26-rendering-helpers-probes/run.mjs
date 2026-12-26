import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

import {API, SymbolFlags} from 'typescript/async';
import {isFunctionDeclaration} from 'typescript/ast';
import {createFileSystemLayer} from 'typescript/fs';

const currentDirectory = resolve(process.argv[2]);
const fixture = createRequire(resolve(currentDirectory, 'package.json'));
const {map} = await import(
  pathToFileURL(fixture.resolve('lit/directives/map.js'))
);
const seen = [];
const rows = map(['a', 'b'], (value, index) => seen.push([value, index]));
assert.deepEqual(seen, []);
assert.deepEqual([...rows], [1, 2]);
assert.deepEqual(seen, [
  ['a', 0],
  ['b', 1],
]);
assert.deepEqual([...map(undefined, () => assert.fail())], []);

const fileName = resolve(currentDirectory, 'src/outcomes.ts');
const text = `
import {html} from 'lit';
import {map} from 'lit/directives/map.js';
import {cache} from 'lit/directives/cache.js';
import {keyed} from 'lit/directives/keyed.js';
import {until} from 'lit/directives/until.js';
import {each as rows, store, replace, wait} from './barrel.js';
import * as helpers from './barrel.js';
const view = html\`<span>OK</span>\`;
declare const unknownResult: (n: number) => unknown;
declare const unknownPromise: Promise<unknown>;
map([1, 2], n => html\`<b>\${n}</b>\`);
cache(view);
keyed(1, view);
until(Promise.resolve(view), 'Loading');
rows([1], unknownResult);
helpers.each([1], n => n);
store(view);
replace(1, view);
wait(unknownPromise, 'Loading');
function generic<T>(pending: Promise<T>) {
  until(pending, 'Loading');
}
const local = {
  map: (items: number[], cb: (n: number) => number) => ({items, cb}),
  cache: (value: unknown) => ({value}),
  keyed: (key: number, value: unknown) => ({key, value}),
  until: (...values: unknown[]) => ({values}),
};
local.map([1], n => n);
local.cache(view);
local.keyed(1, view);
local.until(Promise.resolve(view), 'Loading');
`;
const barrel = `
export {map as each} from 'lit/directives/map.js';
export {cache as store} from 'lit/directives/cache.js';
export {keyed as replace} from 'lit/directives/keyed.js';
export {until as wait} from 'lit/directives/until.js';
`;

const config = resolve(currentDirectory, 'tsconfig.json');
const api = new API();

try {
  const snapshot = await api.createSnapshot({
    openProjects: [config],
    ensurePrograms: true,
    fileSystem: createFileSystemLayer([
      [fileName, text],
      [resolve(currentDirectory, 'src/barrel.ts'), barrel],
    ]),
  });

  try {
    const {checker, program} = snapshot.getConfiguredProject(config);
    const source = await program.getSourceFile(fileName);
    assert.ok(source);
    const calls = source.statements
      .flatMap((statement) =>
        isFunctionDeclaration(statement)
          ? statement.body.statements
          : [statement]
      )
      .map((statement) => statement.expression)
      .filter((node) => node?.arguments);

    assert.equal(calls.length, 14);

    for (const call of calls) {
      const symbol = await checker.getSymbolAtLocation(call.expression);
      const callee =
        symbol.flags & SymbolFlags.Alias
          ? await checker.getAliasedSymbol(symbol)
          : symbol;
      const signature = await checker.getResolvedSignature(call);
      const selected = await signature.declaration.resolve();
      const file = selected.getSourceFile().fileName.replaceAll('\\', '/');
      const local = file === fileName.replaceAll('\\', '/');
      assert.equal(local, call.getText().startsWith('local.'));
      assert.equal(signature.declaration.path, callee.valueDeclaration.path);

      const location = local ? 'local' : file.split('/node_modules/').at(-1);
      const result = await checker.getTypeAtLocation(call);
      assert.ok(!result.isErrorType());
      console.log(call.getText(), location, await checker.typeToString(result));

      if (!local && callee.name !== 'map') {
        const [constructor] = await checker.getTypeArguments(result);
        const signatures = await constructor.getConstructSignatures();
        assert.equal(signatures.length, 1);
        const instance = await signatures[0].getReturnType();
        const implementation = await instance.getSymbol();
        const constructorSymbol = await constructor.getSymbol();
        const owner = await callee.getParent();
        const exported = (await checker.getExportsOfModule(owner)).find(
          (entry) => entry.name === implementation.name
        );
        const target =
          exported.flags & SymbolFlags.Alias
            ? await checker.getAliasedSymbol(exported)
            : exported;
        console.log(
          '  constructor',
          constructorSymbol?.name,
          'produces',
          implementation.name
        );
        assert.equal(implementation.id, target.id);
        assert.equal(
          implementation.valueDeclaration.path,
          callee.valueDeclaration.path
        );
      }

      if (!local && callee.name === 'map') {
        const callback = await checker.getTypeAtLocation(call.arguments[1]);
        const signatures = await callback.getCallSignatures();
        assert.equal(signatures.length, 1);
        const output = await signatures[0].getReturnType();
        console.log('  callback returns', await checker.typeToString(output));
      } else if (!local && callee.name === 'until') {
        for (const argument of call.arguments) {
          const input = await checker.getTypeAtLocation(argument);
          const awaited = await checker.getAwaitedType(input);
          assert.ok(awaited);
          console.log('  awaited', await checker.typeToString(awaited), {
            conditional: awaited.isConditionalType(),
          });
        }
      }
    }

    assert.deepEqual(await program.getSemanticDiagnostics(fileName), []);
  } finally {
    await snapshot.dispose();
  }
} finally {
  await api.close();
}
