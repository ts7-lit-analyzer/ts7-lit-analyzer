import type {Checker, Program} from 'typescript/async';
import {
  isIdentifier,
  isPropertyAccessExpression,
  isStringLiteralLikeNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  NodeFlags,
  type Node,
} from 'typescript/ast';
import {perChecker} from './abstract.js';

export const registrationTag = perChecker(async (checker, argument: Node) => {
  if (isStringLiteralLikeNode(argument)) return argument.text;
  if (!isIdentifier(argument)) return;

  const symbol = await checker.getSymbolAtLocation(argument);
  if (symbol?.declarations.length !== 1) return;
  const declaration = await symbol.declarations[0].resolve();
  if (
    declaration &&
    isVariableDeclaration(declaration) &&
    isIdentifier(declaration.name) &&
    declaration.getSourceFile() === argument.getSourceFile() &&
    declaration.end <= argument.pos &&
    !(declaration.flags & NodeFlags.Ambient) &&
    isVariableDeclarationList(declaration.parent) &&
    (declaration.parent.flags & NodeFlags.BlockScoped) === NodeFlags.Const &&
    declaration.initializer &&
    isStringLiteralLikeNode(declaration.initializer)
  ) {
    return declaration.initializer.text;
  }
  return undefined;
});

const symbolAt = perChecker((checker, node: Node) =>
  checker.getSymbolAtLocation(node)
);

async function platformSymbol(
  checker: Checker,
  program: Program,
  node: Node,
  allowAbsent = false
) {
  const symbol = await symbolAt(checker, node);
  if (!symbol) return allowAbsent;
  // A project may augment the same DOM global with a compatible declaration.
  for (const {path} of symbol.declarations) {
    if ((await program.getSourceFileMetadataByPath(path))?.isDefaultLibrary) {
      return true;
    }
  }
  return false;
}

export async function isGlobalRegistry(
  checker: Checker,
  program: Program,
  receiver: Node,
  allowAbsent = false
) {
  if (isIdentifier(receiver)) {
    return (
      receiver.text === 'customElements' &&
      platformSymbol(checker, program, receiver, allowAbsent)
    );
  }
  return (
    isPropertyAccessExpression(receiver) &&
    receiver.name.text === 'customElements' &&
    isIdentifier(receiver.expression) &&
    receiver.expression.text === 'window' &&
    (await platformSymbol(checker, program, receiver.expression)) &&
    (await platformSymbol(checker, program, receiver.name))
  );
}
