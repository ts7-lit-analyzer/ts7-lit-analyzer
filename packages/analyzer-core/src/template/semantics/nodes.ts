import {
  isIdentifier,
  isPropertyAccessExpression,
  isSourceFile,
  type CallExpression,
  type Node,
} from 'typescript/ast';
import {
  SymbolFlags,
  type Checker,
  type Symbol,
  type Type,
} from 'typescript/async';
import {selectDeclaration} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {BindingContext} from '../binding-context.js';

export function nodeAt(
  root: Node,
  range: {start: number; end: number}
): Node | undefined {
  if (root.pos > range.start || root.end < range.end) return;
  if (root.end === range.end && root.getStart() === range.start) return root;
  return root.forEachChild((child) => nodeAt(child, range));
}

export async function identity(
  checker: Checker,
  node: Node,
  candidate?: (symbol: Symbol) => boolean
) {
  const binding = await checker.getSymbolAtLocation(node);
  if (!binding) return;
  const symbol =
    binding.flags & SymbolFlags.Alias
      ? await checker.getAliasedSymbol(binding)
      : binding;
  if (candidate && !candidate(symbol)) return;
  const declaration = await selectDeclaration(symbol);
  return declaration
    ? {
        binding,
        symbol,
        file: declaration.getSourceFile().fileName.replaceAll('\\', '/'),
        declaration,
      }
    : undefined;
}

export async function hasDirectCallee(checker: Checker, call: CallExpression) {
  const {expression} = call;
  if (call.questionDotToken) return false;
  if (isIdentifier(expression)) return true;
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
  symbol: Symbol,
  options?: {allowOverloads: boolean}
) {
  // Placement can be known even when an optional call has no unconditional outcome.
  if (call.questionDotToken) {
    return;
  }

  const {checker} = checks;
  const signature = await checker.getResolvedSignature(call);
  const selected = signature.declaration;
  if (
    !selected ||
    selected.path !== symbol.valueDeclaration?.path ||
    (await checker.isUnknownSignature(signature))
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
  if (calls.length !== 1 && !options?.allowOverloads) {
    return;
  }
  return calls.some(
    ({declaration}) =>
      declaration?.path === selected.path &&
      declaration.index === selected.index
  )
    ? signature
    : undefined;
}

export async function singleCall(type: Type | undefined, arity: number) {
  if (!type || type.isUnionType() || type.isIntersectionType()) return;
  const calls = await type.getCallSignatures();
  const [call] = calls;
  return calls.length === 1 &&
    call.parameters.length === arity &&
    !call.typeParameters?.length &&
    !call.thisParameter &&
    !call.hasRestParameter
    ? call
    : undefined;
}
