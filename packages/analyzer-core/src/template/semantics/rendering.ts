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
  isCallExpression,
  isCallSignatureDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isInterfaceDeclaration,
  isParenthesizedExpression,
  isTypeReferenceNode,
  isUnionTypeNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  NodeFlags,
  SyntaxKind,
  type CallExpression,
  type Expression,
  type Node,
  type TypeNode,
} from 'typescript/ast';
import type {BindingContext} from '../binding-context.js';
import {directLitSignature, identity} from './nodes.js';

interface Child {
  type: Type | undefined;
  node?: Node | undefined;
}

const directiveClasses = new Map([
  ['cache', 'CacheDirective'],
  ['classMap', 'ClassMapDirective'],
  ['styleMap', 'StyleMapDirective'],
  ['ref', 'RefDirective'],
  ['guard', 'GuardDirective'],
  ['keyed', 'Keyed'],
  ['until', 'UntilDirective'],
]);

/** Keep original expressions for nested directives, never for promise fulfillments. */
export async function renderingChildren(
  checks: BindingContext,
  call: CallExpression,
  symbol: Symbol,
  result: Type
): Promise<Child[] | undefined> {
  const {name} = symbol;
  const {checker} = checks;
  const args = call.arguments;
  if (symbol.declarations.length !== 1) {
    return;
  }

  if (name === 'repeat') {
    if (
      !(result.flags & TypeFlags.Unknown) ||
      !(symbol.flags & SymbolFlags.BlockScopedVariable)
    ) {
      return;
    }
    const signature = await directLitSignature(checks, call, symbol, {
      allowOverloads: true,
    });
    if (
      !signature ||
      !(await repeatSignature(checks, signature, args.length))
    ) {
      return;
    }

    // Lit falls back to the second argument even for an explicit undefined.
    const third = args[2];
    const renderer = third && (await checker.getTypeAtLocation(third));
    if (!renderer || renderer.flags & TypeFlags.Undefined) {
      return mappedChildren(checker, signature, args);
    }

    const {strictNullChecks, strict} = checks.program.getCompilerOptions();
    if (
      !(strictNullChecks ?? strict ?? true) &&
      !(await definiteCallback(checker, third))
    ) {
      return;
    }
    return mappedChildren(checker, signature, args, renderer);
  }

  if (!result.isTypeReference()) {
    return;
  }

  const signature = await directLitSignature(checks, call, symbol);
  const arity = name === 'cache' || name === 'until' ? 1 : 2;
  const rest = name === 'until';
  if (
    !signature ||
    signature.parameters.length !== arity ||
    signature.hasRestParameter !== rest ||
    (!rest && args.length !== arity)
  ) {
    return;
  }

  if (name === 'map') {
    const output = await result.getSymbol();
    const path = output?.declarations[0]?.path;
    if (
      !path ||
      !(symbol.flags & SymbolFlags.Function) ||
      output?.name !== 'Generator' ||
      !(await checks.program.getSourceFileMetadataByPath(path))
        ?.isDefaultLibrary ||
      (await checker.getTypeArguments(result))[0]?.flags !== TypeFlags.Unknown
    ) {
      return;
    }

    return mappedChildren(checker, signature, args);
  }

  if (!(await matchingDirectiveInstance(checker, symbol, result))) {
    return;
  }

  if (name === 'until') {
    return pendingChildren(checker, args);
  }

  const node = args[name === 'cache' ? 0 : 1];
  return [{type: await checker.getTypeAtLocation(node), node}];
}

/** Instantiated constructors can have synthetic symbols. Their instances retain the class. */
export async function matchingDirectiveInstance(
  checker: Checker,
  helper: Symbol,
  result: Type
) {
  const output = await result.getSymbol();
  const path = output?.declarations[0]?.path;
  if (
    !path ||
    !(helper.flags & SymbolFlags.BlockScopedVariable) ||
    output?.name !== 'DirectiveResult' ||
    path !==
      helper.valueDeclaration?.path.replace(
        /directives\/[^/]+$/,
        'directive.d.ts'
      )
  ) {
    return;
  }

  const instance = await directiveInstance(checker, result);
  const implementation = await instance?.getSymbol();
  if (
    !implementation ||
    implementation.name !== directiveClasses.get(helper.name) ||
    !(implementation.flags & SymbolFlags.Class) ||
    implementation.valueDeclaration?.path !== helper.valueDeclaration?.path
  ) {
    return;
  }

  const owner = await helper.getParent();
  const exported =
    owner &&
    (await checker.getExportsOfModule(owner)).find(
      (entry) => entry.name === implementation.name
    );
  if (!exported) {
    return;
  }

  const target =
    exported.flags & SymbolFlags.Alias
      ? await checker.getAliasedSymbol(exported)
      : exported;
  return target.id === implementation.id ? instance : undefined;
}

export async function directiveInstance(checker: Checker, type: Type) {
  if (!type.isTypeReference()) {
    return;
  }

  const [constructor] = await checker.getTypeArguments(type);
  const signatures = await constructor?.getConstructSignatures();
  return signatures?.length === 1 ? signatures[0].getReturnType() : undefined;
}

/** Verify the selected overload before treating a callback as rendered content. */
async function repeatSignature(
  checks: BindingContext,
  signature: Signature,
  count: number
) {
  const declaration = await signature.declaration?.resolve();
  if (
    !declaration ||
    !isCallSignatureDeclaration(declaration) ||
    !isInterfaceDeclaration(declaration.parent) ||
    declaration.parent.name.text !== 'RepeatDirectiveFn' ||
    declaration.typeParameters?.length !== 1 ||
    declaration.type?.kind !== SyntaxKind.UnknownKeyword ||
    signature.hasRestParameter ||
    count < 2 ||
    count > 3
  ) {
    return false;
  }

  const parameter = declaration.typeParameters[0].name.text;
  function reference(type: TypeNode | undefined, name: string) {
    if (
      !type ||
      !isTypeReferenceNode(type) ||
      !isIdentifier(type.typeName) ||
      type.typeName.text !== name ||
      type.typeArguments?.length !== 1
    ) {
      return false;
    }
    const item = type.typeArguments[0];
    return (
      isTypeReferenceNode(item) &&
      isIdentifier(item.typeName) &&
      item.typeName.text === parameter
    );
  }

  const [items, second, third] = declaration.parameters;
  if (!items || !second || !reference(items.type, 'Iterable')) {
    return false;
  }
  if (!third) {
    return (
      count === 2 &&
      !!second.type &&
      reference(second.type, 'ItemTemplate') &&
      validItemTemplate(checks, signature, second.type)
    );
  }

  return (
    declaration.parameters.length === 3 &&
    (count === 3 || !!third.questionToken) &&
    !!third.type &&
    reference(third.type, 'ItemTemplate') &&
    !!second.type &&
    isUnionTypeNode(second.type) &&
    second.type.types.length === 2 &&
    second.type.types.some((type) => reference(type, 'KeyFn')) &&
    second.type.types.some((type) => reference(type, 'ItemTemplate')) &&
    validItemTemplate(checks, signature, third.type)
  );
}

/** Only the generic declaration is shared within one file's captured check. */
const itemTemplates = new WeakMap<
  BindingContext,
  Map<TypeNode, Promise<boolean>>
>();

function validItemTemplate(
  checks: BindingContext,
  signature: Signature,
  node: TypeNode
) {
  let templates = itemTemplates.get(checks);
  if (!templates) {
    templates = new Map();
    itemTemplates.set(checks, templates);
  }

  let pending = templates.get(node);
  if (!pending) {
    pending = verifyItemTemplate(checks.checker, signature, node);
    templates.set(node, pending);
  }

  return pending;
}

/** Compare against the overload's own T, before a concrete item can mask a changed declaration. */
async function verifyItemTemplate(
  checker: Checker,
  signature: Signature,
  node: TypeNode
) {
  const renderer = await checker.getTypeFromTypeNode(node);
  if (renderer.isUnionType() || renderer.isErrorType()) {
    return false;
  }

  const calls = await renderer.getCallSignatures();
  const [call] = calls;
  if (
    calls.length !== 1 ||
    call.parameters.length !== 2 ||
    call.typeParameters?.length ||
    call.hasRestParameter ||
    call.thisParameter
  ) {
    return false;
  }

  const declaration = await call.declaration?.resolve();
  if (
    !declaration ||
    !(
      isFunctionTypeNode(declaration) || isCallSignatureDeclaration(declaration)
    ) ||
    declaration.parameters.some((parameter) => parameter.questionToken)
  ) {
    return false;
  }

  const target = await signature.getTarget();
  const parameter = (await target?.getTypeParameters())?.[0];
  const [item, index] = await checker.getTypeOfSymbol(
    await call.getParameters()
  );
  return (
    !!parameter &&
    item.id === parameter.id &&
    index.flags === TypeFlags.Number &&
    (await call.getReturnType()).flags === TypeFlags.Unknown
  );
}

/** Without null checks a conditional callback can lose its undefined branch. */
async function definiteCallback(checker: Checker, expression: Expression) {
  while (isParenthesizedExpression(expression)) {
    expression = expression.expression;
  }
  if (isArrowFunction(expression) || isFunctionExpression(expression)) {
    return true;
  }
  if (!isIdentifier(expression)) {
    return false;
  }

  const declaration = (await identity(checker, expression))?.declaration;
  if (!declaration) {
    return false;
  }
  if (isFunctionDeclaration(declaration)) {
    return true;
  }

  return (
    isVariableDeclaration(declaration) &&
    isVariableDeclarationList(declaration.parent) &&
    !!(declaration.parent.flags & NodeFlags.Const) &&
    !!declaration.initializer &&
    (isArrowFunction(declaration.initializer) ||
      isFunctionExpression(declaration.initializer))
  );
}

async function mappedChildren(
  checker: Checker,
  signature: Signature,
  args: CallExpression['arguments'],
  third?: Type
): Promise<Child[] | undefined> {
  const input = await checker.getTypeAtLocation(args[0]);
  if (input.flags & TypeFlags.Undefined) {
    return [];
  }

  if (
    input.flags & TypeFlags.AnyOrUnknown ||
    !(await checker.isTypeAssignableTo(
      input,
      await checker.getParameterType(signature, 0)
    ))
  ) {
    return;
  }

  const renderer = third ? 2 : 1;
  const callback = args[renderer];
  const actual = third ?? (await checker.getTypeAtLocation(callback));
  if (
    !(await checker.isTypeAssignableTo(
      actual,
      await checker.getParameterType(signature, renderer)
    ))
  ) {
    return;
  }

  if (third?.isUnionType()) {
    const children: Child[] = [];
    for (const part of await third.getTypes()) {
      // Only the undefined branch renders the key. Preserve its result even
      // when another callable has an uncertain result, and vice versa.
      let child: Child | undefined;
      if (part.flags & TypeFlags.Undefined) {
        const second = await checker.getTypeAtLocation(args[1]);
        const target = await checker.getParameterType(signature, 1);
        if (await checker.isTypeAssignableTo(second, target)) {
          child = await mappedResult(second, args[1]);
        }
      } else {
        child = await mappedResult(part);
      }

      children.push(child ?? {type: undefined});
    }

    return children;
  }

  const child = await mappedResult(actual, callback);
  return child && [child];
}

async function mappedResult(
  actual: Type,
  callback?: Expression
): Promise<Child | undefined> {
  if (actual.isUnionType()) {
    return;
  }

  const calls = await actual.getCallSignatures();
  if (calls.length !== 1 || calls[0].typeParameters?.length) {
    return;
  }

  const type = await calls[0].getReturnType();
  if (type.isErrorType() || type.flags & TypeFlags.Any) {
    return;
  }

  let node =
    callback &&
    isArrowFunction(callback) &&
    !callback.type &&
    !callback.modifiers?.length
      ? callback.body
      : undefined;
  while (node && isParenthesizedExpression(node)) {
    node = node.expression;
  }

  // A nested repeat has an unknown public return type. Resolve the actual call.
  if (type.flags & TypeFlags.Unknown && (!node || !isCallExpression(node))) {
    return;
  }
  return {type, node};
}

async function pendingChildren(
  checker: Checker,
  args: CallExpression['arguments']
) {
  const children: Child[] = [];
  for (const node of args) {
    const input = await checker.getTypeAtLocation(node);
    const parts = input.isUnionType() ? await input.getTypes() : [input];
    let synchronous = true;

    for (const type of parts) {
      const awaited = await fulfillment(checker, type);
      if (awaited === 'synchronous') {
        children.push({type, node});
      } else {
        synchronous = false;
        children.push({type: awaited});
      }
    }

    // Only a guaranteed synchronous value excludes every lower priority.
    if (synchronous) {
      break;
    }
  }

  return children;
}

/** A void return annotation can erase a promise or other non-primitive result. */
function primitiveValue(type: Type) {
  return !!(type.flags & TypeFlags.Primitive) && !(type.flags & TypeFlags.Void);
}

/** Uncertain thenables leave both their own result and later arguments in play. */
async function fulfillment(checker: Checker, type: Type) {
  if (primitiveValue(type)) {
    return 'synchronous';
  }

  if (!(type.flags & (TypeFlags.Object | TypeFlags.Intersection))) {
    return;
  }

  const then = await type.getProperty('then');
  if (!then) {
    return 'synchronous';
  }

  const method = await checker.getTypeOfSymbol(then);
  const alternatives = method.isUnionType()
    ? await method.getTypes()
    : [method];
  if (alternatives.every(primitiveValue)) {
    return 'synchronous';
  }

  if (
    then.flags & SymbolFlags.Optional ||
    method.flags & TypeFlags.AnyOrUnknown ||
    method.isUnionType()
  ) {
    return;
  }

  const awaited = await checker.getAwaitedType(type);
  return awaited?.id === type.id ? undefined : awaited;
}
