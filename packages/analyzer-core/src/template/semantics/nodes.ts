import {
  isIdentifier,
  isPropertyAccessExpression,
  isSourceFile,
  type CallExpression,
  type Node,
} from 'typescript/ast';
import {SymbolFlags, type Checker} from 'typescript/async';
import {selectDeclaration} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';

export function nodeAt(
  root: Node,
  range: {start: number; end: number}
): Node | undefined {
  if (root.pos > range.start || root.end < range.end) return;
  if (root.end === range.end && root.getStart() === range.start) return root;
  return root.forEachChild((child) => nodeAt(child, range));
}

export async function identity(checker: Checker, node: Node) {
  let symbol = await checker.getSymbolAtLocation(node);
  if (!symbol) return;
  if (symbol.flags & SymbolFlags.Alias)
    symbol = await checker.getAliasedSymbol(symbol);
  const declaration = await selectDeclaration(symbol);
  return declaration
    ? {
        symbol,
        file: declaration.getSourceFile().fileName.replaceAll('\\', '/'),
        declaration,
      }
    : undefined;
}

/** A local typed as typeof import(...) has the module's member symbols. */
export async function hasDirectCallee(checker: Checker, call: CallExpression) {
  const {expression} = call;
  if (call.questionDotToken) {
    return false;
  }

  if (isIdentifier(expression)) {
    return true;
  }

  if (
    !isPropertyAccessExpression(expression) ||
    expression.questionDotToken ||
    !isIdentifier(expression.expression)
  ) {
    return false;
  }

  const receiver = await identity(checker, expression.expression);
  return !!receiver && isSourceFile(receiver.declaration);
}
