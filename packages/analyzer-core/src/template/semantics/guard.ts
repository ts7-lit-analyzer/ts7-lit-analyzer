import {
  TypeFlags,
  type Signature,
  type Symbol,
  type Type,
} from 'typescript/async';
import {
  isArrowFunction,
  isBlock,
  isClassDeclaration,
  isFunctionTypeNode,
  isParenthesizedExpression,
  type CallExpression,
} from 'typescript/ast';
import {settleAll, type BindingContext} from '../binding-context.js';
import {directLitSignature} from './nodes.js';
import {exportedSentinel} from './lit-exports.js';
import {matchingDirectiveInstance} from './rendering.js';

const contracts = new WeakMap<BindingContext, Map<number, Promise<boolean>>>();

async function singleCall(type: Type | undefined, arity: number) {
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

async function callbackReturns(type: Type, expected: Type) {
  const callback = await singleCall(type, 0);
  return !!callback && (await callback.getReturnType()).id === expected.id;
}

/** Check the original relationship before a concrete T can mask a changed signature. */
async function validContract(
  checks: BindingContext,
  symbol: Symbol,
  target: Signature
) {
  const {checker} = checks;
  const parameters = await target.getTypeParameters();
  if (
    parameters.length > 1 ||
    target.parameters.length !== 2 ||
    target.hasRestParameter ||
    target.thisParameter
  )
    return false;
  const [parameter] = parameters;
  const [dependencies, callback] = await checker.getTypeOfSymbol(
    await target.getParameters()
  );
  const value = parameter ?? (await checker.getUnknownType());
  if (!(await callbackReturns(callback, value))) return false;
  if (parameter) {
    if (
      !(await checker.isArrayType(dependencies)) ||
      (await dependencies.getNumberIndexType())?.flags !== TypeFlags.Unknown
    )
      return false;
  } else {
    const declaration = await target.declaration?.resolve();
    if (
      !declaration ||
      !isFunctionTypeNode(declaration) ||
      dependencies.flags !== TypeFlags.Unknown
    )
      return false;
  }

  const instance = await matchingDirectiveInstance(
    checker,
    symbol,
    await target.getReturnType()
  );
  const owner = await (
    await instance?.getSymbol()
  )?.valueDeclaration?.resolve();
  if (
    !instance ||
    !owner ||
    !isClassDeclaration(owner) ||
    (owner.typeParameters?.length ?? 0) !== parameters.length ||
    (await instance.getProperty('setValue'))
  )
    return false;
  if (
    parameter &&
    (!instance.isTypeReference() ||
      (await checker.getTypeArguments(instance))[0]?.id !== parameter.id)
  )
    return false;
  const [render, update] = await settleAll(
    ['render', 'update'].map(async (name) => {
      const method = await singleCall(
        await checker.getTypeOfPropertyOfType(instance, name),
        2
      );
      return (await method?.declaration?.resolve())?.parent === owner
        ? method
        : undefined;
    })
  );
  if (!render || !update) return false;
  const [deps, factory, rendered, args, result] = await settleAll([
    checker.getParameterType(render, 0),
    checker.getParameterType(render, 1),
    render.getReturnType(),
    checker.getParameterType(update, 1),
    update.getReturnType(),
  ]);
  if (
    deps.flags !== TypeFlags.Unknown ||
    rendered.id !== value.id ||
    !args.isTupleType()
  )
    return false;
  const pair = await checker.getTypeArguments(args);
  if (pair.length !== 2 || pair[0].flags !== TypeFlags.Unknown) return false;
  const returns = await settleAll(
    [factory, pair[1]].map((fn) => callbackReturns(fn, value))
  );
  if (!returns.every(Boolean)) return false;
  // Earlier versions declare all three results as unknown. Only an inline
  // callback can supply more precise evidence for that distinct signature.
  if (!parameter) return result.flags === TypeFlags.Unknown;
  if (!result.isUnionType()) return false;
  const parts = await result.getTypes();
  if (parts.length !== 2 || !parts.some((part) => part.id === parameter.id))
    return false;
  const retained = parts.find((part) => part.flags & TypeFlags.UniqueESSymbol);
  const sentinel = await retained?.getSymbol();
  return (
    sentinel?.name === 'noChange' &&
    sentinel.valueDeclaration?.path ===
      symbol.valueDeclaration?.path.replace(
        /directives\/guard\.d\.ts$/,
        'lit-html.d.ts'
      ) &&
    exportedSentinel(checks, sentinel)
  );
}

function verified(checks: BindingContext, symbol: Symbol, target: Signature) {
  let cache = contracts.get(checks);
  if (!cache) {
    cache = new Map();
    contracts.set(checks, cache);
  }
  let contract = cache.get(symbol.id);
  if (!contract) {
    contract = validContract(checks, symbol, target);
    cache.set(symbol.id, contract);
  }
  return contract;
}

/** A dependency change can write the callback result. A retained value adds no write. */
export async function guardOutcome(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol,
  result: Type
) {
  if (
    symbol.declarations.length !== 1 ||
    call.arguments.length !== 2 ||
    (call.typeArguments && call.typeArguments.length !== 1)
  )
    return;
  const {checker} = checks;
  const signature = await directLitSignature(checks, call, symbol);
  if (!signature || (await signature.getReturnType()).id !== result.id) return;
  const target = await signature.getTarget();
  let renderer = call.arguments[1];
  while (isParenthesizedExpression(renderer)) renderer = renderer.expression;
  const arrow =
    isArrowFunction(renderer) &&
    !renderer.modifiers?.length &&
    !renderer.typeParameters
      ? renderer
      : undefined;
  if (!target && (!arrow || call.typeArguments)) return;
  const [input, callback] = await checker.getTypeAtLocation(call.arguments);
  const actual = await singleCall(callback, 0);
  if (
    !actual ||
    input.isErrorType() ||
    (target && input.flags & TypeFlags.AnyOrUnknown)
  )
    return;
  // The direct signature check already excludes overloaded exports.
  const proofs = await settleAll([
    verified(checks, symbol, target ?? signature),
    ...[input, callback].map(async (type, index) =>
      checker.isTypeAssignableTo(
        type,
        await checker.getParameterType(signature, index)
      )
    ),
  ]);
  if (!proofs.every(Boolean)) return;
  const type = await actual.getReturnType();
  if (
    type.flags & (TypeFlags.AnyOrUnknown | TypeFlags.Void) ||
    (target && (await signature.getTypeArguments())[0]?.id !== type.id)
  )
    return {type: undefined};
  const node =
    arrow && !arrow.type && !isBlock(arrow.body) ? arrow.body : undefined;
  if (node && !call.typeArguments && type.flags & TypeFlags.ESSymbol) {
    // Inference can widen an imported unique symbol to symbol.
    const original = await checker.getTypeAtLocation(node);
    if (original.flags & TypeFlags.UniqueESSymbol)
      return {type: original, node};
  }
  return {type, node};
}
