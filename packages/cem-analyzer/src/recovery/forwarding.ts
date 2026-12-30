import {
  isExportAssignment,
  isExportDeclaration,
  isIdentifier,
  isImportDeclaration,
  isNamedExports,
  isNamedImports,
  isStringLiteralLikeNode,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
  SyntaxKind,
  NodeFlags,
} from 'typescript/ast';
import {
  exportedClass,
  valueExport,
  type ModuleSyntax,
  type Reference,
} from './syntax.js';

/** The ordinary export tables discard type-only stars and local alias spelling.
 * Check both original statements before using a named export as star evidence. */
export function singleStar(info: ModuleSyntax | undefined) {
  if (
    !info ||
    info.file.statements.length !== 1 ||
    info.file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError
  )
    return;
  const [star] = info.file.statements;
  if (
    !isExportDeclaration(star) ||
    star.exportClause ||
    star.isTypeOnly ||
    star.attributes ||
    !star.moduleSpecifier ||
    !isStringLiteralLikeNode(star.moduleSpecifier)
  )
    return;
  const {text: from, pos: position} = star.moduleSpecifier;
  if (/^\.\.?\//.test(from)) return {from, position};
  return;
}

export function forwardedName(info: ModuleSyntax, from: string) {
  if (info.file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError) return;
  const statements = info.file.statements;
  const exported = statements.at(-1);
  if (
    !exported ||
    !isExportDeclaration(exported) ||
    exported.isTypeOnly ||
    exported.attributes ||
    !exported.exportClause ||
    !isNamedExports(exported.exportClause) ||
    exported.exportClause.elements.length !== 1
  )
    return;
  const [item] = exported.exportClause.elements;
  if (item.isTypeOnly || item.propertyName || !isIdentifier(item.name)) return;
  const name = item.name.text;
  const target = valueExport(info, name);
  if (name === 'default' || target?.name !== name || target.from !== from)
    return;
  if (exported.moduleSpecifier)
    return statements.length === 1 ? name : undefined;
  if (statements.length !== 2) return;
  const [input] = statements;
  if (!isImportDeclaration(input) || input.attributes) return;
  const clause = input.importClause;
  const names = clause?.namedBindings;
  if (
    !clause ||
    clause.name ||
    clause.phaseModifier ||
    !names ||
    !isNamedImports(names) ||
    names.elements.length !== 1
  )
    return;
  const [binding] = names.elements;
  if (
    !binding.isTypeOnly &&
    !binding.propertyName &&
    binding.name.text === name
  )
    return name;
  return;
}

/** The syntax index only records selected value declarations. For example,
 * an anonymous default class must also count as a second exported value. */
export function ownsForwardedClass(
  info: ModuleSyntax | undefined,
  name: string
): info is ModuleSyntax {
  if (
    !info ||
    info.file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError ||
    exportedClass(info, name) !== name
  )
    return false;
  const owner = info.classes.get(name);
  if (!owner?.heritageClauses?.length) return false;
  for (const statement of info.file.statements) {
    if (isExportAssignment(statement)) return false;
    if (isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      if (!clause || !isNamedExports(clause)) return false;
      if (
        !statement.isTypeOnly &&
        clause.elements.some(
          (item) =>
            !item.isTypeOnly &&
            (item.propertyName ||
              item.name.text !== name ||
              statement.moduleSpecifier)
        )
      )
        return false;
    } else if (
      statement !== owner &&
      !isInterfaceDeclaration(statement) &&
      !isTypeAliasDeclaration(statement) &&
      statement.getModifiers()?.some((m) => m.kind === SyntaxKind.ExportKeyword)
    ) {
      if (!isVariableStatement(statement) || !info.setup.has(name))
        return false;
      const vars = statement.declarationList.declarations;
      if (
        vars.length !== 1 ||
        !isIdentifier(vars[0].name) ||
        vars[0].name.text !== name
      )
        return false;
    }
  }
  return true;
}

/** A matching specifier alone is insufficient for a side-effect or star hop. */
export function plainEdge(
  info: ModuleSyntax,
  from: string,
  kind: 'star' | 'effect'
) {
  return info.file.statements.some((statement) => {
    if (isExportDeclaration(statement)) {
      if (kind !== 'star' || statement.isTypeOnly || statement.exportClause)
        return false;
    } else if (
      kind !== 'effect' ||
      !isImportDeclaration(statement) ||
      statement.importClause
    )
      return false;
    const source = statement.moduleSpecifier;
    return (
      !statement.attributes &&
      !!source &&
      isStringLiteralLikeNode(source) &&
      source.text === from
    );
  });
}

/** Only an unambiguous binding to the same external base qualifies.
 * Relative and local bases can require additional routes of their own. */
export function sameImportedParent(
  dts: ModuleSyntax,
  js: ModuleSyntax,
  declared: string,
  runtime: string | undefined
) {
  if (!runtime || dts.unsafe.has(declared) || js.unsafe.has(runtime))
    return false;
  const parent = dts.imports.get(declared);
  const actual = js.imports.get(runtime);
  return (
    !!parent &&
    !parent.from.startsWith('.') &&
    parent.name === actual?.name &&
    parent.from === actual.from &&
    !actual.typeOnly &&
    plainReference(dts, parent) &&
    plainReference(js, actual)
  );
}

export function plainReference(
  info: ModuleSyntax | undefined,
  ref: Reference | undefined
) {
  if (!info || !ref?.from || ref.position === undefined) return false;
  return info.file.statements.some(
    (statement) =>
      (isExportDeclaration(statement) || isImportDeclaration(statement)) &&
      statement.moduleSpecifier?.pos === ref.position &&
      !statement.attributes
  );
}
