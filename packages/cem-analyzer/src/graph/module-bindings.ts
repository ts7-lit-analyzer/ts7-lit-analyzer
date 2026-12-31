import {
  isNamedExports,
  isStringLiteralLikeNode,
  SyntaxKind,
  type ExportDeclaration,
  type ImportClause,
  type ImportSpecifier,
} from 'typescript/ast';

export interface Reference {
  name: string;
  from?: string;
  position?: number;
  typeOnly?: boolean;
}
export interface NamedImport extends Reference {
  from: string;
  position: number;
}

export function namedImport(
  item: ImportSpecifier,
  clause: ImportClause,
  from: string,
  position: number
): NamedImport {
  return {
    from,
    position,
    name: (item.propertyName ?? item.name).text,
    typeOnly:
      clause.phaseModifier === SyntaxKind.TypeKeyword || item.isTypeOnly,
  };
}

export function recordExports(
  statement: ExportDeclaration,
  add: (name: string, ref: Reference) => void
) {
  const source = statement.moduleSpecifier;
  const from =
    source && isStringLiteralLikeNode(source) ? source.text : undefined;
  const clause = statement.exportClause;
  if (!clause && from)
    return {from, position: source!.pos, typeOnly: statement.isTypeOnly};
  if (clause && isNamedExports(clause)) {
    for (const item of clause.elements)
      add(item.name.text, {
        name: (item.propertyName ?? item.name).text,
        ...(from ? {from, position: source!.pos} : {}),
        typeOnly: statement.isTypeOnly || item.isTypeOnly,
      });
  }
  return;
}

// Link after collecting imports so an export can precede its local binding.
export function linkExports(
  imports: ReadonlyMap<string, NamedImport>,
  exports: Map<string, Reference>,
  unsafe: Set<string>
) {
  for (const [key, ref] of exports) {
    const imported = imports.get(ref.name);
    if (!ref.from && imported) {
      if (unsafe.has(ref.name)) unsafe.add(key);
      exports.set(key, ref.typeOnly ? {...imported, typeOnly: true} : imported);
    }
  }
}
