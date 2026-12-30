import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {TaggedTemplateRecord} from '@ts7-lit-analyzer/cem-analyzer';
import {
  getTokenAtPosition,
  isAwaitExpression,
  isCallExpression,
  isIdentifier,
  isIdentifierText,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSourceFile,
  isStringLiteralLikeNode,
  isTaggedTemplateExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
  NodeFlags,
  SyntaxKind,
  type CallExpression,
  type Expression,
} from 'typescript/ast';
import type {Checker, Program, Symbol} from 'typescript/async';
import type {TemplateLanguage} from '../language.js';
import type {BindingContext} from '../binding-context.js';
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

/** Member symbols alone also match objects typed as typeof import(...). */
async function namespaceImport(checker: Checker, expression: Expression) {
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
    if (!origin) return;
    const {declaration, symbol} = origin;
    if (isSourceFile(declaration)) {
      if (isIdentifier(node)) {
        return node;
      }
      expression = node.expression;
      continue;
    }
    if (
      !isIdentifier(node) ||
      !isVariableDeclaration(declaration) ||
      !isVariableDeclarationList(declaration.parent) ||
      !(declaration.parent.flags & NodeFlags.Const) ||
      !declaration.initializer ||
      seen.has(symbol.id)
    ) {
      return;
    }
    // A type annotation can substitute a structurally compatible module.
    if (declaration.type) {
      const declared = await checker.getTypeOfSymbol(symbol);
      const value = await checker.getTypeAtLocation(declaration.initializer);
      if (declared.id !== value.id) return;
    }
    seen.add(symbol.id);
    expression = declaration.initializer;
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
async function litModule(
  context: ExportContext,
  fileName: string,
  reference: Expression | TaggedTemplateRecord
) {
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
  if (
    names &&
    owner &&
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
  if (names && owner) {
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
  if (module === 'lit-html/static') {
    return name === 'html' ? 'static-html' : 'static-svg';
  }
  return module === 'lit-html/lit-html' || module === 'lit-html/index'
    ? name
    : undefined;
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

export async function directiveExport(
  checks: BindingContext,
  call: CallExpression
) {
  const origin = await identity(checks.checker, call.expression);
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
