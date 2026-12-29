import {
  isArrayLiteralExpression,
  isAssignmentOperator,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isConstructorDeclaration,
  isExpressionStatement,
  isForInStatement,
  isForOfStatement,
  isFunctionDeclaration,
  isIdentifier,
  isNumericLiteral,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertySignatureDeclaration,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isSpreadAssignment,
  isSpreadElement,
  isStringLiteral,
  isTypeLiteralNode,
  isTypeReferenceNode,
  isTypeQueryNode,
  SyntaxKind,
  type FunctionDeclaration,
  type Identifier,
  type IntersectionTypeNode,
  type Node,
  type SourceFile,
  type TypeNode,
} from 'typescript/ast';
import {SymbolFlags, type Checker} from 'typescript/async';
import {identityMember} from './bundled-class.js';

function forwardsArguments(statement: Node) {
  if (
    !isExpressionStatement(statement) ||
    !isCallExpression(statement.expression)
  ) {
    return false;
  }

  const call = statement.expression;
  const [argument] = call.arguments;
  return (
    call.expression.kind === SyntaxKind.SuperKeyword &&
    call.arguments.length === 1 &&
    isSpreadElement(argument) &&
    isIdentifier(argument.expression) &&
    argument.expression.text === 'arguments'
  );
}

function initializedField(statement: Node) {
  if (
    !isExpressionStatement(statement) ||
    !isBinaryExpression(statement.expression)
  ) {
    return;
  }

  const {left, operatorToken, right} = statement.expression;
  if (
    operatorToken.kind === SyntaxKind.EqualsToken &&
    isPropertyAccessExpression(left) &&
    left.expression.kind === SyntaxKind.ThisKeyword &&
    isIdentifier(left.name) &&
    (isStringLiteral(right) ||
      isNumericLiteral(right) ||
      right.kind === SyntaxKind.TrueKeyword ||
      right.kind === SyntaxKind.FalseKeyword ||
      right.kind === SyntaxKind.NullKeyword)
  ) {
    return left.name.text;
  }

  return;
}

/** Accept only the local class and forwarding constructor emitted by TS7.
 * Any other statement could replace the class or configure its properties. */
function addedFields(helper: FunctionDeclaration) {
  const [parameter] = helper.parameters;
  if (
    helper.modifiers?.length ||
    helper.asteriskToken ||
    helper.parameters.length !== 1 ||
    parameter.modifiers?.length ||
    parameter.initializer ||
    parameter.dotDotDotToken ||
    !isIdentifier(parameter.name) ||
    helper.body?.statements.length !== 2
  ) {
    return;
  }

  const [cls, result] = helper.body.statements;
  if (
    !isClassDeclaration(cls) ||
    !cls.name ||
    cls.modifiers?.length ||
    cls.name.text === parameter.name.text ||
    cls.heritageClauses?.length !== 1 ||
    cls.members.length !== 1 ||
    !isReturnStatement(result) ||
    !result.expression ||
    !isIdentifier(result.expression) ||
    result.expression.text !== cls.name.text
  ) {
    return;
  }

  const [clause] = cls.heritageClauses;
  const [base] = clause.types;
  const [constructor] = cls.members;
  if (
    clause.token !== SyntaxKind.ExtendsKeyword ||
    clause.types.length !== 1 ||
    !('expression' in base) ||
    !isIdentifier(base.expression) ||
    base.expression.text !== parameter.name.text ||
    !isConstructorDeclaration(constructor) ||
    constructor.modifiers?.length ||
    constructor.parameters.length ||
    !constructor.body
  ) {
    return;
  }

  const [first, ...initializers] = constructor.body.statements;
  if (!first || !forwardsArguments(first) || !initializers.length) {
    return;
  }

  const fields = new Set<string>();
  for (const statement of initializers) {
    const field = initializedField(statement);
    if (!field || identityMember(field) || fields.has(field)) {
      return;
    }

    fields.add(field);
  }

  return fields;
}

/** Only a binding write can substitute another constructor. A property
 * write belongs to the existing class and metadata verification. */
function bindingWrite(identifier: Identifier) {
  for (let target: Node = identifier; target.parent; target = target.parent) {
    const parent = target.parent;
    if (isBinaryExpression(parent)) {
      return (
        parent.left === target &&
        isAssignmentOperator(parent.operatorToken.kind)
      );
    }

    if (isForOfStatement(parent) || isForInStatement(parent)) {
      return parent.initializer === target;
    }

    if (isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) {
      return (
        parent.operator === SyntaxKind.PlusPlusToken ||
        parent.operator === SyntaxKind.MinusMinusToken
      );
    }

    if (
      !isParenthesizedExpression(parent) &&
      !isArrayLiteralExpression(parent) &&
      !isObjectLiteralExpression(parent) &&
      !isSpreadElement(parent) &&
      !isSpreadAssignment(parent) &&
      !(isShorthandPropertyAssignment(parent) && parent.name === target) &&
      !(isPropertyAssignment(parent) && parent.initializer === target)
    ) {
      return false;
    }
  }

  return false;
}

function directEval(node: Identifier) {
  let callee: Node = node;
  while (isParenthesizedExpression(callee.parent)) {
    callee = callee.parent;
  }

  return isCallExpression(callee.parent) && callee.parent.expression === callee;
}

const reassigned = new WeakMap<SourceFile, Set<string>>();

/** An exported function or variable must still refer to the inspected body. */
export function stableFactory(file: SourceFile, name: string) {
  let writes = reassigned.get(file);
  if (!writes) {
    const changed = new Set<string>();
    function visit(node: Node): void {
      if (isIdentifier(node)) {
        if (node.text === 'eval' && directEval(node)) {
          changed.add('*');
        } else if (bindingWrite(node)) {
          changed.add(node.text);
        }
      } else {
        node.forEachChild(visit);
      }
    }
    visit(file);
    reassigned.set(file, changed);
    writes = changed;
  }

  return !writes.has('*') && !writes.has(name);
}

interface LocalHelpers {
  candidates: Map<string, Set<string>>;
  inputs: Set<string>;
}

const helpers = new WeakMap<SourceFile, LocalHelpers>();

/** One module scan excludes rebinding, escaping and shadowed helpers, even
 * when several receiving classes call the same function. */
function localHelpers(file: SourceFile) {
  const cached = helpers.get(file);
  if (cached) {
    return cached;
  }

  const candidates = new Map<string, Set<string>>();
  const allowed = new Set<Node>();
  const inputs = new Set<string>();
  for (const statement of file.statements) {
    if (isFunctionDeclaration(statement) && statement.name) {
      const fields = addedFields(statement);
      if (fields) {
        candidates.set(statement.name.text, fields);
        allowed.add(statement.name);
      }
    } else if (isClassDeclaration(statement)) {
      const heritage = statement.heritageClauses?.[0]?.types[0];
      if (
        heritage &&
        'expression' in heritage &&
        isCallExpression(heritage.expression)
      ) {
        allowed.add(heritage.expression.expression);
        const input = heritage.expression.arguments[0];
        if (input && isIdentifier(input)) {
          inputs.add(input.text);
        }
      }
    }
  }

  function visit(node: Node): void {
    if (!candidates.size) {
      return;
    }

    if (!isIdentifier(node)) {
      node.forEachChild(visit);
      return;
    }

    const parent = node.parent;
    if (
      (isPropertyAssignment(parent) || isPropertyAccessExpression(parent)) &&
      parent.name === node
    ) {
      return;
    }

    if (node.text === 'eval' && directEval(node)) {
      candidates.clear();
    } else if (!allowed.has(node)) {
      candidates.delete(node.text);
    }

    if (inputs.has(node.text) && bindingWrite(node)) {
      inputs.delete(node.text);
    }
  }

  visit(file);
  const result = {candidates, inputs};
  helpers.set(file, result);
  return result;
}

export async function preservesLocalBase(
  checker: Checker,
  intersection: IntersectionTypeNode,
  added: TypeNode,
  helper: Identifier,
  input: string
) {
  const base = intersection.types.find(isTypeQueryNode);
  if (
    !base ||
    !isTypeReferenceNode(added.parent) ||
    !isTypeLiteralNode(added) ||
    !added.members.length ||
    !added.members.every(
      (member) =>
        isPropertySignatureDeclaration(member) && isIdentifier(member.name)
    )
  ) {
    return false;
  }

  const {candidates, inputs} = localHelpers(helper.getSourceFile());
  const fields = candidates.get(helper.text);
  if (!fields || !inputs.has(input)) {
    return false;
  }

  const constructor = await checker.getTypeFromTypeNode(base);
  const symbol = await constructor.getSymbol();
  if (!symbol || !(symbol.flags & SymbolFlags.Class)) {
    return false;
  }

  const wrapper = await checker.getTypeFromTypeNode(added.parent);
  const signatures = await wrapper.getConstructSignatures();
  const bases = await constructor.getConstructSignatures();
  if (signatures.length !== 1 || bases.length !== 1) {
    return false;
  }

  const instance = await checker.getReturnTypeOfSignature(signatures[0]);
  const expected = await checker.getTypeFromTypeNode(added);
  if (instance.id !== expected.id) {
    return false;
  }

  const properties = await instance.getProperties();
  const inherited = await checker.getReturnTypeOfSignature(bases[0]);
  if (
    properties.length !== added.members.length ||
    properties.some((property) => identityMember(property.name)) ||
    (await inherited.getIndexInfos()).length
  ) {
    return false;
  }

  // Either an emitted initializer or a declared contribution could
  // displace a base member. The declarations alone own the public types.
  const declared = new Set(properties.map((property) => property.name));
  const members = await inherited.getProperties();
  return !members.some(({name}) => fields.has(name) || declared.has(name));
}
