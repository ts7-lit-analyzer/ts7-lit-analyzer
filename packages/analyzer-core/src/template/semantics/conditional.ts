import {
  SymbolFlags,
  TypeFlags,
  type Checker,
  type Signature,
  type Symbol,
  type Type,
} from 'typescript/async';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isParenthesizedExpression,
  type Expression,
  isFunctionDeclaration,
  isFunctionExpression,
  isTemplateSpan,
  isSpreadElement,
  type ConditionalExpression,
  type CallExpression,
} from 'typescript/ast';
import {settleAll, type BindingContext} from '../binding-context.js';
import {directiveExport, sentinelReference} from './lit-exports.js';
import {directLitSignature} from './nodes.js';
import {matchingDirectiveInstance} from './rendering.js';

/** The empty DirectiveResult interface can absorb a primitive in a conditional. */
export async function referenceAlternative(
  checks: BindingContext,
  node: ConditionalExpression,
  result: Type
) {
  const {checker} = checks;
  for (const arm of [node.whenTrue, node.whenFalse]) {
    let call = arm;
    while (isParenthesizedExpression(call)) call = call.expression;
    if (!isCallExpression(call) || call.arguments.some(isSpreadElement)) {
      continue;
    }

    const symbol = await directiveExport(checks, call);
    if (symbol?.name !== 'ref' || symbol.declarations.length !== 1) continue;

    const alternative = arm === node.whenTrue ? node.whenFalse : node.whenTrue;
    const other = await checker.getTypeAtLocation(alternative);
    if (
      !(other.flags & TypeFlags.Primitive) ||
      other.flags & (TypeFlags.VoidLike | TypeFlags.Null | TypeFlags.ESSymbol)
    ) {
      return;
    }

    let sentinel: Symbol | undefined;
    if (other.flags & TypeFlags.UniqueESSymbol) {
      sentinel = await other.getSymbol();
      if (!sentinel) return;
      const file = sentinel.valueDeclaration?.path;
      const root = symbol.valueDeclaration?.path.replace(
        /directives\/ref\.d\.ts$/,
        ''
      );
      if (
        !root ||
        !file ||
        (sentinel.name !== 'nothing' && sentinel.name !== 'noChange') ||
        (file !== root + 'lit-html.d.ts' && file !== root + 'index.d.ts')
      ) {
        return;
      }
    } else if (
      (await checker.getTypeAtLocation(node.condition)).id !==
      (await checker.getBooleanType()).id
    ) {
      return;
    }

    const wrapper = await checker.getTypeAtLocation(call);
    const reference = matchesReference(checks, call, symbol, wrapper);
    if (sentinel) {
      const proofs = await settleAll([
        reference,
        sentinelReference(checks, alternative, sentinel),
      ]);
      if (!proofs.every(Boolean)) return;
    } else if (!(await reference)) return;

    if (result.id === wrapper.id) {
      if (await checker.isTypeAssignableTo(other, wrapper)) return other;
    } else if (result.isUnionType()) {
      const parts = await result.getTypes();
      if (
        parts.length === 2 &&
        parts.some((t) => t.id === wrapper.id) &&
        parts.some((t) => t.id === other.id)
      ) {
        return other;
      }
    }
  }

  return undefined;
}

async function matchesReference(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol,
  wrapper: Type
) {
  const signature = await directLitSignature(checks, call, symbol);
  return (
    !!signature &&
    wrapper.id === (await signature.getReturnType()).id &&
    !!(await matchingDirectiveInstance(checks.checker, symbol, wrapper))
  );
}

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
    !(symbol.flags & SymbolFlags.Function) ||
    !isTemplateSpan(call.parent) ||
    args.length !== 2 ||
    call.typeArguments ||
    !(isArrowFunction(callback) || isFunctionExpression(callback)) ||
    callback.typeParameters ||
    callback.asteriskToken ||
    callback.modifiers?.length
  ) {
    return;
  }

  const context = await checker.getContextualType(call);
  if (!context || !(context.flags & TypeFlags.Unknown)) {
    return;
  }

  const signature = await directLitSignature(checks, call, symbol);
  if (!signature) {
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

async function overload(
  checker: Checker,
  signature: Signature,
  input: Type,
  supplied = false
) {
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
    !flag ||
    !first ||
    !fallback ||
    (await singleResult(first))?.id !== yes.id ||
    (await singleResult(await fallback.getNonNullableType()))?.id !== no.id
  ) {
    return;
  }

  const result = await target.getReturnType();
  const parameter = await condition.getSymbol();
  if (!parameter) return;
  if (
    supplied &&
    result.id === yes.id &&
    flag.isConditionalType() &&
    (await flag.getTrueType()).flags & TypeFlags.Never &&
    (await (await flag.getFalseType()).getSymbol())?.id === parameter.id &&
    (await onlyFalsy(await flag.getExtendsType())) &&
    (await (await flag.getCheckType()).getSymbol())?.id === parameter.id
  )
    return 'truthy';
  if (
    flag.id !== condition.id ||
    (await no.getDefault())?.flags !== TypeFlags.Undefined
  )
    return;
  if (
    result.id === no.id &&
    (await onlyFalsy(input)) &&
    (await onlyFalsy(await condition.getConstraint()))
  ) {
    return 'falsy';
  }

  if (supplied && result.isConditionalType()) {
    // A changed Falsy alias can silently exclude a reachable fallback.
    const falsy = await result.getExtendsType();
    for (const item of input.isUnionType() ? await input.getTypes() : [input]) {
      if (
        (await onlyFalsy(item)) &&
        !(await checker.isTypeAssignableTo(item, falsy))
      )
        return;
    }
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
  return (await checked.getSymbol())?.id === parameter.id
    ? 'conditional'
    : undefined;
}

/** A placement proof is tied to the checked callback and its own call site,
 * even when several callbacks share one inferred wrapper type. */
export async function inlineChild(
  checker: Checker,
  callback: Expression,
  expected: Type
) {
  if (
    !isArrowFunction(callback) ||
    callback.modifiers?.length ||
    callback.typeParameters ||
    isBlock(callback.body)
  )
    return;
  const actual = await checker.getTypeAtLocation(callback);
  const type = await singleResult(actual);
  if (!type || !(await checker.isTypeAssignableTo(actual, expected))) return;
  return {type, node: directBody(callback)};
}

function directBody(callback: Expression) {
  if (!isArrowFunction(callback) || callback.type) return;
  let node = callback.body;
  while (isParenthesizedExpression(node)) node = node.expression;
  return isCallExpression(node) ? node : undefined;
}

async function reachability(input: Type) {
  let yes = false,
    no = false;
  for (const item of input.isUnionType() ? await input.getTypes() : [input]) {
    if (item.flags & (TypeFlags.Null | TypeFlags.Undefined)) no = true;
    else if (
      item.isBooleanLiteralType() ||
      item.isStringLiteralType() ||
      item.isNumberLiteralType()
    ) {
      if (item.value) yes = true;
      else no = true;
    } else return;
  }
  return {yes, no};
}

/** For a supplied fallback, annotate only the existing checker result.
 * An unknown result still permits a separate, proven placement finding. */
export async function suppliedConditional(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol,
  result: Type,
  checkDirective: (name: string) => boolean
) {
  const {checker} = checks;
  const [condition, yes, no] = call.arguments;
  let parent = call.parent;
  while (isParenthesizedExpression(parent)) parent = parent.parent;
  if (
    !(symbol.flags & SymbolFlags.Function) ||
    call.typeArguments ||
    call.arguments.length !== 3 ||
    !isTemplateSpan(parent) ||
    (!directBody(yes) && !directBody(no))
  )
    return;
  const signature = await directLitSignature(checks, call, symbol);
  if (!signature) return;
  const input = await checker.getTypeAtLocation(condition);
  const reachable = await reachability(input);
  if (
    !reachable ||
    !(await checker.isTypeAssignableTo(
      input,
      await checker.getParameterType(signature, 0)
    ))
  )
    return;
  const branch = await overload(checker, signature, input, true);
  if (
    !branch ||
    (branch === 'falsy' && reachable.yes) ||
    (branch === 'truthy' && reachable.no)
  )
    return;
  const children = [];
  for (const index of [1, 2]) {
    if (index === 1 ? !reachable.yes : !reachable.no) continue;
    const parameter = await checker.getParameterType(signature, index);
    const child = await inlineChild(
      checker,
      call.arguments[index],
      await parameter.getNonNullableType()
    );
    if (!child) return;
    children.push(child);
  }
  // Only discount a checked outcome if every callback producing it
  // accounts for the same wrapper. Keep the ordinary checker result
  // when an unknown branch has absorbed a known placement.
  const explained = new Set<Type['id']>();
  const other = new Set<Type['id']>();
  for (const {type, node} of children) {
    const directive = node && (await directiveExport(checks, node));
    if (directive && checkDirective(directive.name) && type.isTypeReference()) {
      explained.add(type.id);
    } else {
      for (const part of type.isUnionType() ? await type.getTypes() : [type])
        other.add(part.id);
    }
  }
  if (!explained.size) return;
  const parts = result.isUnionType() ? await result.getTypes() : [result];
  return parts.filter((part) => !explained.has(part.id) || other.has(part.id));
}
