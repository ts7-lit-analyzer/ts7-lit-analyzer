import {countWork} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {
  isCallExpression,
  isClassDeclaration,
  isConditionalExpression,
  isFunctionTypeNode,
  isIdentifier,
  isImportTypeNode,
  isLiteralTypeNode,
  isMethodDeclaration,
  isParenthesizedExpression,
  isSpreadElement,
  isStringLiteral,
  isTypeQueryNode,
  isTypeReferenceNode,
  isVariableDeclaration,
  SyntaxKind,
  type CallExpression,
  type Identifier,
  type ImportTypeNode,
  type TypeReferenceNode,
  type Node,
} from 'typescript/ast';
import {
  ModuleKind,
  SymbolFlags,
  TypeFlags,
  type Symbol,
  type Type,
} from 'typescript/async';
import type {BindingContext} from '../binding-context.js';
import {
  directiveFacade,
  exportedSentinel,
  litValueModule,
  namedValueImport,
} from './lit-exports.js';
import {directLitSignature, identity, singleCall} from './nodes.js';
import {directiveInstance} from './rendering.js';
import {elementFactory} from './element-factory.js';

interface ElementEvidence {
  readonly factory: 'noChange' | 'incomplete';
  readonly alternative?: 'noChange' | 'nothing' | Type;
}

function unwrap(node: Node) {
  while (isParenthesizedExpression(node)) {
    node = node.expression;
  }
  return node;
}

async function evidence(
  checks: BindingContext,
  imported: Symbol,
  symbol: Symbol,
  result: Type
) {
  const {checker, program} = checks;
  const declaration = await symbol.valueDeclaration?.resolve();
  if (
    !declaration ||
    !isVariableDeclaration(declaration) ||
    !declaration.type ||
    !isFunctionTypeNode(declaration.type) ||
    declaration.type.typeParameters ||
    !declaration.getSourceFile().isDeclarationFile
  ) {
    return;
  }

  const wrapper = declaration.type.type;
  if (!isImportTypeNode(wrapper) && !isTypeReferenceNode(wrapper)) {
    return;
  }

  const parameters = wrapper.typeArguments;
  if (
    parameters?.length !== 1 ||
    !isTypeQueryNode(parameters[0]) ||
    !isIdentifier(parameters[0].exprName)
  ) {
    return;
  }

  if (result.isErrorType() && !wrapperRequest(wrapper)) {
    return;
  }

  const binding = await namedValueImport(imported);
  if (!binding) {
    return;
  }
  const {name: exported, specifier} = binding;
  const entry = await checker.getSymbolAtLocation(specifier);
  if (!entry?.valueDeclaration || entry.declarations.length !== 1) {
    return;
  }

  const module = await entry.valueDeclaration.resolve();
  if (!module) {
    return;
  }

  // A verified, publicly imported factory declaration is enough to keep
  // a reachable ordinary alternative separate from the erased wrapper.
  // Only the paired runtime can prove that the call itself does not write.
  if (
    specifier.text.startsWith('.') ||
    specifier.text.startsWith('/') ||
    symbol.name !== exported
  ) {
    return;
  }
  // TypeScript can redirect two physical copies with the same package ID
  // to a single declaration symbol. Only the exact import owns its runtime.
  countWork('resolutionChecks');
  const resolved = await program.getResolvedModuleFromModuleSpecifier(
    specifier,
    specifier.getSourceFile().fileName
  );
  if (
    !resolved ||
    resolved.resolvedFileName !== module.getSourceFile().fileName
  ) {
    return;
  }

  const source = checks.installedFactory(
    resolved.resolvedFileName,
    specifier.text,
    exported
  );
  if (!source) {
    return result.isErrorType() ? {sentinels: undefined} : undefined;
  }
  if (source.declarationFileName !== declaration.getSourceFile().fileName) {
    return;
  }

  countWork('modeChecks');
  if (
    (await program.getModeForUsageLocation(
      specifier.getSourceFile().fileName,
      specifier
    )) === ModuleKind.CommonJS
  ) {
    return;
  }

  return {
    sentinels: await elementOutcome(
      checks,
      source,
      parameters[0].exprName,
      wrapper,
      result
    ),
  };
}

function wrapperRequest(wrapper: ImportTypeNode | TypeReferenceNode) {
  if (
    isImportTypeNode(wrapper) &&
    !wrapper.isTypeOf &&
    !wrapper.attributes &&
    wrapper.qualifier &&
    isIdentifier(wrapper.qualifier) &&
    wrapper.qualifier.text === 'DirectiveResult' &&
    isLiteralTypeNode(wrapper.argument) &&
    isStringLiteral(wrapper.argument.literal) &&
    wrapper.argument.literal.text === 'lit-html/directive.js'
  ) {
    return wrapper.argument.literal;
  }
  return;
}

async function elementOutcome(
  checks: BindingContext,
  source: NonNullable<ReturnType<BindingContext['installedFactory']>>,
  argument: Identifier,
  wrapper: ImportTypeNode | TypeReferenceNode,
  result: Type
) {
  const {checker, program} = checks;
  const runtime = await elementFactory(checks.parse, source);
  if (!runtime || runtime.owner !== argument.text) {
    return;
  }

  const owner = await identity(checker, argument);
  const cls = owner?.declaration;
  if (
    !owner ||
    !cls ||
    !isClassDeclaration(cls) ||
    owner.symbol.declarations.length !== 1 ||
    owner.file !== source.declarationFileName ||
    cls.typeParameters ||
    cls.heritageClauses?.[0]?.token !== SyntaxKind.ExtendsKeyword
  ) {
    return;
  }

  const heritage = cls.heritageClauses[0].types[0];
  const base = heritage && 'expression' in heritage && heritage.expression;
  if (!base || !isIdentifier(base)) {
    return;
  }

  const facade = await directiveFacade(checks, base, runtime);
  if (!facade) {
    return;
  }

  if (result.isErrorType()) {
    // A missing generic wrapper is not our type authority. Its constructor,
    // the actual factory and the effective result need independent evidence.
    const request = wrapperRequest(wrapper);
    if (!request) {
      return;
    }
    countWork('resolutionChecks');
    if (
      (await program.getResolvedModuleFromModuleSpecifier(
        request,
        owner.file
      )) ||
      (await checker.getSymbolAtLocation(request))
    ) {
      return;
    }
  } else if (
    (await result.getSymbol())?.id !== facade.wrapper ||
    (await (await directiveInstance(checker, result))?.getSymbol())?.id !==
      owner.symbol.id
  ) {
    return;
  }

  const instance = await checker.getDeclaredTypeOfSymbol(owner.symbol);
  const update = await instance.getProperty('update');
  const method = await update?.valueDeclaration?.resolve();
  if (
    !method ||
    !isMethodDeclaration(method) ||
    method.parent !== cls ||
    !method.type ||
    !isTypeQueryNode(method.type) ||
    !isIdentifier(method.type.exprName)
  ) {
    return;
  }

  const sentinel = await namedValueImport(
    await checker.getSymbolAtLocation(method.type.exprName)
  );
  if (
    sentinel?.name !== 'noChange' ||
    sentinel.specifier.text !== runtime.sentinel ||
    !(await litValueModule(checks, sentinel.specifier))
  ) {
    return;
  }

  const fn = await singleCall(
    await checker.getTypeOfPropertyOfType(instance, 'update'),
    2
  );
  const output = await fn?.getReturnType();
  if (!output || !(output.flags & TypeFlags.UniqueESSymbol)) {
    return;
  }

  const symbolOut = await output.getSymbol();
  if (
    symbolOut?.name === 'noChange' &&
    symbolOut.valueDeclaration?.path === facade.sentinels &&
    (await identity(checker, method.type.exprName))?.symbol.id ===
      symbolOut.id &&
    (await exportedSentinel(checks, symbolOut))
  ) {
    return facade.sentinels;
  }
  return;
}

const proofs = new WeakMap<
  BindingContext,
  Map<Symbol['id'], ReturnType<typeof evidence>>
>();

async function factoryCall(
  checks: BindingContext,
  call: CallExpression,
  alternative?: Node,
  condition?: Node
): Promise<ElementEvidence | undefined> {
  if (
    !isIdentifier(call.expression) ||
    call.questionDotToken ||
    call.typeArguments ||
    call.arguments.some(isSpreadElement)
  ) {
    return;
  }

  const {checker} = checks;
  const imported = await checker.getSymbolAtLocation(call.expression);
  if (
    !imported ||
    !(imported.flags & SymbolFlags.Alias) ||
    imported.declarations.length !== 1
  ) {
    return;
  }

  const symbol = await checker.getAliasedSymbol(imported);
  if (
    symbol.declarations.length !== 1 ||
    !(symbol.flags & SymbolFlags.Variable)
  ) {
    return;
  }

  const signature = await directLitSignature(checks, call, symbol);
  if (
    !signature ||
    signature.typeParameters?.length ||
    signature.hasRestParameter ||
    signature.parameters.length !== call.arguments.length
  ) {
    return;
  }

  const result = await signature.getReturnType();
  if (result.id !== (await checker.getTypeAtLocation(call)).id) {
    return;
  }

  let pending = proofs.get(checks);
  if (!pending) {
    pending = new Map();
    proofs.set(checks, pending);
  }

  let proof = pending.get(imported.id);
  if (!proof) {
    proof = evidence(checks, imported, symbol, result);
    pending.set(imported.id, proof);
  }
  const verified = await proof;
  if (!verified) {
    return;
  }
  const {sentinels} = verified;
  if (!alternative || !condition) {
    return sentinels ? {factory: 'noChange'} : undefined;
  }

  const other = await checker.getTypeAtLocation(alternative);
  if (
    isIdentifier(alternative) &&
    other.flags & TypeFlags.UniqueESSymbol &&
    sentinels
  ) {
    const value = await other.getSymbol();
    if (
      value &&
      (value.name === 'nothing' || value.name === 'noChange') &&
      value.valueDeclaration?.path === sentinels &&
      (await namedValueImport(await checker.getSymbolAtLocation(alternative)))
        ?.name === value.name &&
      (await identity(checker, alternative))?.symbol.id === value.id &&
      (await exportedSentinel(checks, value))
    ) {
      return {factory: 'noChange', alternative: value.name};
    }
  }

  if (
    other.flags &
      (TypeFlags.StringLike |
        TypeFlags.NumberLike |
        TypeFlags.BigIntLike |
        TypeFlags.BooleanLike |
        TypeFlags.Object |
        TypeFlags.Null |
        TypeFlags.Undefined) &&
    (sentinels || result.isErrorType()) &&
    (await checker.getTypeAtLocation(condition)).id ===
      (await checker.getBooleanType()).id
  ) {
    return {factory: sentinels ? 'noChange' : 'incomplete', alternative: other};
  }
  return;
}

/** Check the two original arms before a missing return type can erase the union. */
export async function installedElement(
  checks: BindingContext,
  expression: Node,
  source: Type | undefined
) {
  const node = unwrap(expression);
  if (
    !checks.hasInstalledFactories &&
    (source || !isConditionalExpression(node))
  ) {
    return;
  }
  if (isCallExpression(node)) {
    return factoryCall(checks, node);
  }

  if (isConditionalExpression(node)) {
    const left = unwrap(node.whenTrue);
    const right = unwrap(node.whenFalse);
    if (isCallExpression(left)) {
      const outcomes = await factoryCall(checks, left, right, node.condition);
      if (outcomes) {
        return outcomes;
      }
    }
    if (isCallExpression(right)) {
      return factoryCall(checks, right, left, node.condition);
    }
  }
  return;
}

type ProvenOutcome = 'direct' | 'nothing' | 'noChange';
const verified = new WeakMap<object, WeakMap<Node, ProvenOutcome>>();

/** Stage only fully classified element expressions. A sibling can still
 * invalidate the entire batch after the original checker proof completes. */
export class ElementOutcomes {
  private readonly identity: object;
  private pending: [Node, ProvenOutcome][] | undefined;

  constructor(sourceEvidenceIdentity: object) {
    this.identity = sourceEvidenceIdentity;
  }

  async check(
    checks: BindingContext,
    expression: Node,
    source: Type | undefined
  ): Promise<ElementEvidence | undefined> {
    checks.assertCurrent();
    const previous = verified.get(this.identity)?.get(expression);
    if (previous)
      return previous === 'direct'
        ? {factory: 'noChange'}
        : {factory: 'noChange', alternative: previous};

    const result = await installedElement(checks, expression, source);
    if (
      result?.factory === 'noChange' &&
      typeof result.alternative !== 'object'
    ) {
      checks.assertCurrent();
      (this.pending ??= []).push([expression, result.alternative ?? 'direct']);
    }
    return result;
  }

  publish() {
    if (!this.pending) return;
    let entries = verified.get(this.identity);
    if (!entries) {
      entries = new WeakMap();
      verified.set(this.identity, entries);
    }
    for (const [expression, outcome] of this.pending)
      entries.set(expression, outcome);
    this.pending = undefined;
  }
}
