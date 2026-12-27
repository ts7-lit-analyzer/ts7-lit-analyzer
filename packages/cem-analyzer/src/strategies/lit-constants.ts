import type {Checker, Program} from 'typescript/async';
import {
  isAsExpression,
  isExportSpecifier,
  isFunctionDeclaration,
  isIdentifier,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isTypeAssertion,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
  NodeFlags,
  type Identifier,
  type Node,
  type ObjectLiteralExpression,
  type SourceFile,
} from 'typescript/ast';
import {mapInBatches} from '../batches.js';

type ApplyOptions = (options: ObjectLiteralExpression) => void;

interface Constant {
  name: string;
  scope: Node;
  value: ObjectLiteralExpression;
  uses: ApplyOptions[];
}

function unwrap(value: Node) {
  while (
    isParenthesizedExpression(value) ||
    isAsExpression(value) ||
    isSatisfiesExpression(value) ||
    isTypeAssertion(value)
  ) {
    value = value.expression;
  }

  return value;
}

export function optionIdentifier(value: Node) {
  const argument = unwrap(value);
  return isIdentifier(argument) ? argument : undefined;
}

function initializer(name: Identifier): Constant | undefined {
  const declaration = name.parent;
  if (!isVariableDeclaration(declaration) || declaration.name !== name) {
    return;
  }

  const list = declaration.parent;
  if (
    !isVariableDeclarationList(list) ||
    (list.flags & NodeFlags.BlockScoped) !== NodeFlags.Const ||
    !isVariableStatement(list.parent) ||
    list.parent.modifiers?.length
  ) {
    return;
  }

  const value = declaration.initializer && unwrap(declaration.initializer);
  if (value && isObjectLiteralExpression(value)) {
    return {name: name.text, scope: list.parent.parent, value, uses: []};
  }

  return;
}

function initializedBefore(constant: Constant, argument: Identifier) {
  // An enclosing function declaration can be invoked before its declaration.
  for (let node: Node = argument; node; node = node.parent) {
    if (node === constant.scope) {
      return constant.value.end <= argument.pos;
    }

    if (isFunctionDeclaration(node)) {
      return false;
    }
  }

  return false;
}

function binding(checker: Checker, node: Identifier) {
  const {parent} = node;
  if (isShorthandPropertyAssignment(parent) && parent.name === node) {
    return checker.getShorthandAssignmentValueSymbol(parent);
  }

  if (
    isExportSpecifier(parent) &&
    (parent.propertyName ?? parent.name) === node
  ) {
    return checker.getExportSpecifierLocalTargetSymbol(parent);
  }

  return checker.getSymbolAtLocation(node);
}

/** Only verified arguments enter the allowlist. Check all other uses once
 * per candidate file, including those outside the collected classes. */
export class PropertyConstants {
  private readonly files = new Map<SourceFile, Set<string>>();
  private readonly candidates = new Map<Identifier, ApplyOptions>();

  add(node: Identifier, apply: ApplyOptions) {
    const source = node.getSourceFile();
    const names = this.files.get(source) ?? new Set<string>();
    names.add(node.text);
    this.files.set(source, names);
    this.candidates.set(node, apply);
  }

  async resolve(checker: Checker, program: Program) {
    for (const [file, names] of this.files) {
      const uses: Identifier[] = [];
      function visit(node: Node) {
        if (isIdentifier(node) && names.has(node.text)) {
          const {parent} = node;
          if (
            (isPropertyAccessExpression(parent) ||
              isPropertyAssignment(parent)) &&
            parent.name === node
          ) {
            return;
          }

          uses.push(node);
        }

        node.forEachChild(visit);
      }

      visit(file);

      // TS7 may bind two conflicting block-scoped declarations to distinct
      // symbols, each with a single declaration. Neither proves identity.
      const conflicts = new Set(
        (await program.getBindDiagnostics(file.fileName)).map(
          (item) => item.pos
        )
      );

      const symbols = await mapInBatches(uses, 64, (node) =>
        binding(checker, node)
      );

      const objects = new Map<number, Constant | null>();
      const unknown = new Set<string>();
      for (const [index, node] of uses.entries()) {
        const symbol = symbols[index];
        if (!symbol) {
          unknown.add(node.text);
          continue;
        }

        const {id} = symbol;
        const existing = objects.get(id);
        const apply = this.candidates.get(node);
        const constant = initializer(node);
        if (
          existing === undefined &&
          constant &&
          symbol.declarations.length === 1 &&
          !conflicts.has(node.getStart(file))
        ) {
          objects.set(id, constant);
        } else if (existing && apply && initializedBefore(existing, node)) {
          existing.uses.push(apply);
        } else {
          objects.set(id, null);
        }
      }

      for (const entry of objects.values()) {
        if (entry && !unknown.has(entry.name)) {
          for (const apply of entry.uses) {
            apply(entry.value);
          }
        }
      }
    }
  }
}
