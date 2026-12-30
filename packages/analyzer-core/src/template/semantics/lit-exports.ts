import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {TaggedTemplateRecord} from '@ts7-lit-analyzer/cem-analyzer';
import {
  getTokenAtPosition,
  isAwaitExpression,
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isIdentifierText,
  isImportClause,
  isImportDeclaration,
  isImportSpecifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSourceFile,
  isStringLiteralLikeNode,
  isTaggedTemplateExpression,
  isTypeOnlyImportOrExportDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
  NodeFlags,
  SyntaxKind,
  type CallExpression,
  type Expression,
  type Identifier,
  type Node,
  type StringLiteralLikeNode,
} from 'typescript/ast';
import {
  TypeFlags,
  SymbolFlags,
  type Type,
  type Checker,
  type Program,
  type Symbol,
} from 'typescript/async';
import type {TemplateLanguage} from '../language.js';
import {settleAll, type BindingContext} from '../binding-context.js';
import {identity} from './nodes.js';
import {importSpecifier, matchesOwner, resolvedOwner} from './lit-package.js';

type ExportContext = Pick<BindingContext, 'program'> &
  Partial<Pick<BindingContext, 'resolvedPackageNames'>>;

function unwrap(expression: Expression) {
  while (
    isParenthesizedExpression(expression) ||
    isNonNullExpression(expression) ||
    isSatisfiesExpression(expression)
  ) {
    expression = expression.expression;
  }
  return expression;
}

async function immutableAlias(
  checker: Checker,
  symbol: Symbol,
  declaration: Node,
  seen: Set<Symbol['id']>
) {
  if (
    !isVariableDeclaration(declaration) ||
    !isVariableDeclarationList(declaration.parent) ||
    !(declaration.parent.flags & NodeFlags.Const) ||
    !declaration.initializer ||
    seen.has(symbol.id)
  ) {
    return;
  }
  // An annotation can substitute a structurally compatible module.
  if (declaration.type) {
    const declared = await checker.getTypeOfSymbol(symbol);
    const value = await checker.getTypeAtLocation(declaration.initializer);
    if (declared.id !== value.id) return;
  }
  seen.add(symbol.id);
  return declaration.initializer;
}

/** Member symbols alone also match objects typed as typeof import(...). */
async function namespaceImport(
  checker: Checker,
  expression: Expression,
  mode?: 'value'
) {
  const seen = new Set<Symbol['id']>();
  while (true) {
    const node = unwrap(expression);
    if (isAwaitExpression(node)) {
      const call = unwrap(node.expression);
      if (
        !isCallExpression(call) ||
        call.expression.kind !== SyntaxKind.ImportKeyword
      ) {
        return;
      }
      const specifier = call.arguments[0];
      if (!specifier || !isStringLiteralLikeNode(specifier)) return;
      const module = await identity(checker, specifier);
      return module && isSourceFile(module.declaration) ? specifier : undefined;
    }

    if (!isIdentifier(node) && !isPropertyAccessExpression(node)) return;
    const origin = await identity(checker, node);
    if (
      !origin ||
      (mode === 'value' && !(await carriesValue(checker, origin.binding)))
    )
      return;
    const {declaration, symbol} = origin;
    if (isSourceFile(declaration)) {
      if (isIdentifier(node)) {
        return node;
      }
      expression = node.expression;
      continue;
    }
    if (!isIdentifier(node)) return;
    const value = await immutableAlias(checker, symbol, declaration, seen);
    if (!value) return;
    expression = value;
  }
}

/** Extraction has resolved the tag symbol. Only qualified access needs its receiver checked. */
async function tagReference(program: Program, record: TaggedTemplateRecord) {
  const file = await readProgramSource(program, record.fileName);
  if (!file) {
    return;
  }

  const {start, end} = record.tag.range;
  let node = getTokenAtPosition(file, start);
  while (node.end < end && node.parent) {
    node = node.parent;
  }

  if (
    node.end === end &&
    node.parent &&
    isTaggedTemplateExpression(node.parent) &&
    node.parent.tag === node
  ) {
    return node.parent.tag;
  }

  return;
}

/** Package metadata is cached by the captured program. A path alone can be a copied declaration. */
async function installation(context: ExportContext, fileName: string) {
  const {program} = context;
  const file = fileName.replaceAll('\\', '/');
  const match =
    /^(.*\/node_modules\/(lit-html|@lit\/reactive-element))\/(?:development\/)?(.+?)(?:\.d\.ts|\.js)$/.exec(
      file
    );
  if (!match) {
    return;
  }

  const [, directory, packageName, path] = match;
  const metadata = await program.getSourceFileMetadata(fileName);
  if (metadata?.packageJsonDirectory.replaceAll('\\', '/') !== directory) {
    return;
  }

  const module = packageName + '/' + path;
  const names = context.resolvedPackageNames?.(fileName);
  const owner = names?.[0] ?? (await resolvedOwner(program, directory));
  if (
    (names && names.length > 1) ||
    (owner !== undefined && owner !== packageName)
  ) {
    return;
  }
  return {module, directory, packageName, verified: !!(names && owner)};
}

async function litModule(
  context: ExportContext,
  fileName: string,
  reference: Expression | TaggedTemplateRecord
) {
  const pkg = await installation(context, fileName);
  if (!pkg) return;
  const {program} = context;
  const {module, directory, packageName, verified} = pkg;
  if (
    verified &&
    'snapshotId' in reference &&
    isIdentifierText(reference.tag.text)
  ) {
    return module;
  }

  const expression =
    'snapshotId' in reference
      ? await tagReference(program, reference)
      : reference;
  if (!expression) return;
  const {checker} = program.getProject();
  const origin = isPropertyAccessExpression(expression)
    ? await namespaceImport(checker, expression.expression)
    : isIdentifier(expression)
      ? expression
      : undefined;
  if (!origin) return;
  if (verified) {
    return module;
  }

  const request = isIdentifier(origin)
    ? await importSpecifier(checker, await checker.getSymbolAtLocation(origin))
    : origin;
  if (
    request &&
    (await matchesOwner(program, request, directory, packageName))
  ) {
    return module;
  }
  return;
}

export async function canonicalLanguage(
  context: ExportContext,
  record: TaggedTemplateRecord
): Promise<TemplateLanguage | undefined> {
  const declaration = record.tag.declaration;
  const name = declaration?.exportName;
  if (!declaration || (name !== 'html' && name !== 'css' && name !== 'svg')) {
    return;
  }

  const module = await litModule(context, declaration.fileName, record);
  if (name === 'css') {
    return module === '@lit/reactive-element/css-tag' ? 'css' : undefined;
  }
  return markupLanguage(module, name);
}

function markupLanguage(module: string | undefined, name: 'html' | 'svg') {
  if (module === 'lit-html/static') {
    return name === 'html' ? 'static-html' : 'static-svg';
  }
  return module === 'lit-html/lit-html' || module === 'lit-html/index'
    ? name
    : undefined;
}

/** A configured language does not prove that a wrapper stays inside Lit. */
export async function canonicalMarkupTag(
  checks: BindingContext,
  tag: Expression
) {
  const origin = await identity(
    checks.checker,
    tag,
    (s) => s.name === 'html' || s.name === 'svg'
  );
  const name = origin?.symbol.name;
  return (
    !!origin &&
    (name === 'html' || name === 'svg') &&
    !!markupLanguage(await litModule(checks, origin.file, tag), name)
  );
}

export async function isStaticLiteral(
  checks: BindingContext,
  record: TaggedTemplateRecord
) {
  const declaration = record.tag.declaration;
  return (
    declaration?.exportName === 'literal' &&
    (await litModule(checks, declaration.fileName, record)) ===
      'lit-html/static'
  );
}

/** A nested namespace can declare a different symbol with the same name. */
export async function exportedSentinel(checks: BindingContext, symbol: Symbol) {
  if (symbol.name !== 'nothing' && symbol.name !== 'noChange') return false;
  const file = (await symbol.valueDeclaration?.resolve())?.getSourceFile()
    .fileName;
  const pkg = file && (await installation(checks, file));
  if (
    !pkg ||
    (pkg.module !== 'lit-html/lit-html' && pkg.module !== 'lit-html/index')
  )
    return false;
  const {checker} = checks;
  let entry: string = file;
  if (pkg.module === 'lit-html/index') {
    const primary = file.replace(/index\.d\.ts$/, 'lit-html.d.ts');
    if (await checks.program.getSourceFileMetadata(primary)) entry = primary;
  }
  const owner = await checker.getSymbolOfSourceFile(entry);
  if (!owner) return false;
  const member = await valueExport(checker, owner, symbol.name);
  if (!member) return false;
  const target =
    member.flags & SymbolFlags.Alias
      ? await checker.getAliasedSymbol(member)
      : member;
  return target.id === symbol.id;
}

// Unlike the export table, the module value type excludes type-only stars.
async function valueExport(checker: Checker, owner: Symbol, name: string) {
  return checker.getPropertyOfType(await checker.getTypeOfSymbol(owner), name);
}

// Resolving an alias first would lose both the import phase and the name
// used in the intermediate module.
async function carriesValue(checker: Checker, binding: Symbol) {
  if (!(binding.flags & SymbolFlags.Alias)) return true;
  const alias = await binding.declarations[0]?.resolve();
  if (!alias || isTypeOnlyImportOrExportDeclaration(alias)) return false;
  if (!isImportSpecifier(alias) && !isImportClause(alias)) return true;
  const request = isImportSpecifier(alias)
    ? alias.parent.parent.parent
    : alias.parent;
  if (!isImportDeclaration(request)) return false;
  const name = isImportSpecifier(alias)
    ? (alias.propertyName ?? alias.name).text
    : 'default';
  const owner = await checker.getSymbolAtLocation(request.moduleSpecifier);
  return !!owner && !!(await valueExport(checker, owner, name));
}

async function sentinelBinding(checker: Checker, expression: Expression) {
  const node = unwrap(expression);
  if (isIdentifier(node)) return checker.getSymbolAtLocation(node);
  if (
    (isPropertyAccessExpression(node) ||
      (isElementAccessExpression(node) &&
        isStringLiteralLikeNode(node.argumentExpression))) &&
    (await namespaceImport(checker, node.expression, 'value'))
  ) {
    return checker.getSymbolAtLocation(
      isPropertyAccessExpression(node) ? node.name : node.argumentExpression
    );
  }
  return undefined;
}

async function resolveSentinel(checks: BindingContext, binding: Symbol) {
  const {checker} = checks;
  const seen = new Set<Symbol['id']>();
  while (true) {
    const value =
      binding.flags & SymbolFlags.Alias
        ? await checker.getAliasedSymbol(binding)
        : binding;
    const [imported, exported] = await settleAll([
      carriesValue(checker, binding),
      exportedSentinel(checks, value),
    ]);
    if (!imported) return;
    if (exported) return value.id;
    const declaration = await value.valueDeclaration?.resolve();
    if (!declaration) return;
    const initializer = await immutableAlias(checker, value, declaration, seen);
    if (!initializer) return;
    const next = await sentinelBinding(checker, initializer);
    if (!next) return;
    binding = next;
  }
}

// Check each receiver before sharing the proof for its original binding.
const sentinelBindings = new WeakMap<
  BindingContext,
  Map<Symbol['id'], Promise<Symbol['id'] | undefined>>
>();

export async function sentinelReference(
  checks: BindingContext,
  expression: Expression,
  sentinel: Symbol
) {
  const binding = await sentinelBinding(checks.checker, expression);
  if (!binding) return false;
  let entries = sentinelBindings.get(checks);
  if (!entries) {
    entries = new Map();
    sentinelBindings.set(checks, entries);
  }
  let pending = entries.get(binding.id);
  if (!pending) {
    pending = resolveSentinel(checks, binding);
    entries.set(binding.id, pending);
  }
  return (await pending) === sentinel.id;
}

function directiveCandidate(symbol: Symbol) {
  const possible = (file: string) =>
    file.endsWith('.d.ts') &&
    file.replaceAll('\\', '/').includes('/directives/');
  return (
    (symbol.valueDeclaration && possible(symbol.valueDeclaration.path)) ||
    symbol.declarations.some((declaration) => possible(declaration.path))
  );
}

export async function directiveExport(
  checks: BindingContext,
  call: CallExpression
) {
  const origin = await identity(
    checks.checker,
    call.expression,
    directiveCandidate
  );
  if (
    !origin?.file.endsWith('.d.ts') ||
    !origin.file.includes('/directives/')
  ) {
    return;
  }

  const module = await litModule(checks, origin.file, call.expression);
  const name = origin.symbol.name;
  const file =
    name === 'unsafeMathML'
      ? 'unsafe-mathml'
      : name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  return module === 'lit-html/directives/' + file ? origin.symbol : undefined;
}

export async function isHtmlExport(
  checks: BindingContext,
  tag: Expression,
  file: string
) {
  const module = await litModule(checks, file, tag);
  return module === 'lit-html/lit-html' || module === 'lit-html/static';
}

export async function retainedOr(
  checks: BindingContext,
  symbol: Symbol,
  result: Type,
  value: Type
) {
  if (!result.isUnionType()) return false;
  const parts = await result.getTypes();
  if (parts.length !== 2 || !parts.some((part) => part.id === value.id))
    return false;
  const retained = parts.find((part) => part.flags & TypeFlags.UniqueESSymbol);
  const sentinel = await retained?.getSymbol();
  return (
    sentinel?.name === 'noChange' &&
    sentinel.valueDeclaration?.path ===
      symbol.valueDeclaration?.path.replace(
        /directives\/[^/]+$/,
        'lit-html.d.ts'
      ) &&
    exportedSentinel(checks, sentinel)
  );
}

/** Keep the imported name as well as the resolved binding. Sibling exports
 * of a facade can have entirely different identities. */
export async function namedValueImport(symbol: Symbol | undefined) {
  if (
    !symbol ||
    !(symbol.flags & SymbolFlags.Alias) ||
    symbol.declarations.length !== 1
  ) {
    return;
  }
  const alias = await symbol.declarations[0].resolve();
  if (
    !alias ||
    !isImportSpecifier(alias) ||
    alias.isTypeOnly ||
    !isImportClause(alias.parent.parent) ||
    alias.parent.parent.phaseModifier
  ) {
    return;
  }
  const request = alias.parent.parent.parent;
  if (
    !isImportDeclaration(request) ||
    !isStringLiteralLikeNode(request.moduleSpecifier) ||
    request.attributes
  ) {
    return;
  }
  return {
    name: (alias.propertyName ?? alias.name).text,
    specifier: request.moduleSpecifier,
  };
}

/** Only a public Lit module can establish the runtime value of an import
 * from the paired JavaScript. An application facade can forward its type
 * while substituting a different implementation. */
export async function litValueModule(
  checks: BindingContext,
  request: StringLiteralLikeNode
) {
  const pkg = request.text.split('/')[0];
  if (pkg !== 'lit' && pkg !== 'lit-html') {
    return;
  }

  const module = await checks.checker.getSymbolAtLocation(request);
  const declaration = await module?.valueDeclaration?.resolve();
  if (
    !declaration ||
    !isSourceFile(declaration) ||
    module?.declarations.length !== 1
  ) {
    return;
  }

  const names = checks.resolvedPackageNames(declaration.fileName);
  return names.length === 1 && names[0] === pkg ? module : undefined;
}

/** Verify the module that the declaration and its implementation both import.
 * The wrapper's own module may be missing, so do not use it as an anchor. */
export async function directiveFacade(
  checks: BindingContext,
  parent: Identifier,
  runtime: {base: string; module: string}
) {
  const {checker} = checks;
  const imported = await namedValueImport(
    await checker.getSymbolAtLocation(parent)
  );
  if (
    imported?.name !== runtime.base ||
    imported.specifier.text !== runtime.module
  ) {
    return;
  }

  const origin = await identity(checker, parent);
  if (!origin || origin.symbol.name !== runtime.base) {
    return;
  }

  const pkg = await installation(checks, origin.file);
  const expected =
    runtime.base === 'AsyncDirective' ? 'async-directive' : 'directive';
  if (!pkg?.verified || pkg.module !== 'lit-html/' + expected) {
    return;
  }

  const facade = await litValueModule(checks, imported.specifier);
  if (!facade) {
    return;
  }

  const dir = checks.program.getCanonicalFileName(
    origin.file.slice(0, origin.file.lastIndexOf('/') + 1)
  );
  const exports = await checker.getExportsOfModule(facade);
  let wrapper: Symbol['id'] | undefined;
  for (const name of ['directive', 'DirectiveResult', 'PartType']) {
    const item = exports.find((member) => member.name === name);
    if (!item) {
      return;
    }

    const original =
      item.flags & SymbolFlags.Alias
        ? await checker.getAliasedSymbol(item)
        : item;
    if (
      original.name !== name ||
      (name !== 'DirectiveResult' && !original.valueDeclaration) ||
      !original.declarations.length ||
      original.declarations.some(
        (declaration) => declaration.path !== dir + 'directive.d.ts'
      )
    ) {
      return;
    }
    if (name === 'DirectiveResult') {
      wrapper = original.id;
    }
  }

  return {wrapper, sentinels: dir + 'lit-html.d.ts'};
}
