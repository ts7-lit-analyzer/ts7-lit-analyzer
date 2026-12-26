import {
  TypeFlags,
  type Checker,
  type Signature,
  type Symbol,
  type Type,
} from 'typescript/async';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isTemplateSpan,
  type CallExpression,
} from 'typescript/ast';
import type {BindingContext} from '../binding-context.js';
import {hasDirectCallee} from './nodes.js';

/** Recover only the outcomes of a direct Lit when() with the fallback omitted. */
export async function conditionalChild(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol
) {
  const {checker} = checks;
  const args = call.arguments;
  const [condition, callback] = args;
  if (
    !isTemplateSpan(call.parent) ||
    args.length !== 2 ||
    call.typeArguments ||
    !(isArrowFunction(callback) || isFunctionExpression(callback)) ||
    callback.typeParameters ||
    callback.asteriskToken ||
    callback.modifiers?.length ||
    !(await hasDirectCallee(checker, call))
  ) {
    return;
  }

  const context = await checker.getContextualType(call);
  if (!context || !(context.flags & TypeFlags.Unknown)) {
    return;
  }

  const signature = await checker.getResolvedSignature(call);
  const selected = signature.declaration;
  if (
    !selected ||
    selected.path !== symbol.valueDeclaration?.path ||
    (await checker.isUnknownSignature(signature)) ||
    !symbol.declarations.some(
      ({path, index}) => path === selected.path && index === selected.index
    )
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

  const input = await checker.getTypeAtLocation(condition);
  if (!known(input)) {
    return;
  }

  const branch = await overload(checker, signature, input);
  if (!branch) {
    return;
  }

  const expected = await checker.getParameterType(signature, 1);
  const actual = await checker.getTypeAtLocation(callback);
  const result = await singleResult(actual);
  const instantiated = await singleResult(expected);
  if (
    !result ||
    !instantiated ||
    !known(result) ||
    result.id !== instantiated.id ||
    !(await checker.isTypeAssignableTo(actual, expected))
  ) {
    return;
  }

  if (branch === 'falsy') {
    return 'omitted';
  }

  // Only an inferred expression body can supply direct directive provenance.
  return {
    type: result,
    node:
      callback.type || !isArrowFunction(callback) ? undefined : callback.body,
  };
}

function known(type: Type) {
  return (
    !type.isErrorType() && !(type.flags & (TypeFlags.Any | TypeFlags.Unknown))
  );
}

async function singleResult(type: Type) {
  const calls = await type.getCallSignatures();
  return calls.length === 1 ? calls[0].getReturnType() : undefined;
}

/** Only a checked nullish type or a falsy literal excludes a true branch. */
async function onlyFalsy(type: Type | undefined) {
  if (!type) {
    return false;
  }

  const parts = type.isUnionType() ? await type.getTypes() : [type];
  return parts.every(
    (part) =>
      part.flags & (TypeFlags.Null | TypeFlags.Undefined) ||
      (part.isLiteralType() && !part.value)
  );
}

async function overload(checker: Checker, signature: Signature, input: Type) {
  const declaration = await signature.declaration?.resolve();
  const target = await signature.getTarget();
  if (
    !target ||
    !declaration ||
    !isFunctionDeclaration(declaration) ||
    declaration.parameters.length !== 3 ||
    !declaration.parameters[2].questionToken
  ) {
    return;
  }

  const parameters = await target.getTypeParameters();
  if (parameters.length !== 3) {
    return;
  }

  const [condition, yes, no] = parameters;
  const [flag, first, fallback] = await checker.getTypeOfSymbol(
    await target.getParameters()
  );

  if (
    (await no.getDefault())?.flags !== TypeFlags.Undefined ||
    !flag ||
    !first ||
    !fallback ||
    flag.id !== condition.id ||
    (await singleResult(first))?.id !== yes.id ||
    (await singleResult(await fallback.getNonNullableType()))?.id !== no.id
  ) {
    return;
  }

  const result = await target.getReturnType();
  if (
    result.id === no.id &&
    (await onlyFalsy(input)) &&
    (await onlyFalsy(await condition.getConstraint()))
  ) {
    return 'falsy';
  }

  if (
    !result.isConditionalType() ||
    (await result.getTrueType()).id !== no.id ||
    (await result.getFalseType()).id !== yes.id ||
    !(await onlyFalsy(await result.getExtendsType()))
  ) {
    return;
  }

  // The checked type can have a distinct type ID for the same generic parameter.
  const checked = await result.getCheckType();
  const parameter = await condition.getSymbol();
  return parameter && (await checked.getSymbol())?.id === parameter.id
    ? 'conditional'
    : undefined;
}
