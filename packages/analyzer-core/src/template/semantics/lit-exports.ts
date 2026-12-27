import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';
import type {TaggedTemplateRecord} from '@ts7-lit-analyzer/cem-analyzer-ts7';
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
async function namespaceReceiver(checker: Checker, expression: Expression) {
  const seen = new Set<Symbol['id']>();
  while (true) {
    const node = unwrap(expression);
    if (isAwaitExpression(node)) {
      const call = unwrap(node.expression);
      if (
        !isCallExpression(call) ||
        call.expression.kind !== SyntaxKind.ImportKeyword
      ) {
        return false;
      }
      const specifier = call.arguments[0];
      if (!specifier || !isStringLiteralLikeNode(specifier)) return false;
      const module = await identity(checker, specifier);
      return !!module && isSourceFile(module.declaration);
    }

    if (!isIdentifier(node) && !isPropertyAccessExpression(node)) return false;
    const origin = await identity(checker, node);
    if (!origin) return false;
    const {declaration, symbol} = origin;
    if (isSourceFile(declaration)) {
      if (isIdentifier(node)) return true;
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
      return false;
    }
    // A type annotation can substitute a structurally compatible module.
    if (declaration.type) {
      const declared = await checker.getTypeOfSymbol(symbol);
      const value = await checker.getTypeAtLocation(declaration.initializer);
      if (declared.id !== value.id) return false;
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
  program: Program,
  fileName: string,
  reference: Expression | TaggedTemplateRecord
) {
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
  if ('snapshotId' in reference && isIdentifierText(reference.tag.text)) {
    return module;
  }

  const expression =
    'snapshotId' in reference
      ? await tagReference(program, reference)
      : reference;
  if (!expression) return;
  if (isIdentifier(expression)) return module;
  if (
    isPropertyAccessExpression(expression) &&
    (await namespaceReceiver(
      program.getProject().checker,
      expression.expression
    ))
  ) {
    return module;
  }
  return;
}

export async function canonicalLanguage(
  program: Program,
  record: TaggedTemplateRecord
): Promise<TemplateLanguage | undefined> {
  const declaration = record.tag.declaration;
  const name = declaration?.exportName;
  if (!declaration || (name !== 'html' && name !== 'css' && name !== 'svg')) {
    return;
  }

  const module = await litModule(program, declaration.fileName, record);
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
  program: Program,
  record: TaggedTemplateRecord
) {
  const declaration = record.tag.declaration;
  return (
    declaration?.exportName === 'literal' &&
    (await litModule(program, declaration.fileName, record)) ===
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

  const module = await litModule(checks.program, origin.file, call.expression);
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
  const module = await litModule(checks.program, file, tag);
  return module === 'lit-html/lit-html' || module === 'lit-html/static';
}
