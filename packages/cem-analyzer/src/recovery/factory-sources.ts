import {dirname, relative, sep} from 'node:path';
import {
  getNameOfDeclaration,
  isDeclarationStatement,
  isExportDeclaration,
  isNamespaceExport,
  isStringLiteral,
  isFunctionTypeNode,
  isIdentifier,
  isImportTypeNode,
  isTypeQueryNode,
  isTypeReferenceNode,
  isVariableStatement,
  NodeFlags,
  SyntaxKind,
} from 'typescript/ast';
import {ModuleKind} from 'typescript/async';
import {
  getImplementationFileName,
  type ModuleDependency,
} from '../graph/module-graph.js';
import {factoryKey, type FactorySource} from '../graph/factory-source.js';
import {local, object, type Artifacts} from './artifacts.js';
import {entry} from './resolution.js';
import {plainReference} from './forwarding.js';
import {valueExport, type ModuleSyntax, type Reference} from './syntax.js';

/** A cheap syntactic screen. The consumer must still verify the selected
 * export, signature and class with its own checker. */
function declaredFactories(info: ModuleSyntax) {
  const names = new Set<string>();
  for (const statement of info.file.statements) {
    if (
      !isVariableStatement(statement) ||
      !(statement.declarationList.flags & NodeFlags.Const) ||
      !statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
    ) {
      continue;
    }

    for (const {name, type} of statement.declarationList.declarations) {
      if (
        !type ||
        !isFunctionTypeNode(type) ||
        !isIdentifier(name) ||
        info.unsafe.has(name.text)
      ) {
        continue;
      }

      const result = type.type;
      if (!isImportTypeNode(result) && !isTypeReferenceNode(result)) {
        continue;
      }

      const args = result.typeArguments;
      if (
        args?.length === 1 &&
        isTypeQueryNode(args[0]) &&
        isIdentifier(args[0].exprName) &&
        info.classes.has(args[0].exprName.text)
      ) {
        names.add(name.text);
      }
    }
  }

  return names;
}

function publicEntry(
  edge: ModuleDependency,
  store: Artifacts,
  conditions: readonly string[]
) {
  const selected = entry(store, edge, conditions);
  if (
    !selected ||
    !selected.runtime ||
    selected.pkg.type !== 'module' ||
    edge.resolutionMode === ModuleKind.CommonJS ||
    typeof selected.pkg.name !== 'string' ||
    !object(selected.pkg.exports)
  ) {
    return;
  }

  const subpath = '.' + edge.moduleSpecifier.slice(selected.pkg.name.length);
  const table = selected.pkg.exports;
  const target =
    subpath === '.' && !Object.keys(table).some((key) => key.startsWith('.'))
      ? table
      : table[subpath];
  if (
    !object(target) ||
    typeof target.types !== 'string' ||
    store.identity(selected.root, edge.resolutionInputs![0]) !==
      edge.resolutionInputs![0] ||
    !Object.values(target).every((value) => typeof value === 'string') ||
    !Object.keys(target).every(
      (k) => k === 'types' || k === 'import' || k === 'default'
    )
  ) {
    return;
  }

  return selected;
}

type DeclarationEdge = (
  file: string,
  ref: Reference
) => ModuleDependency | undefined;

/** The checker can recover the first symbol after a conflicting star export.
 * Verify uniqueness independently along already visited declaration edges.
 * Missing, cyclic, type-only and inaccessible routes cannot prove absence. */
function uniqueDeclaration(
  store: Artifacts,
  root: string,
  declarations: ReadonlyMap<string, ModuleSyntax>,
  resolve: DeclarationEdge,
  entry: string,
  name: string,
  leaf: string
) {
  const visited = new Map<string, boolean>();
  let found = false;
  function follow(file: string, ref: Reference) {
    const next = resolve(file, ref)?.resolvedFileName;
    return (
      !!next &&
      !!ref.from &&
      ref.from.startsWith('.') &&
      local(root, dirname(file), ref.from) ===
        getImplementationFileName(next) &&
      visit(next)
    );
  }

  function visit(file: string): boolean {
    const previous = visited.get(file);
    if (previous !== undefined) {
      return previous;
    }

    // Reject a cycle, but allow a diamond to share the same verified leaf.
    visited.set(file, false);
    const valid = verify(file);
    visited.set(file, valid);
    return valid;
  }

  function verify(file: string): boolean {
    const info = declarations.get(file);
    if (
      !info ||
      info.unsafe.has(name) ||
      info.file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError ||
      relative(root, file).split(sep).includes('node_modules') ||
      store.identity(root, file) !== file
    ) {
      return false;
    }

    if (file === leaf) {
      found = true;
      return true;
    }

    if (info.exports.has(name)) {
      const ref = valueExport(info, name);
      return (
        ref?.name === name && plainReference(info, ref) && follow(file, ref)
      );
    }

    // The syntax index only records selected exports. A local declaration
    // of the same name can be a competing variable, function or type.
    if (info.bindings.has(name)) {
      return false;
    }

    for (const statement of info.file.statements) {
      if (isExportDeclaration(statement)) {
        const clause = statement.exportClause;
        if (clause) {
          if (isNamespaceExport(clause) && clause.name.text === name) {
            return false;
          }
          continue;
        }

        const from = statement.moduleSpecifier;
        if (
          !from ||
          !isStringLiteral(from) ||
          statement.attributes ||
          statement.isTypeOnly ||
          !follow(file, {from: from.text, position: from.pos, name})
        ) {
          return false;
        }
      } else if (isDeclarationStatement(statement)) {
        const localName = getNameOfDeclaration(statement);
        if (localName && isIdentifier(localName) && localName.text === name) {
          return false;
        }
      }
    }

    return true;
  }

  return visit(entry) && found;
}

/** Collect after component recovery, so optional evidence can use only the
 * remaining budget and cannot promote a factory into a registration root. */
export function factorySources(
  store: Artifacts,
  conditions: readonly string[],
  entries: readonly ModuleDependency[],
  declarations: ReadonlyMap<string, ModuleSyntax>,
  runtime: ReadonlyMap<string, {info?: ModuleSyntax}>,
  resolve: DeclarationEdge,
  observeDeclarations: boolean
) {
  const candidates = new Map<string, {file: string; names: Set<string>}>();
  for (const [file, info] of declarations) {
    if (
      !info.classes.size ||
      info.file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError
    ) {
      continue;
    }

    const implementation = getImplementationFileName(file);
    const names = declaredFactories(info);
    if (implementation && !implementation.endsWith('.cjs') && names.size) {
      candidates.set(implementation, {file, names});
    }
  }

  if (!candidates.size) {
    return;
  }

  const sources = new Map<string, FactorySource>();
  const leaves = new Map<string, FactorySource>();
  for (const edge of entries) {
    const declaration = edge.resolvedFileName!;
    const path = getImplementationFileName(declaration);
    if (!path || path.endsWith('.cjs')) {
      continue;
    }

    const direct = candidates.get(path);
    const barrel = runtime.get(path)?.info;
    if (!direct && !barrel?.exports.size) {
      continue;
    }

    const root = dirname(edge.resolutionInputs![0]);
    const targets = new Map<string, string>();
    for (const name of direct?.names ?? []) {
      targets.set(name, path);
    }

    if (barrel && barrel.file.fileName === path) {
      for (const name of barrel.exports.keys()) {
        const ref = valueExport(barrel, name);
        if (
          ref?.name !== name ||
          !ref.from?.startsWith('./') ||
          !plainReference(barrel, ref)
        ) {
          continue;
        }

        const leaf = local(root, dirname(path), ref.from);
        if (leaf && candidates.get(leaf)?.names.has(name)) {
          targets.set(name, leaf);
        }
      }
    }

    if (
      !targets.size ||
      publicEntry(edge, store, conditions)?.runtime !== path ||
      !declarations.has(declaration)
    ) {
      continue;
    }

    if (observeDeclarations) {
      store.watchDeclaration(root, declaration, true);
    }

    for (const [name, fileName] of targets) {
      const candidate = candidates.get(fileName)!;
      const key = factoryKey(declaration, edge.moduleSpecifier, name);
      const leaf = JSON.stringify([fileName, name]);
      if (
        relative(root, fileName).split(sep).includes('node_modules') ||
        !uniqueDeclaration(
          store,
          root,
          declarations,
          resolve,
          declaration,
          name,
          candidate.file
        )
      ) {
        continue;
      }

      const existing = leaves.get(leaf);
      if (existing) {
        sources.set(key, existing);
        continue;
      }

      const read = store.read(root, fileName);
      if (read.status === 'read' && read.file === fileName) {
        const source = Object.freeze({
          declarationFileName: candidate.file,
          fileName,
          name,
          text: read.text,
        });
        leaves.set(leaf, source);
        sources.set(key, source);
      }
    }
  }

  return sources.size ? sources : undefined;
}
