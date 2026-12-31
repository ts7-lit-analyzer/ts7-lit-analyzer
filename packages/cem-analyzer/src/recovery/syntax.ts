import {
  isImportDeclaration,
  isStringLiteralLikeNode,
  isNamedImports,
  isExportDeclaration,
  isClassDeclaration,
  isIdentifier,
  isVariableStatement,
  isIntersectionTypeNode,
  isTypeQueryNode,
  isExpressionStatement,
  isCallExpression,
  isBinaryExpression,
  isFunctionDeclaration,
  SyntaxKind,
  type SourceFile,
  type IntersectionTypeNode,
} from 'typescript/ast';
import type {
  ClassLikeDeclaration,
  FrameworkStrategy,
} from '../strategies/abstract.js';
import {bundledSetup} from './bundled-class.js';
import {staticSetup, type StaticSetup} from './static-setup.js';

import {
  namedImport,
  recordExports,
  linkExports,
  type NamedImport,
  type Reference,
} from '../graph/module-bindings.js';
export type {NamedImport, Reference} from '../graph/module-bindings.js';

export interface ModuleSyntax {
  file: SourceFile;
  imports: Map<string, NamedImport>;
  exports: Map<string, Reference>;
  classes: Map<string, ClassLikeDeclaration>;
  setup: Map<string, StaticSetup>;
  bases: Map<string, string>;
  intersections: Map<string, IntersectionTypeNode>;
  bindings: Set<string>;
  unsafe: Set<string>;
  sideEffects: string[];
  stars: string[];
  relativeModules?: Set<string>;
}

/** Named binding tables omit default, namespace and side-effect references. */
export function relativeModules(info: ModuleSyntax) {
  if (!info.relativeModules) {
    const modules = new Set<string>();
    for (const statement of info.file.statements) {
      if (!isImportDeclaration(statement) && !isExportDeclaration(statement)) {
        continue;
      }

      const source = statement.moduleSpecifier;
      if (
        source &&
        isStringLiteralLikeNode(source) &&
        source.text.startsWith('.')
      ) {
        modules.add(source.text);
      }
    }
    info.relativeModules = modules;
  }
  return info.relativeModules;
}

export function syntax(
  file: SourceFile,
  strategies: readonly FrameworkStrategy[]
) {
  const info: ModuleSyntax = {
    file,
    imports: new Map(),
    exports: new Map(),
    classes: new Map(),
    setup: new Map(),
    bases: new Map(),
    intersections: new Map(),
    bindings: new Set(),
    unsafe: new Set(),
    sideEffects: [],
    stars: [],
  };
  function bind(name: string) {
    if (info.bindings.has(name)) info.unsafe.add(name);
    info.bindings.add(name);
  }

  function addExport(name: string, reference: Reference) {
    if (info.exports.has(name)) {
      info.unsafe.add(name);
    }
    info.exports.set(name, reference);
  }

  function addClass(name: string, node: ClassLikeDeclaration) {
    info.classes.set(name, node);
    const base = node.heritageClauses?.find(
      (c) => c.token === SyntaxKind.ExtendsKeyword
    )?.types[0];
    if (base && 'expression' in base && isIdentifier(base.expression))
      info.bases.set(name, base.expression.text);
  }
  for (const statement of file.statements) {
    if (
      isImportDeclaration(statement) &&
      isStringLiteralLikeNode(statement.moduleSpecifier)
    ) {
      const from = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      if (!clause) info.sideEffects.push(from);
      if (clause?.name) bind(clause.name.text);
      const names = clause?.namedBindings;
      if (names && isNamedImports(names)) {
        for (const item of names.elements) {
          const key = item.name.text;
          bind(key);
          info.imports.set(
            key,
            namedImport(item, clause, from, statement.moduleSpecifier.pos)
          );
        }
      } else if (names) bind(names.name.text);
    } else if (isExportDeclaration(statement)) {
      const star = recordExports(statement, addExport);
      if (star) info.stars.push(star.from);
    } else if (isClassDeclaration(statement) && statement.name) {
      const name = statement.name.text;
      bind(name);
      addClass(name, statement);
      if (
        statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
      ) {
        addExport(
          statement.modifiers.some((m) => m.kind === SyntaxKind.DefaultKeyword)
            ? 'default'
            : name,
          {name}
        );
      }
    } else if (isVariableStatement(statement)) {
      for (const variable of statement.declarationList.declarations) {
        if (!isIdentifier(variable.name)) continue;
        const name = variable.name.text;
        bind(name);
        const bundled = bundledSetup(variable);
        if (bundled) {
          const setup = staticSetup(bundled, strategies);
          if (!setup) {
            info.unsafe.add(name);
            continue;
          }
          info.setup.set(name, setup);
          addClass(name, bundled.node);
          if (
            statement.modifiers?.some(
              (m) => m.kind === SyntaxKind.ExportKeyword
            )
          )
            addExport(name, {name});
        }
        if (variable.type && isIntersectionTypeNode(variable.type)) {
          const bases = variable.type.types.filter(isTypeQueryNode);
          if (bases.length === 1 && isIdentifier(bases[0].exprName)) {
            info.bases.set(name, bases[0].exprName.text);
            info.intersections.set(name, variable.type);
          } else info.unsafe.add(name);
        }
      }
    } else if (isFunctionDeclaration(statement) && statement.name)
      bind(statement.name.text);
    else if (
      isExpressionStatement(statement) &&
      isBinaryExpression(statement.expression) &&
      isIdentifier(statement.expression.left)
    ) {
      const {left, right} = statement.expression;
      if (
        !isCallExpression(right) ||
        !isIdentifier(right.expression) ||
        !right.arguments[1] ||
        !isIdentifier(right.arguments[1]) ||
        right.arguments[1].text !== left.text
      )
        info.unsafe.add(left.text);
    }
  }
  linkExports(info.imports, info.exports, info.unsafe);
  return info;
}

export function valueExport(info: ModuleSyntax | undefined, name: string) {
  if (!info || info.unsafe.has(name)) {
    return;
  }
  const ref = info.exports.get(name);
  return ref?.typeOnly ? undefined : ref;
}

export function exportedClass(info: ModuleSyntax | undefined, name: string) {
  const ref = valueExport(info, name);
  if (!ref || ref.from || info?.unsafe.has(ref.name)) {
    return;
  }
  return info?.classes.has(ref.name) ? ref.name : undefined;
}
