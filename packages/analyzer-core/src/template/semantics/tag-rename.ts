import {SymbolFlags, TypeFlags} from 'typescript/async';
import {
  isCallExpression,
  isElementAccessExpression,
  isParenthesizedExpression,
  isAsExpression,
  isTypeAssertion,
  isSatisfiesExpression,
  isNonNullExpression,
  isStringLiteralLikeNode,
  type SourceFile,
  isClassDeclaration,
  isDecorator,
  isExpressionStatement,
  isIdentifier,
  isInterfaceDeclaration,
  isPropertyAccessExpression,
  isPropertySignatureDeclaration,
  isSourceFile,
  isStringLiteral,
  SyntaxKind,
  type CallExpression,
  type Node,
} from 'typescript/ast';
import {
  readProgramSource,
  sourceCalls,
} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';
import {
  resolveRegistration,
  registrationScope,
  validTag,
} from './declarations.js';
import {hasDirectCallee, identity, nodeAt} from './nodes.js';
import type {Targets} from './targets.js';

export function literalContents(node: Node, name: string) {
  if (
    !isStringLiteral(node) ||
    node.text !== name ||
    node.getText().slice(1, -1) !== name
  ) {
    return;
  }

  return {start: node.getStart() + 1, end: node.end - 1};
}

async function directDefinition(
  targets: Targets,
  call: CallExpression,
  owner: Node
) {
  const {checker, program} = targets.context.checks;
  const registration = await resolveRegistration(targets, call);
  if (!registration?.global || call.questionDotToken) {
    return false;
  }

  if (isDecorator(call.parent)) {
    const origin = await identity(checker, call.expression);
    return (
      call.parent.parent === owner &&
      call.arguments.length === 1 &&
      !!origin &&
      /\/decorators\/custom-element(?:\.d\.ts|\.js)$/.test(origin.file) &&
      (await hasDirectCallee(checker, call))
    );
  }

  const {expression, parent} = call;
  const constructor = call.arguments[1];
  if (
    !isExpressionStatement(parent) ||
    !isSourceFile(parent.parent) ||
    call.arguments.length !== 2 ||
    !constructor ||
    !isIdentifier(constructor) ||
    !isPropertyAccessExpression(expression) ||
    expression.questionDotToken ||
    !isIdentifier(expression.expression) ||
    expression.expression.text !== 'customElements' ||
    expression.name.text !== 'define' ||
    (await identity(checker, constructor))?.declaration !== owner
  ) {
    return false;
  }

  const value = await checker.getTypeAtLocation(constructor);
  if (value.isErrorType() || value.flags & TypeFlags.Any) {
    return false;
  }

  // A project can supply its own ambient customElements or overload define.
  for (const node of [expression.expression, expression.name]) {
    const symbol = await checker.getSymbolAtLocation(node);
    if (
      symbol?.declarations.length !== 1 ||
      !(await program.getSourceFileMetadataByPath(symbol.declarations[0]!.path))
        ?.isDefaultLibrary
    ) {
      return false;
    }
  }

  return true;
}

function unwrap(node: Node) {
  while (
    isParenthesizedExpression(node) ||
    isAsExpression(node) ||
    isSatisfiesExpression(node) ||
    isTypeAssertion(node) ||
    isNonNullExpression(node)
  ) {
    node = node.expression;
  }

  return node;
}

/** The index need not contain a wrapped argument or an unresolved class.
 * Only use these additional forms to veto an otherwise complete plan. */
export async function competingRegistration(
  targets: Targets,
  source: SourceFile,
  names: ReadonlySet<string>,
  allowedStart: number | undefined
) {
  if (
    !source.text.includes('define') &&
    !source.text.includes('@') &&
    !source.text.includes('\\')
  ) {
    return false;
  }

  for (const call of sourceCalls(source)) {
    const value = call.arguments[0];
    const expression = unwrap(call.expression);
    if (!value || value.getStart() + 1 === allowedStart) {
      continue;
    }

    const key =
      isElementAccessExpression(expression) &&
      expression.argumentExpression &&
      unwrap(expression.argumentExpression);
    const define =
      (isPropertyAccessExpression(expression) &&
        expression.name.text === 'define') ||
      (key && isStringLiteralLikeNode(key) && key.text === 'define');
    if (!define && !isDecorator(call.parent)) {
      continue;
    }

    const argument = unwrap(value);
    let name;
    if (isStringLiteralLikeNode(argument)) {
      name = argument.text;
    } else {
      const type =
        await targets.context.checks.checker.getTypeAtLocation(argument);
      if (type.isStringLiteralType()) {
        name = type.value;
      }
    }

    if (
      name &&
      names.has(name) &&
      (await registrationScope(targets, call, expression)) !== undefined
    ) {
      return true;
    }
  }

  return false;
}

/** Only discovery can supply the owner. TypeScript supplies every global key,
 * including conflicting annotations hidden by the merged property's type. */
export async function renameDeclarations(
  targets: Targets,
  tag: string,
  next: string | undefined,
  local: (fileName: string) => boolean
) {
  const component = targets.component(tag);
  if (
    !validTag(tag) ||
    !component ||
    !local(component.declarationEvidence.fileName) ||
    (next !== undefined &&
      (next === tag ||
        !validTag(next) ||
        targets.conflict(next) ||
        targets.component(next)))
  ) {
    return;
  }

  const {checker, program} = targets.context.checks;
  const map = await targets.elementMap();
  const element = await targets.global('HTMLElement');
  const instance = await targets.instance(tag);
  const symbol = await instance?.getSymbol();
  const owner =
    symbol?.declarations.length === 1 &&
    (await symbol.declarations[0]!.resolve());

  if (
    !map ||
    !element ||
    !instance ||
    !owner ||
    !isClassDeclaration(owner) ||
    !isSourceFile(owner.parent) ||
    owner.getSourceFile().isDeclarationFile ||
    owner.modifiers?.some(
      ({kind}) =>
        kind === SyntaxKind.DeclareKeyword ||
        kind === SyntaxKind.AbstractKeyword
    ) ||
    !(await checker.isTypeAssignableTo(instance, element)) ||
    (next && (await map.getProperty(next)))
  ) {
    return;
  }

  // An own declaration can hide an inherited property of the same name.
  for (const base of (await map.getBaseTypes()) ?? []) {
    if (
      base.isErrorType() ||
      (await base.getProperty(tag)) ||
      (next && (await base.getProperty(next)))
    ) {
      return;
    }
  }

  const keys = new Set<Node>();
  const sites = [];
  const property = await map.getProperty(tag);
  if (
    property &&
    (!property.declarations.length || property.flags & SymbolFlags.Optional)
  ) {
    return;
  }

  const global = await map.getSymbol();
  let mappedType: number | undefined;
  for (const handle of property?.declarations ?? []) {
    const member = await handle.resolve();
    if (
      !member ||
      !isPropertySignatureDeclaration(member) ||
      !member.type ||
      !isInterfaceDeclaration(member.parent) ||
      member.parent.name.text !== 'HTMLElementTagNameMap'
    ) {
      return;
    }

    const declaration = member.parent;
    if (
      !global?.declarations.some(
        (handle) => handle.path === declaration.getSourceFile().path
      ) ||
      (await checker.getSymbolAtLocation(declaration.name))?.id !== global.id
    ) {
      return;
    }

    const fileName = member.getSourceFile().fileName;
    const range = literalContents(member.name, tag);
    const type = await checker.getTypeFromTypeNode(member.type);
    if (
      !range ||
      !local(fileName) ||
      (type.id !== instance.id &&
        (!type.isTypeReference() ||
          (await type.getTarget()).id !== instance.id)) ||
      (mappedType !== undefined && mappedType !== type.id)
    ) {
      return;
    }

    mappedType = type.id;
    keys.add(member);
    sites.push({fileName, range});
  }

  let registration;
  for (const record of component.registrations) {
    if (record.tagName !== tag) {
      continue;
    }

    const {fileName} = record;
    if (record.scope !== 'global' || !local(fileName)) {
      return;
    }

    const source = await readProgramSource(program, fileName);
    const node = source && nodeAt(source, record.range);
    if (!node) {
      return;
    }

    if (keys.has(node)) {
      continue;
    }

    const call = isDecorator(node) ? node.expression : node;
    if (
      registration ||
      source.isDeclarationFile ||
      !isCallExpression(call) ||
      !call.arguments[0] ||
      !(await directDefinition(targets, call, owner))
    ) {
      return;
    }

    const range = literalContents(call.arguments[0], tag);
    if (!range) {
      return;
    }

    registration = {fileName, range};
  }

  return registration && [registration, ...sites];
}
