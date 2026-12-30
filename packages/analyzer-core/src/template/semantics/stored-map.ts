import {
  SymbolFlags,
  TypeFlags,
  type Type,
  type Symbol,
  type Signature,
} from 'typescript/async';
import {
  isCallExpression,
  isCallChain,
  isNonNullExpression,
  isAssertionExpression,
  isSatisfiesExpression,
  isClassDeclaration,
  isExportSpecifier,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isSpreadElement,
  isTaggedTemplateExpression,
  isTemplateSpan,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
  isWithStatement,
  NodeFlags,
  type Expression,
  type Identifier,
  type Node,
  type SourceFile,
} from 'typescript/ast';
import {settleAll, type BindingContext} from '../binding-context.js';
import {
  directiveExport,
  canonicalMarkupTag,
  retainedOr,
} from './lit-exports.js';
import {directLitSignature, singleCall} from './nodes.js';
import {matchingDirectiveInstance} from './rendering.js';

type MapName = 'classMap' | 'styleMap';

async function mapContract(
  checks: BindingContext,
  helper: Symbol,
  signature: Signature,
  input: Type
) {
  const {checker} = checks;
  if (
    (await signature.getTarget()) ||
    signature.typeParameters?.length ||
    signature.parameters.length !== 1 ||
    signature.thisParameter ||
    signature.hasRestParameter
  )
    return false;
  const instance = await matchingDirectiveInstance(
    checker,
    helper,
    await signature.getReturnType()
  );
  const owner = await (
    await instance?.getSymbol()
  )?.valueDeclaration?.resolve();
  if (
    !instance ||
    !owner ||
    !isClassDeclaration(owner) ||
    owner.typeParameters?.length ||
    (await instance.getProperty('setValue'))
  )
    return false;
  const [render, update] = await settleAll(
    ['render', 'update'].map(async (name, index) => {
      const call = await singleCall(
        await checker.getTypeOfPropertyOfType(instance, name),
        index + 1
      );
      return (await call?.declaration?.resolve())?.parent === owner
        ? call
        : undefined;
    })
  );
  if (!render || !update) return false;
  const [parameter, args, rendered, updated] = await settleAll([
    checker.getParameterType(render, 0),
    checker.getParameterType(update, 1),
    render.getReturnType(),
    update.getReturnType(),
  ]);
  if (!args.isTupleType() || rendered.flags !== TypeFlags.String) return false;
  const values = await checker.getTypeArguments(args);
  if (values.length !== 1) return false;
  // Style maps can expose a readonly view of the same input.
  for (const actual of [parameter, values[0]]) {
    if (actual.id === input.id) continue;
    if (
      actual.isErrorType() ||
      actual.flags & TypeFlags.AnyOrUnknown ||
      !(await checker.isTypeAssignableTo(input, actual)) ||
      !(await checker.isTypeAssignableTo(actual, input))
    )
      return false;
  }
  return retainedOr(checks, helper, updated, rendered);
}

function interpolation(node: Identifier) {
  let value: Expression = node;
  while (isParenthesizedExpression(value.parent)) value = value.parent;
  const span = value.parent;
  if (!isTemplateSpan(span) || span.expression !== value) return;
  const template = span.parent.parent;
  return isTaggedTemplateExpression(template) ? template.tag : undefined;
}

function directEval(identifier: Identifier) {
  let node: Node = identifier;
  while (
    isParenthesizedExpression(node.parent) ||
    isNonNullExpression(node.parent) ||
    isAssertionExpression(node.parent) ||
    isSatisfiesExpression(node.parent)
  )
    node = node.parent;
  return (
    isCallExpression(node.parent) &&
    node.parent.expression === node &&
    !node.parent.questionDotToken
  );
}

/** Build only for potentially stored directive results. A const binding
 * protects its name but does not prevent mutation of the wrapper object. */
class StoredMaps {
  readonly values = new Map<number, Promise<MapName | undefined>>();
  private readonly contracts = new Map<number, Promise<boolean>>();
  private readonly names = new Map<string, Identifier[]>();
  private readonly references = new Map<
    string,
    Promise<Map<number, Identifier[]> | undefined>
  >();
  private conflicts?: Promise<Set<number>>;
  private dynamic = false;

  private readonly checks: BindingContext;
  constructor(checks: BindingContext) {
    this.checks = checks;
  }
  private index(file: SourceFile) {
    if (this.conflicts) return this.conflicts;
    const visit = (node: Node): void => {
      if (isWithStatement(node)) this.dynamic = true;
      if (isIdentifier(node)) {
        const {parent, text} = node;
        if (
          (isPropertyAccessExpression(parent) ||
            isPropertyAssignment(parent)) &&
          parent.name === node
        )
          return;
        if (text === 'eval' && directEval(node)) this.dynamic = true;
        const nodes = this.names.get(text) ?? [];
        nodes.push(node);
        this.names.set(text, nodes);
      } else node.forEachChild(visit);
    };
    visit(file);
    this.conflicts = this.checks.program
      .getBindDiagnostics(file.fileName)
      .then((items) => new Set(items.map((item) => item.pos)));
    return this.conflicts;
  }

  private async occurrences(name: string) {
    const {checker} = this.checks;
    const uses = this.names.get(name) ?? [];
    const symbols = await checker.getSymbolAtLocation(uses);
    await settleAll(
      uses.flatMap((node, index) => {
        const {parent} = node;
        const target =
          isShorthandPropertyAssignment(parent) && parent.name === node
            ? checker.getShorthandAssignmentValueSymbol(parent)
            : isExportSpecifier(parent) &&
                (parent.propertyName ?? parent.name) === node
              ? checker.getExportSpecifierLocalTargetSymbol(parent)
              : undefined;
        return target
          ? [
              target.then((value) => {
                symbols[index] = value;
              }),
            ]
          : [];
      })
    );
    const bySymbol = new Map<number, Identifier[]>();
    for (const [index, symbol] of symbols.entries()) {
      if (!symbol) return;
      const nodes = bySymbol.get(symbol.id) ?? [];
      nodes.push(uses[index]);
      bySymbol.set(symbol.id, nodes);
    }
    return bySymbol;
  }

  async verify(
    symbol: Symbol,
    type: Type,
    node: Identifier
  ): Promise<MapName | undefined> {
    if (symbol.declarations.length !== 1) return;
    const declaration = await symbol.valueDeclaration?.resolve();
    if (
      !declaration ||
      !isVariableDeclaration(declaration) ||
      declaration.type ||
      !isIdentifier(declaration.name) ||
      !declaration.initializer ||
      declaration.getSourceFile() !== node.getSourceFile() ||
      !isVariableDeclarationList(declaration.parent) ||
      (declaration.parent.flags & NodeFlags.BlockScoped) !== NodeFlags.Const ||
      !isVariableStatement(declaration.parent.parent) ||
      declaration.parent.parent.modifiers?.length
    )
      return;
    let call = declaration.initializer;
    while (isParenthesizedExpression(call)) call = call.expression;
    if (
      !isCallExpression(call) ||
      isCallChain(call) ||
      call.typeArguments ||
      call.arguments.length !== 1 ||
      isSpreadElement(call.arguments[0])
    )
      return;
    const checks = this.checks;
    const helper = await directiveExport(checks, call);
    if (
      !helper ||
      helper.declarations.length !== 1 ||
      (helper.name !== 'classMap' && helper.name !== 'styleMap')
    )
      return;
    const signature = await directLitSignature(checks, call, helper);
    if (!signature || (await signature.getReturnType()).id !== type.id) return;
    const {checker} = checks;
    const [arg, input] = await settleAll([
      checker.getTypeAtLocation(call.arguments[0]),
      checker.getParameterType(signature, 0),
    ]);
    if (
      arg.isErrorType() ||
      input.isErrorType() ||
      (arg.flags | input.flags) & TypeFlags.AnyOrUnknown ||
      !(await checker.isTypeAssignableTo(arg, input))
    )
      return;
    let contract = this.contracts.get(helper.id);
    if (!contract) {
      contract = mapContract(checks, helper, signature, input);
      this.contracts.set(helper.id, contract);
    }
    if (!(await contract)) return;
    const conflicts = await this.index(node.getSourceFile());
    if (this.dynamic || conflicts.has(declaration.name.getStart())) return;
    let uses = this.references.get(node.text);
    if (!uses) {
      uses = this.occurrences(node.text);
      this.references.set(node.text, uses);
    }
    const observed = (await uses)?.get(symbol.id);
    if (!observed?.includes(node)) return;
    const tags = new Set<Expression>();
    for (const reference of observed) {
      if (reference === declaration.name) continue;
      const tag = interpolation(reference);
      if (!tag || reference.pos < declaration.end) return;
      tags.add(tag);
    }
    if (
      (
        await settleAll([...tags].map((tag) => canonicalMarkupTag(checks, tag)))
      ).every(Boolean)
    )
      return helper.name;
    return;
  }
}

const files = new WeakMap<BindingContext, StoredMaps>();

export async function storedMap(
  checks: BindingContext,
  node: Identifier,
  type: Type
) {
  if (!interpolation(node)) return;
  const binding = await checks.checker.getSymbolAtLocation(node);
  if (!binding || !(binding.flags & SymbolFlags.BlockScopedVariable)) return;
  let file = files.get(checks);
  if (!file) {
    file = new StoredMaps(checks);
    files.set(checks, file);
  }
  let pending = file.values.get(binding.id);
  if (!pending) {
    pending = file.verify(binding, type, node);
    file.values.set(binding.id, pending);
  }
  return pending;
}
