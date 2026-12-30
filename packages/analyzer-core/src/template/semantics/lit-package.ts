import {
  countWork,
  readProgramSource,
} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {Checker, Program, Symbol} from 'typescript/async';
import {
  isExportAssignment,
  isExportDeclaration,
  isIdentifier,
  isPropertyAccessExpression,
  isQualifiedName,
  isExternalModuleReference,
  isImportDeclaration,
  isImportEqualsDeclaration,
  isNamedExports,
  isNamedImports,
  type SourceFile,
  SyntaxKind,
  isSourceFile,
  isStringLiteralLikeNode,
  type Node,
  type StringLiteralLikeNode,
} from 'typescript/ast';

/** The checker has identified the value. Keep the import edge before alias resolution. */
export async function importSpecifier(
  checker: Checker,
  symbol: Symbol | undefined
) {
  let node: Node | undefined = await symbol?.declarations[0]?.resolve();
  const seen = new Set<Node>();
  while (node && !isSourceFile(node) && !seen.has(node)) {
    seen.add(node);
    if (isImportDeclaration(node)) {
      return isStringLiteralLikeNode(node.moduleSpecifier)
        ? node.moduleSpecifier
        : undefined;
    }
    if (isImportEqualsDeclaration(node)) {
      let ref = node.moduleReference;
      if (isExternalModuleReference(ref)) {
        return isStringLiteralLikeNode(ref.expression)
          ? ref.expression
          : undefined;
      }
      while (isQualifiedName(ref)) {
        ref = ref.left;
      }
      const root = await checker.getSymbolAtLocation(ref);
      node = await root?.declarations[0]?.resolve();
      continue;
    }
    node = node.parent;
  }
  return;
}

function canonical(program: Program, file: string) {
  return program.getCanonicalFileName(file.replaceAll('\\', '/'));
}

const owners = new WeakMap<Program, Map<string, Promise<string | undefined>>>();

/** Only an included manifest is readable as a source of this exact program. */
export function resolvedOwner(program: Program, directory: string) {
  let names = owners.get(program);
  if (!names) {
    names = new Map();
    owners.set(program, names);
  }

  const key = canonical(program, directory);
  let name = names.get(key);
  if (!name) {
    name = manifestName(program, directory);
    names.set(key, name);
  }
  return name;
}

async function manifestName(program: Program, directory: string) {
  const file = await readProgramSource(program, directory + '/package.json');
  if (file) {
    try {
      const manifest: unknown = JSON.parse(file.text);
      if (
        typeof manifest === 'object' &&
        manifest &&
        'name' in manifest &&
        typeof manifest.name === 'string'
      ) {
        return manifest.name;
      }
    } catch {
      // An unreadable manifest cannot supply a package ID.
    }
  }
  return;
}

/** Collect local re-exports syntactically, without a checker request per export. */
async function forwardedModules(source: SourceFile, checker: Checker) {
  const locals = new Set<string>();
  const edges = new Set<StringLiteralLikeNode>();
  for (const statement of source.statements) {
    if (
      isImportEqualsDeclaration(statement) &&
      statement.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword)
    ) {
      locals.add(statement.name.text);
    }
    if (isExportAssignment(statement)) {
      let value = statement.expression;
      while (isPropertyAccessExpression(value)) value = value.expression;
      if (isIdentifier(value)) locals.add(value.text);
    }
    if (!isExportDeclaration(statement) || statement.isTypeOnly) continue;
    const {moduleSpecifier, exportClause} = statement;
    if (moduleSpecifier && isStringLiteralLikeNode(moduleSpecifier)) {
      edges.add(moduleSpecifier);
    } else if (exportClause && isNamedExports(exportClause)) {
      for (const item of exportClause.elements) {
        if (!item.isTypeOnly) locals.add((item.propertyName ?? item.name).text);
      }
    }
  }
  if (!locals.size) return edges;
  for (const statement of source.statements) {
    if (
      isImportEqualsDeclaration(statement) &&
      locals.has(statement.name.text)
    ) {
      const edge = await importSpecifier(
        checker,
        await checker.getSymbolAtLocation(statement.name)
      );
      if (edge) edges.add(edge);
    }
    if (!isImportDeclaration(statement)) continue;
    const {importClause, moduleSpecifier} = statement;
    if (
      !importClause ||
      importClause.phaseModifier === SyntaxKind.TypeKeyword ||
      !isStringLiteralLikeNode(moduleSpecifier)
    )
      continue;
    const bindings = importClause.namedBindings;
    if (
      (importClause.name && locals.has(importClause.name.text)) ||
      (bindings &&
        (isNamedImports(bindings)
          ? bindings.elements.some(
              (item) => !item.isTypeOnly && locals.has(item.name.text)
            )
          : locals.has(bindings.name.text)))
    )
      edges.add(moduleSpecifier);
  }
  return edges;
}

/** A barrel's package ID only describes the target if both share a manifest. */
export async function matchesOwner(
  program: Program,
  request: StringLiteralLikeNode,
  directory: string,
  expected: string
) {
  const root = canonical(program, directory);
  const pending = [request];
  const visited = new Set<string>();
  let reachedOwner = false;
  for (const specifier of pending) {
    countWork('resolutionChecks');
    const resolved = await program.getResolvedModuleFromModuleSpecifier(
      specifier,
      specifier.getSourceFile().fileName
    );
    if (!resolved) {
      continue;
    }

    const file = resolved.resolvedFileName;
    const path = canonical(program, file);
    if (path.startsWith(root + '/')) {
      const metadata = await program.getSourceFileMetadata(file);
      if (
        metadata &&
        canonical(program, metadata.packageJsonDirectory) === root
      ) {
        const name = resolved.packageId?.name;
        // Even a matching route cannot override a conflict on another route.
        if (name && name !== expected) return false;
        // A versionless installation can omit its ID. This evidence is local
        // to the current import and never approves the whole installation.
        reachedOwner = true;
        continue;
      }
    }

    if (visited.has(path)) {
      continue;
    }

    visited.add(path);
    const source = await readProgramSource(program, file);
    if (!source) {
      continue;
    }

    pending.push(
      ...(await forwardedModules(source, program.getProject().checker))
    );
  }

  return reachedOwner;
}
