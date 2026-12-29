import {
  SymbolFlags,
  type Checker,
  type Symbol,
  type Type,
} from 'typescript/async';
import {
  getTokenAtPosition,
  isArrayLiteralExpression,
  isArrayTypeNode,
  isAsExpression,
  isClassDeclaration,
  isFunctionLikeDeclaration,
  isFunctionTypeNode,
  isGetAccessorDeclaration,
  isJSDocNodeKind,
  isParenthesizedExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isTaggedTemplateExpression,
  isTemplateSpan,
  isTypeAssertion,
  isVariableDeclaration,
  ScriptKind,
  SyntaxKind,
  type Expression,
  type Node,
  type SourceFile,
} from 'typescript/ast';
import type {SourceRange} from '../../contracts.js';
import type {BindingContext} from '../binding-context.js';
import {isHtmlExport} from './lit-exports.js';
import {identity} from './nodes.js';
import type {Targets} from './targets.js';

export function checkedSource(file: SourceFile) {
  if (
    (file.scriptKind !== ScriptKind.TS && file.scriptKind !== ScriptKind.TSX) ||
    file.isDeclarationFile ||
    file.contentMapper ||
    file.diagnosticDirectives?.length
  ) {
    return false;
  }

  // Use the parsed token's trivia so strings, regexes and template segments
  // containing documentation examples do not disable real checks.
  const directive =
    /(?:^|\/\/+|\/\*+|\*)\s*@ts-(?:expect-error|ignore|nocheck)/gimu;
  for (const match of file.text.matchAll(directive)) {
    const token = getTokenAtPosition(file, match.index);
    if (match.index < token.getStart(file) || isJSDocNodeKind(token.kind)) {
      return false;
    }
  }

  return true;
}

export function freshLiteral(node: Node) {
  while (isParenthesizedExpression(node)) {
    node = node.expression;
  }

  if (isAsExpression(node) || isTypeAssertion(node)) {
    if (node.type.getText() !== 'const') {
      return false;
    }

    node = node.expression;
    while (isParenthesizedExpression(node)) {
      node = node.expression;
    }
  }

  return (
    isArrayLiteralExpression(node) ||
    node.kind === SyntaxKind.ObjectLiteralExpression
  );
}

export function exact(node: Node, range: SourceRange) {
  return node.getStart() === range.start && node.end === range.end;
}

export function enclosingTag(node: Node, range: SourceRange) {
  const span = node.parent;
  if (!isTemplateSpan(span) || span.expression !== node) {
    return;
  }

  const template = span.parent.parent;
  return isTaggedTemplateExpression(template) && exact(template, range)
    ? template.tag
    : undefined;
}

/** A substitution of a generic or overloaded tag could affect another write. */
export async function fixedHtml(checks: BindingContext, tag: Expression) {
  // A contextual yield can change the inferred Generator.next input seen
  // elsewhere in the program, even though the tag result itself is fixed.
  for (
    let node = tag.parent;
    node.kind !== SyntaxKind.SourceFile;
    node = node.parent
  ) {
    if (isFunctionLikeDeclaration(node) && node.asteriskToken && !node.type) {
      return false;
    }
  }

  const {checker} = checks;
  const origin = await identity(checker, tag);
  if (
    !origin ||
    origin.symbol.name !== 'html' ||
    !isVariableDeclaration(origin.declaration) ||
    !(await isHtmlExport(checks, tag, origin.file))
  ) {
    return false;
  }

  const {type} = origin.declaration;
  if (
    !type ||
    !isFunctionTypeNode(type) ||
    type.typeParameters?.length ||
    type.parameters.length !== 2 ||
    !type.type ||
    type.type.kind === SyntaxKind.TypePredicate
  ) {
    return false;
  }

  const rest = type.parameters[1];
  if (
    !rest.dotDotDotToken ||
    !rest.type ||
    !isArrayTypeNode(rest.type) ||
    rest.type.elementType.kind !== SyntaxKind.UnknownKeyword
  ) {
    return false;
  }

  const signatures = await (
    await checker.getTypeAtLocation(tag)
  ).getCallSignatures();
  return (
    signatures.length === 1 &&
    signatures[0].hasRestParameter &&
    !signatures[0].typeParameters?.length &&
    (await signatures[0].declaration?.resolve()) === type
  );
}

/** Verify the write annotation, including the setter of an asymmetric accessor. */
export async function declaredWrite(
  checker: Checker,
  instance: Type,
  property: Symbol,
  target: Type
) {
  const owner = await instance.getSymbol();
  const writes = property.declarations.filter(
    (handle) =>
      isPropertyDeclaration.Handle(handle) ||
      isSetAccessorDeclaration.Handle(handle)
  );
  if (owner?.declarations.length !== 1 || writes.length !== 1) {
    return;
  }

  const declaration = await owner.declarations[0].resolve();
  const member = await writes[0].resolve();
  if (
    !declaration ||
    !isClassDeclaration(declaration) ||
    declaration.typeParameters?.length ||
    !declaration.name ||
    !member ||
    !isClassDeclaration(member.parent) ||
    member.parent.typeParameters?.length
  ) {
    return;
  }

  if (member.parent !== declaration && property.declarations.length > 1) {
    const getter = property.declarations.find((handle) =>
      isGetAccessorDeclaration.Handle(handle)
    );
    if (
      !isSetAccessorDeclaration(member) ||
      property.declarations.length !== 2 ||
      (await getter?.resolve())?.parent !== member.parent
    ) {
      return;
    }
  }

  // Field symbols include the compiler's optional-property semantics.
  // A setter must use its parameter, never the paired getter.
  let declared: Type;
  if (isPropertyDeclaration(member) && member.type) {
    declared = await checker.getTypeOfSymbolAtLocation(property, member);
  } else if (isSetAccessorDeclaration(member) && member.parameters[0]?.type) {
    declared = await checker.getTypeAtLocation(member.parameters[0]);
  } else {
    return;
  }

  if (declared.id !== target.id) {
    return;
  }

  return {declaration, member};
}

export async function contextualTarget(
  targets: Targets,
  tag: string,
  name: string,
  target: Type
) {
  const component = targets.component(tag);
  if (!component || component.hasTypeParameters) {
    return;
  }

  const {checker} = targets.context.checks;
  const instance = await targets.instance(tag);
  const property = await instance?.getProperty(name);
  if (!instance || !property) {
    return;
  }

  const write = await declaredWrite(checker, instance, property, target);
  const {fileName, range} = component.declarationEvidence;
  if (
    !write ||
    write.declaration.getSourceFile().fileName !== fileName ||
    !exact(write.declaration, range)
  ) {
    return;
  }

  const entry = await (await targets.elementMap())?.getProperty(tag);
  if (entry) {
    if (
      entry.declarations.length !== 1 ||
      entry.flags & SymbolFlags.Optional ||
      (await checker.getTypeOfSymbol(entry)).id !== instance.id
    ) {
      return;
    }

    return {
      ...write,
      receiver: 'globalThis.HTMLElementTagNameMap[' + JSON.stringify(tag) + ']',
      local: undefined,
    };
  }

  return {...write, receiver: write.declaration.name!.text, local: instance};
}
