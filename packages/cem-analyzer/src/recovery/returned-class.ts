import {TypeFlags, type Checker, type Type} from 'typescript/async';
import {
  isArrowFunction,
  isAsExpression,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isClassStaticBlockDeclaration,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionTypeNode,
  isIdentifier,
  isIntersectionTypeNode,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isReturnStatement,
  isStringLiteralLikeNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableStatement,
  SyntaxKind,
  type CallExpression,
  type Expression,
  type Node,
  type TypeNode,
  type FunctionTypeNode,
  type ArrowFunction,
  type FunctionDeclaration,
} from 'typescript/ast';
import type {WebComponentRecord, MemberConfiguration} from '../contracts.js';
import {
  declarationEvidence,
  frameworkInstanceType,
  referencedSymbol,
  type ClassLikeDeclaration,
  type ConfigurationWrite,
} from '../strategies/abstract.js';
import {stableFactory} from './local-mixin.js';
import type {ComponentFrameworkFragment} from '../strategies/abstract.js';

interface Fragments {
  get(id: string): ComponentFrameworkFragment | undefined;
}

export function heritage(node: ClassLikeDeclaration) {
  const base = node.heritageClauses?.find(
    (c) => c.token === SyntaxKind.ExtendsKeyword
  )?.types[0];
  return base && 'expression' in base ? base.expression : undefined;
}

export function callsOf(base: Expression | undefined) {
  const calls: CallExpression[] = [];
  while (
    base &&
    isCallExpression(base) &&
    isIdentifier(base.expression) &&
    !base.questionDotToken &&
    base.arguments.length === 1 &&
    calls.length < 24
  ) {
    calls.push(base);
    base = base.arguments[0];
  }

  return calls.length && base && isIdentifier(base) ? {calls, base} : undefined;
}

export function factoryBody(node: Node | undefined) {
  if (
    node &&
    (isFunctionDeclaration(node) || isVariableDeclaration(node)) &&
    node.name &&
    isIdentifier(node.name) &&
    !stableFactory(node.getSourceFile(), node.name.text)
  ) {
    return;
  }
  if (node && isFunctionDeclaration(node)) {
    return node;
  }
  if (
    node &&
    isVariableDeclaration(node) &&
    node.initializer &&
    isArrowFunction(node.initializer)
  ) {
    return node.initializer;
  }
  return undefined;
}

export function returnedClass(
  fn: FunctionDeclaration | ArrowFunction,
  compiled: boolean
) {
  if (
    !fn.body ||
    !isBlock(fn.body) ||
    fn.parameters.length !== 1 ||
    ('asteriskToken' in fn && fn.asteriskToken) ||
    fn.modifiers?.some((m) => m.kind === SyntaxKind.AsyncKeyword)
  ) {
    return;
  }
  const [parameter] = fn.parameters;
  if (
    !isIdentifier(parameter.name) ||
    parameter.dotDotDotToken ||
    parameter.initializer
  ) {
    return;
  }

  let input = parameter.name.text;
  const statements = [...fn.body.statements];
  const last = statements.pop();
  if (!last || !isReturnStatement(last) || !last.expression) {
    return;
  }
  let result = last.expression;
  while (isParenthesizedExpression(result) || isAsExpression(result)) {
    result = result.expression;
  }

  let forwarded: CallExpression | undefined;
  const first = statements[0];
  if (first && isVariableStatement(first)) {
    const [variable, ...others] = first.declarationList.declarations;
    const init = variable?.initializer;
    if (
      others.length ||
      !isIdentifier(variable.name) ||
      !init ||
      !isCallExpression(init) ||
      !isIdentifier(init.expression) ||
      init.questionDotToken ||
      init.arguments.length !== 1 ||
      !isIdentifier(init.arguments[0]) ||
      init.arguments[0].text !== input
    ) {
      return;
    }
    input = variable.name.text;
    forwarded = init;
    statements.shift();
  }

  const owner = statements.shift();
  if (
    !owner ||
    !isClassDeclaration(owner) ||
    !owner.name ||
    owner.modifiers?.some((m) => m.kind === SyntaxKind.Decorator) ||
    !isIdentifier(result) ||
    result.text !== owner.name.text ||
    input === result.text ||
    owner.members.some(
      (m) =>
        isClassStaticBlockDeclaration(m) ||
        m.getModifiers()?.some((mod) => mod.kind === SyntaxKind.StaticKeyword)
    )
  ) {
    return;
  }
  let base = heritage(owner);
  while (base && (isParenthesizedExpression(base) || isAsExpression(base))) {
    base = base.expression;
  }
  if (!base || !isIdentifier(base) || base.text !== input) {
    return;
  }

  const calls: CallExpression[] = [];
  const names = new Set<string>();
  for (const statement of statements) {
    if (
      !compiled ||
      !isExpressionStatement(statement) ||
      !isCallExpression(statement.expression)
    ) {
      return;
    }
    const call = statement.expression;
    const [, receiver, key] = call.arguments;
    if (
      !receiver ||
      !isPropertyAccessExpression(receiver) ||
      receiver.name.text !== 'prototype' ||
      !isIdentifier(receiver.expression) ||
      receiver.expression.text !== result.text ||
      !key ||
      !isStringLiteralLikeNode(key) ||
      names.has(key.text)
    ) {
      return;
    }
    calls.push(call);
    names.add(key.text);
  }

  return {owner, calls, names, forwarded, returned: last.expression};
}

export async function surface(checker: Checker, node: TypeNode) {
  const type = await checker.getTypeFromTypeNode(node);
  const signatures = await type.getConstructSignatures();
  if (signatures.length !== 1 || type.isErrorType()) {
    return;
  }
  const instance = await checker.getReturnTypeOfSignature(signatures[0]);
  return instance.isErrorType() ||
    instance.flags & (TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never)
    ? undefined
    : instance;
}

export async function factorySurface(
  checker: Checker,
  fn: FunctionDeclaration | ArrowFunction | FunctionTypeNode,
  base: Type,
  returned?: Expression
) {
  const parameter = fn.typeParameters?.[0];
  const arg = fn.parameters[0];
  const result =
    fn.type ??
    (returned && isAsExpression(returned) ? returned.type : undefined);
  if (
    !parameter?.constraint ||
    fn.typeParameters?.length !== 1 ||
    fn.parameters.length !== 1 ||
    !arg.type ||
    arg.questionToken ||
    arg.dotDotDotToken ||
    !result ||
    !isIntersectionTypeNode(result) ||
    result.types.length !== 2
  ) {
    return;
  }
  const preserves = (part: TypeNode) =>
    isTypeReferenceNode(part) &&
    isIdentifier(part.typeName) &&
    part.typeName.text === parameter.name.text &&
    !part.typeArguments;
  if (!preserves(arg.type) || !result.types.some(preserves)) {
    return;
  }
  const added = result.types.find((part) => !preserves(part));
  const bound = await checker.getTypeFromTypeNode(parameter.constraint);
  if (
    !added ||
    (base.flags | bound.flags) &
      (TypeFlags.Any | TypeFlags.Never | TypeFlags.Unknown) ||
    !(await base.getConstructSignatures()).length ||
    !(await bound.getConstructSignatures()).length ||
    !(await checker.isTypeAssignableTo(base, bound))
  ) {
    return;
  }
  return surface(checker, added);
}

export async function forwardsSurface(
  checker: Checker,
  base: Type,
  instance: Type,
  fn: FunctionTypeNode | FunctionDeclaration | undefined
) {
  if (!fn || !instance.isIntersectionType()) {
    return false;
  }
  const supplied = await factorySurface(checker, fn, base);
  const symbol = await supplied?.getSymbol();
  if (!symbol) {
    return false;
  }
  for (const part of await instance.getTypes()) {
    if ((await part.getSymbol())?.id === symbol.id) {
      return true;
    }
  }
  return false;
}

export async function publicField(instance: Type, name: string, file: string) {
  const symbol = await instance.getProperty(name);
  if (symbol?.declarations.length !== 1) {
    return;
  }
  const node = await symbol.declarations[0].resolve();
  if (
    !node ||
    !isPropertyDeclaration(node) ||
    !isClassDeclaration(node.parent) ||
    !node.parent.name ||
    node.getSourceFile().fileName !== file ||
    !isIdentifier(node.name) ||
    node.name.text !== name ||
    node.modifiers?.some(
      (m) =>
        m.kind === SyntaxKind.PrivateKeyword ||
        m.kind === SyntaxKind.ProtectedKeyword ||
        m.kind === SyntaxKind.StaticKeyword
    )
  ) {
    return;
  }
  return {
    id: declarationEvidence(node.parent).id + '.' + name,
    start: node.getStart(),
  };
}

export interface Contribution {
  field: {id: string; start: number};
  configuration: MemberConfiguration;
}

async function sourceFields(
  checker: Checker,
  chain: NonNullable<ReturnType<typeof callsOf>>,
  fragments: Fragments
) {
  const fields: Contribution[] = [];
  for (const call of chain.calls) {
    const symbol = await referencedSymbol(checker, call.expression);
    if (symbol?.declarations.length !== 1) {
      return [];
    }
    const fn = factoryBody(await symbol.declarations[0].resolve());
    const body = fn && returnedClass(fn, false);
    if (!fn || !body) {
      return [];
    }
    const base = await checker.getTypeAtLocation(call.arguments[0]);
    const instance =
      base && (await factorySurface(checker, fn, base, body.returned));
    if (!instance || !base) {
      return [];
    }

    if (body.forwarded) {
      const inner = await referencedSymbol(checker, body.forwarded.expression);
      const declaration =
        inner?.declarations.length === 1
          ? await inner.declarations[0].resolve()
          : undefined;
      const signature =
        declaration && isVariableDeclaration(declaration)
          ? declaration.type
          : declaration;
      if (
        !signature ||
        !(isFunctionTypeNode(signature) || isFunctionDeclaration(signature)) ||
        !(await forwardsSurface(checker, base, instance, signature))
      ) {
        return [];
      }
    }

    const evidence = declarationEvidence(body.owner);
    const fragment = fragments.get(evidence.id);
    if (fragment?.declaration.range.start !== evidence.range.start) {
      return [];
    }
    for (const configuration of fragment.memberConfigurations ?? []) {
      if (configuration.origin === 'decorator') {
        const field = await publicField(
          instance,
          configuration.memberName,
          evidence.fileName
        );
        if (field) {
          fields.push({field, configuration});
        }
      }
    }
  }
  return fields;
}

export async function returnedWrites(
  checker: Checker,
  record: WebComponentRecord,
  receiver: ClassLikeDeclaration,
  owner: ClassLikeDeclaration | undefined,
  fragments: Fragments,
  installed?: readonly Contribution[]
): Promise<ConfigurationWrite[]> {
  const chain = !installed && owner && callsOf(heritage(owner));
  const fields =
    installed ?? (chain ? await sourceFields(checker, chain, fragments) : []);
  if (!fields.length) return [];
  const effective = await frameworkInstanceType(checker, receiver);
  if (!effective) return [];
  const writes: ConfigurationWrite[] = [];
  for (const {field, configuration} of fields) {
    const name = configuration.memberName;
    const member = record.members.find((item) => item.memberName === name);
    if (
      member?.declaration.id !== field.id ||
      member.declaration.range.start !== field.start
    ) {
      continue;
    }

    const current = await publicField(
      effective,
      name,
      member.declaration.fileName
    );
    const conflict =
      current?.id !== field.id ||
      current.start !== field.start ||
      fields.some(
        (item) =>
          item.configuration !== configuration &&
          item.configuration.memberName === name
      );
    writes.push({
      kind: 'member',
      configuration: conflict
        ? {
            ...configuration,
            attribute: {kind: 'unresolved', range: configuration.range},
          }
        : configuration,
    });
  }
  return writes;
}
