import {
  isIdentifier,
  isPropertyAccessExpression,
  isSourceFile,
  type CallExpression,
  type Expression,
  type Node,
} from 'typescript/ast';
import {SymbolFlags, type Checker, type Symbol} from 'typescript/async';
import {selectDeclaration} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';
import type {BindingContext} from '../binding-context.js';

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

export async function hasDirectCallee(checker: Checker, call: CallExpression) {
  return !call.questionDotToken && hasDirectReference(checker, call.expression);
}

/** A local typed as typeof import(...) has the module's member symbols. */
export async function hasDirectReference(
  checker: Checker,
  expression: Expression
) {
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

/** Check the selected declaration against the exported value in this program. */
export async function directLitSignature(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol
) {
  const {checker} = checks;
  if (!(await hasDirectCallee(checker, call))) {
    return;
  }

  const signature = await checker.getResolvedSignature(call);
  const selected = signature.declaration;
  if (
    !selected ||
    selected.path !== symbol.valueDeclaration?.path ||
    (await checker.isUnknownSignature(signature))
  ) {
    return;
  }

  // Embedded discovery can promote dependencies to roots, clearing isFromExternalLibrary.
  const metadata = await checks.program.getSourceFileMetadataByPath(
    selected.path
  );

  if (
    !metadata?.packageJsonDirectory
      .replaceAll('\\', '/')
      .endsWith('/node_modules/lit-html')
  ) {
    return;
  }

  if (symbol.flags & SymbolFlags.Function) {
    return symbol.declarations.some(
      ({path, index}) => path === selected.path && index === selected.index
    )
      ? signature
      : undefined;
  }

  // A directive factory's call signature can belong to a callable interface.
  const exported = await checker.getTypeOfSymbol(symbol);
  const calls = await exported.getCallSignatures();
  const declaration = calls[0]?.declaration;
  return calls.length === 1 &&
    declaration?.path === selected.path &&
    declaration.index === selected.index
    ? signature
    : undefined;
}
