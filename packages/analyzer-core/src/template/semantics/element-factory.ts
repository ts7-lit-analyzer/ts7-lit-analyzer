import {stableFactory} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {
  isAssignmentOperator,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isConstructorDeclaration,
  isExportDeclaration,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isImportDeclaration,
  isImportSpecifier,
  isMethodDeclaration,
  isNamedExports,
  isNamedImports,
  isObjectBindingPattern,
  isPropertyAccessExpression,
  isReturnStatement,
  isStringLiteral,
  isThrowStatement,
  isVariableStatement,
  isVariableDeclaration,
  NodeFlags,
  SyntaxKind,
  type CallExpression,
  type ClassDeclaration,
  type ClassExpression,
  type ConstructorDeclaration,
  type Identifier,
  type MethodDeclaration,
  type Node,
  type SourceFile,
} from 'typescript/ast';
import type {BindingContext} from '../binding-context.js';

type Source = NonNullable<ReturnType<BindingContext['installedFactory']>>;
interface Runtime {
  readonly base: string;
  readonly module: string;
  readonly sentinel: string;
  readonly owner: string;
}

const cache = new WeakMap<Source, Promise<Runtime | undefined>>();

/** Share syntax only. A retired parser or checker must not supply native
 * values to another reader of the same installed source. */
export function elementFactory(parse: BindingContext['parse'], source: Source) {
  if (!parse) {
    return;
  }
  let pending = cache.get(source);
  if (!pending) {
    pending = parse(source.fileName, source.text).then(async (lease) => {
      try {
        return inspect(lease.sourceFile, source.name);
      } finally {
        await lease.dispose();
      }
    });
    cache.set(source, pending);
    void pending.catch(() => cache.delete(source));
  }
  return pending;
}

function moduleFactory(file: SourceFile, factory: string) {
  if (file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError) {
    return;
  }

  const imports = new Map<string, {name: string; from: string}>();
  const bindings = new Set<string>();
  const classes = new Map<string, ClassDeclaration | ClassExpression>();
  let call: CallExpression | undefined;
  let exports = 0;
  for (const statement of file.statements) {
    if (isImportDeclaration(statement)) {
      const group = statement.importClause?.namedBindings;
      if (
        !group ||
        !isNamedImports(group) ||
        statement.importClause?.phaseModifier ||
        statement.attributes ||
        !isStringLiteral(statement.moduleSpecifier)
      ) {
        continue;
      }
      for (const item of group.elements) {
        const name = item.name.text;
        if (item.isTypeOnly || bindings.has(name)) {
          return;
        }
        bindings.add(name);
        imports.set(name, {
          name: (item.propertyName ?? item.name).text,
          from: statement.moduleSpecifier.text,
        });
      }
    } else if (
      isExportDeclaration(statement) &&
      statement.exportClause &&
      isNamedExports(statement.exportClause)
    ) {
      for (const specifier of statement.exportClause.elements) {
        if (specifier.name.text === factory) {
          if (
            statement.isTypeOnly ||
            statement.moduleSpecifier ||
            specifier.isTypeOnly ||
            specifier.propertyName
          ) {
            return;
          }
          exports++;
        }
      }
    } else if (
      (isClassDeclaration(statement) || isFunctionDeclaration(statement)) &&
      statement.name
    ) {
      if (bindings.has(statement.name.text)) {
        return;
      }
      bindings.add(statement.name.text);
      if (isClassDeclaration(statement)) {
        classes.set(statement.name.text, statement);
      }
    } else if (isVariableStatement(statement)) {
      for (const {name, initializer} of statement.declarationList
        .declarations) {
        if (!isIdentifier(name) || bindings.has(name.text)) {
          return;
        }
        bindings.add(name.text);
        if (initializer && isClassExpression(initializer)) {
          classes.set(name.text, initializer);
        }
        if (name.text === factory) {
          if (call || !initializer || !isCallExpression(initializer)) {
            return;
          }
          call = initializer;
          if (
            statement.modifiers?.some(
              (m) => m.kind === SyntaxKind.ExportKeyword
            )
          ) {
            exports++;
          }
        }
      }
    } else if (
      !isExpressionStatement(statement) &&
      statement.kind !== SyntaxKind.EmptyStatement
    ) {
      // A nested block can replace a module-scoped var declaration.
      return;
    }
  }

  if (
    !call ||
    exports !== 1 ||
    call.questionDotToken ||
    !isIdentifier(call.expression) ||
    call.arguments.length !== 1 ||
    !isIdentifier(call.arguments[0])
  ) {
    return;
  }

  const owner = call.arguments[0].text;
  const cls = classes.get(owner);
  const heritage = cls?.heritageClauses?.[0]?.types[0];
  const parent = heritage && 'expression' in heritage && heritage.expression;
  const make = imports.get(call.expression.text);
  if (
    !cls ||
    !parent ||
    !isIdentifier(parent) ||
    make?.name !== 'directive' ||
    cls.end > call.pos ||
    (cls.name && cls.name.text !== owner) ||
    !stableFactory(file, factory) ||
    !stableFactory(file, owner)
  ) {
    return;
  }

  const base = imports.get(parent.text);
  if (
    !base ||
    base.from !== make.from ||
    (base.name !== 'AsyncDirective' && base.name !== 'Directive')
  ) {
    return;
  }

  return {cls, owner, call, make, base, imports};
}

type ClassNode = ClassDeclaration | ClassExpression;

function directMethods(cls: ClassNode) {
  if (
    cls.members.some(
      (member) =>
        !isConstructorDeclaration(member) &&
        (!isMethodDeclaration(member) ||
          !isIdentifier(member.name) ||
          member.name.text.startsWith('_$'))
    )
  ) {
    return;
  }

  const constructors = cls.members.filter(isConstructorDeclaration);
  const updates = cls.members.filter(
    (m) =>
      isMethodDeclaration(m) && isIdentifier(m.name) && m.name.text === 'update'
  );
  const [ctor] = constructors;
  const [update] = updates;
  if (
    constructors.length !== 1 ||
    !ctor.body ||
    updates.length !== 1 ||
    !isMethodDeclaration(update) ||
    !update.body ||
    update.asteriskToken ||
    update.modifiers?.length
  ) {
    return;
  }

  return {ctor, update};
}

function directUpdate(update: MethodDeclaration) {
  const part = update.parameters[0]?.name;
  const last = update.body?.statements.at(-1);
  if (
    !part ||
    !isIdentifier(part) ||
    !last ||
    !isReturnStatement(last) ||
    !last.expression ||
    !isIdentifier(last.expression)
  ) {
    return;
  }

  return {retain: last.expression.text, part};
}

function guardedConstructor(ctor: ConstructorDeclaration) {
  const first = ctor.parameters[0]?.name;
  if (!first || !isIdentifier(first) || !ctor.body) {
    return;
  }

  const [initial, ...rest] = ctor.body.statements;
  if (
    ctor.parameters.length !== 1 ||
    ctor.parameters[0].dotDotDotToken ||
    ctor.parameters[0].initializer ||
    !initial ||
    !isExpressionStatement(initial) ||
    !isCallExpression(initial.expression) ||
    initial.expression.expression.kind !== SyntaxKind.SuperKeyword ||
    initial.expression.arguments.length !== 1 ||
    !isIdentifier(initial.expression.arguments[0]) ||
    initial.expression.arguments[0].text !== first.text
  ) {
    return;
  }

  let kind: string | undefined;
  for (const statement of rest) {
    if (isExpressionStatement(statement)) {
      const assign = statement.expression;
      if (
        isBinaryExpression(assign) &&
        assign.operatorToken.kind === SyntaxKind.EqualsToken &&
        isPropertyAccessExpression(assign.left) &&
        assign.left.expression.kind === SyntaxKind.ThisKeyword &&
        !references(assign.right, first.text)
      ) {
        continue;
      }
    }

    const guarded = elementGuard(statement, first.text);
    if (!guarded || kind) {
      return;
    }
    kind = guarded;
  }

  return kind ? {kind, parameter: first.text} : undefined;
}

function inspect(file: SourceFile, factory: string): Runtime | undefined {
  const exported = moduleFactory(file, factory);
  if (!exported) {
    return;
  }

  const {cls, owner, call, make, base, imports} = exported;
  const methods = directMethods(cls);
  if (!methods) {
    return;
  }

  const {ctor, update} = methods;
  const guard = guardedConstructor(ctor);
  if (
    !guard ||
    imports.get(guard.kind)?.name !== 'PartType' ||
    imports.get(guard.kind)?.from !== make.from
  ) {
    return;
  }

  const output = directUpdate(update);
  const sentinel = output && imports.get(output.retain);
  if (!output || sentinel?.name !== 'noChange' || !update.body) {
    return;
  }

  if (
    conflictingAccess(cls, ctor, update, output.part, guard, output.retain) ||
    !closedUpdate(update.body, output.part.text, guard.kind, output.retain) ||
    !stableClass(file, cls, owner, call.arguments[0], guard.kind)
  ) {
    return;
  }

  return {owner, base: base.name, module: make.from, sentinel: sentinel.from};
}

/** Direct writes and overrides invalidate the observed dispatch. This is
 * intentionally not an escape analysis of every callback installed by Lit. */
function conflictingAccess(
  cls: ClassNode,
  ctor: ConstructorDeclaration,
  update: MethodDeclaration,
  part: Identifier,
  guard: {kind: string; parameter: string},
  retain: string
) {
  const {kind, parameter} = guard;
  function guardRead(node: Node) {
    const access = node.parent;
    if (!isPropertyAccessExpression(access) || access.expression !== node) {
      return false;
    }

    const condition = access.parent.parent;
    return (
      elementGuard(condition, part.text) === kind ||
      elementGuard(condition, parameter) === kind
    );
  }

  function reserved(name: string) {
    return (
      name === 'setValue' ||
      name === 'update' ||
      name === 'prototype' ||
      name === '__proto__' ||
      name.startsWith('_$')
    );
  }

  function conflict(node: Node): boolean {
    if (
      (isIdentifier(node) || isStringLiteral(node)) &&
      node !== update.name &&
      reserved(node.text)
    ) {
      return true;
    }

    if (isIdentifier(node)) {
      if (node.text === 'arguments') {
        return true;
      }

      if (node.text === retain && !isReturnStatement(node.parent)) {
        return true;
      }

      if (node.text === kind && !guardRead(node)) {
        return true;
      }

      if (
        node.text === part.text &&
        node !== part &&
        node.pos >= update.pos &&
        node.end <= update.end &&
        !guardRead(node)
      ) {
        const access = node.parent;
        if (
          !isPropertyAccessExpression(access) ||
          access.expression !== node ||
          access.name.text !== 'element'
        ) {
          return true;
        }
      }
    }

    if (node.kind === SyntaxKind.ThisKeyword) {
      const parent = node.parent;
      if (isPropertyAccessExpression(parent) && parent.expression === node) {
        return false;
      }

      // Keep direct field destructuring, but do not follow aliases into
      // computed writes. A constructor may bind a callback to this.
      if (
        isVariableDeclaration(parent) &&
        isObjectBindingPattern(parent.name)
      ) {
        return parent.name.elements.some(
          (item) =>
            !!item.dotDotDotToken ||
            (!!item.propertyName && !isIdentifier(item.propertyName))
        );
      }

      if (!isCallExpression(parent) || parent.expression === node) {
        return true;
      }

      if (node.pos >= ctor.pos && node.end <= ctor.end) {
        return (
          !isPropertyAccessExpression(parent.expression) ||
          parent.expression.name.text !== 'bind' ||
          !isPropertyAccessExpression(parent.expression.expression) ||
          parent.expression.expression.expression.kind !==
            SyntaxKind.ThisKeyword
        );
      }
    }

    return !!node.forEachChild(conflict);
  }

  return conflict(cls);
}

function closedUpdate(
  body: Node,
  partName: string,
  kind: string,
  retain: string
) {
  function otherOutcome(node: Node): boolean {
    if (isFunctionLike(node)) {
      return false;
    }
    if (isReturnStatement(node)) {
      return (
        !node.expression ||
        !isIdentifier(node.expression) ||
        node.expression.text !== retain
      );
    }
    if (isThrowStatement(node)) {
      const parent = isBlock(node.parent) ? node.parent.parent : node.parent;
      return !isIfStatement(parent) || elementGuard(parent, partName) !== kind;
    }
    return !!node.forEachChild(otherOutcome);
  }

  return !otherOutcome(body);
}

function elementGuard(statement: Node, parameter: string) {
  if (!isIfStatement(statement) || statement.elseStatement) {
    return;
  }
  const branch = statement.thenStatement;
  const test = statement.expression;
  if (
    !(
      isThrowStatement(branch) ||
      (isBlock(branch) &&
        branch.statements.length === 1 &&
        isThrowStatement(branch.statements[0]))
    ) ||
    !isBinaryExpression(test) ||
    test.operatorToken.kind !== SyntaxKind.ExclamationEqualsEqualsToken
  ) {
    return;
  }
  const {left, right} = test;
  if (
    isPropertyAccessExpression(left) &&
    !left.questionDotToken &&
    isIdentifier(left.expression) &&
    left.expression.text === parameter &&
    left.name.text === 'type' &&
    isPropertyAccessExpression(right) &&
    !right.questionDotToken &&
    isIdentifier(right.expression) &&
    right.name.text === 'ELEMENT'
  ) {
    return right.expression.text;
  }
  return;
}

function references(node: Node, name: string): boolean {
  return isIdentifier(node)
    ? node.text === name
    : !!node.forEachChild((child) => references(child, name));
}

/** Permit static setup through a private temporary, but never a prototype
 * write or another consumer of the constructor before or after the call. */
function stableClass(
  file: SourceFile,
  cls: ClassDeclaration | ClassExpression,
  owner: string,
  argument: Node,
  kind: string
) {
  const names = new Set([owner]);
  const assignments = new Set<Node>();
  for (const statement of file.statements) {
    if (isExpressionStatement(statement)) {
      const value = statement.expression;
      if (
        isBinaryExpression(value) &&
        value.operatorToken.kind === SyntaxKind.EqualsToken &&
        isIdentifier(value.left) &&
        isIdentifier(value.right) &&
        value.right.text === owner
      ) {
        names.add(value.left.text);
        assignments.add(value);
      }
    }
  }

  function escapes(node: Node): boolean {
    if (node === cls || node === argument || assignments.has(node)) {
      return false;
    }
    if (
      isIdentifier(node) &&
      node.text === kind &&
      !isImportSpecifier(node.parent)
    ) {
      const read = node.parent;
      return (
        !isPropertyAccessExpression(read) ||
        read.expression !== node ||
        !isBinaryExpression(read.parent) ||
        isAssignmentOperator(read.parent.operatorToken.kind)
      );
    }

    if (isIdentifier(node) && names.has(node.text)) {
      const {parent} = node;
      if (isVariableDeclaration(parent) && parent.name === node) {
        return parent.initializer !== cls && !!parent.initializer;
      }
      if (isPropertyAccessExpression(parent) && parent.expression === node) {
        return ['prototype', 'constructor', '__proto__'].includes(
          parent.name.text
        );
      }
      return true;
    }
    return !!node.forEachChild(escapes);
  }

  return !escapes(file);
}
