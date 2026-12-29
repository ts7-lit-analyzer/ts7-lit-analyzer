import {
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Signature,
  type Symbol,
  type Type,
} from 'typescript/async';
import {
  isArrayLiteralExpression,
  isFunctionTypeNode,
  isUnionTypeNode,
  isStringLiteralLikeNode,
  isNumericLiteral,
  isPrefixUnaryExpression,
  SyntaxKind,
  type CallExpression,
  type Expression,
} from 'typescript/ast';
import type {BindingContext} from '../binding-context.js';
import {inlineChild} from './conditional.js';
import {directLitSignature} from './nodes.js';

async function callbackResult(type: Type) {
  const calls = await type.getCallSignatures();
  if (
    calls.length === 1 &&
    !calls[0].parameters.length &&
    !calls[0].typeParameters?.length
  )
    return calls[0].getReturnType();
  return undefined;
}

/** Verify the generic relationships before narrowing the shared result V
 * to callbacks selected by the actual input. */
async function chooseSignature(checker: Checker, signature: Signature) {
  const target = await signature.getTarget();
  if (!target || target.parameters.length !== 3 || target.hasRestParameter)
    return false;
  const parameters = await target.getTypeParameters();
  if (parameters.length !== 3) return false;
  const [input, value, key] = parameters;
  const [first, table, fallback] = await checker.getTypeOfSymbol(
    await target.getParameters()
  );
  if (
    first?.id !== input.id ||
    !table ||
    !fallback ||
    !(await checker.isArrayType(table)) ||
    (await key.getConstraint())?.id !== input.id ||
    (await key.getDefault())?.id !== input.id
  )
    return false;
  const pair = await table.getNumberIndexType();
  if (!pair?.isTupleType()) return false;
  const entries = await checker.getTypeArguments(pair);
  if (
    entries.length !== 2 ||
    entries[0].id !== key.id ||
    (await callbackResult(entries[1]))?.id !== value.id ||
    (await callbackResult(await fallback.getNonNullableType()))?.id !== value.id
  )
    return false;
  const declaration = await signature.declaration?.resolve();
  if (
    !declaration ||
    !isFunctionTypeNode(declaration) ||
    !declaration.parameters[2]?.questionToken ||
    !isUnionTypeNode(declaration.type) ||
    declaration.type.types.length !== 2
  )
    return false;
  const returnTypes = declaration.type.types;
  const output = returnTypes.find(
    (node) => node.kind !== SyntaxKind.UndefinedKeyword
  );
  if (
    !output ||
    !returnTypes.some((node) => node.kind === SyntaxKind.UndefinedKeyword) ||
    (await checker.getTypeFromTypeNode(output)).id !== value.id
  )
    return false;
  const result = await target.getReturnType();
  // Without strict null checks the checker normalizes V | undefined to V.
  if (!result.isUnionType()) return result.id === value.id;
  const parts = await result.getTypes();
  return (
    parts.length === 2 &&
    parts.some((t) => t.id === value.id) &&
    parts.some((t) => t.flags & TypeFlags.Undefined)
  );
}

function primitive(type: Type) {
  if (
    type.isStringLiteralType() ||
    type.isBooleanLiteralType() ||
    type.isNumberLiteralType()
  )
    return type.value;
  return undefined;
}

function literalKey(node: Expression) {
  return (
    isStringLiteralLikeNode(node) ||
    isNumericLiteral(node) ||
    node.kind === SyntaxKind.TrueKeyword ||
    node.kind === SyntaxKind.FalseKeyword ||
    (isPrefixUnaryExpression(node) &&
      node.operator === SyntaxKind.MinusToken &&
      isNumericLiteral(node.operand))
  );
}

export async function chooseChildren(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol
) {
  const [input, cases, fallback] = call.arguments;
  if (
    !(symbol.flags & SymbolFlags.BlockScopedVariable) ||
    symbol.declarations.length !== 1 ||
    (call.typeArguments &&
      (call.typeArguments.length < 2 || call.typeArguments.length > 3)) ||
    call.arguments.length < 2 ||
    call.arguments.length > 3 ||
    !isArrayLiteralExpression(cases)
  )
    return;
  const signature = await directLitSignature(checks, call, symbol);
  const {checker} = checks;
  if (!signature || !(await chooseSignature(checker, signature))) return;
  const type = await checker.getTypeAtLocation(input);
  const remaining = new Set<string | number | boolean>();
  for (const item of type.isUnionType() ? await type.getTypes() : [type]) {
    const value = primitive(item);
    if (value === undefined) return;
    remaining.add(value);
  }
  if (
    !remaining.size ||
    !(await checker.isTypeAssignableTo(
      type,
      await checker.getParameterType(signature, 0)
    ))
  )
    return;
  const table = await checker.getParameterType(signature, 1);
  const pair = await table.getNumberIndexType();
  if (!pair?.isTupleType()) return;
  const [keyType, callbackType] = await checker.getTypeArguments(pair);
  const children = [];
  for (const entry of cases.elements) {
    if (!isArrayLiteralExpression(entry) || entry.elements.length !== 2) return;
    const [key, callback] = entry.elements;
    if (!literalKey(key)) return;
    const actual = await checker.getTypeAtLocation(key);
    const value = primitive(actual);
    if (
      value === undefined ||
      !(await checker.isTypeAssignableTo(actual, keyType))
    )
      return;
    // Literal keys cannot be NaN. Set deletion implements the first === match.
    if (!remaining.delete(value)) continue;
    const child = await inlineChild(checker, callback, callbackType);
    if (!child) return;
    children.push(child);
  }
  if (remaining.size) {
    if (!fallback)
      children.push({type: await checker.getUndefinedType(), node: undefined});
    else {
      const expected = await checker.getParameterType(signature, 2);
      const child = await inlineChild(
        checker,
        fallback,
        await expected.getNonNullableType()
      );
      if (!child) return;
      children.push(child);
    }
  }
  return children;
}
