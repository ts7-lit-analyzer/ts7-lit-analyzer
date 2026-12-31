import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {
  isImportDeclaration,
  isExportDeclaration,
  isNamedImports,
  isNamedExports,
  isStringLiteralLikeNode,
  isCallExpression,
  SyntaxKind,
  type SourceFile,
  type Node,
} from 'typescript/ast';
import type {DependencyCatalog} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {BindingContext} from '../binding-context.js';

interface RouteTarget {
  provider: string;
  root: string;
}

function relevant(target: RouteTarget | undefined, request: string) {
  return (
    !target ||
    request === target.provider ||
    request.startsWith(target.provider + '/') ||
    request.startsWith(target.root + '/')
  );
}

function uncertain(
  node: Node,
  target: RouteTarget | undefined,
  argumentsToCheck: Node[]
): boolean {
  if (
    isCallExpression(node) &&
    (node.expression.kind === SyntaxKind.ImportKeyword ||
      node.expression.getText() === 'require')
  ) {
    if (!target) return true;
    const argument = node.arguments[0];
    if (argument) {
      if (!isStringLiteralLikeNode(argument)) argumentsToCheck.push(argument);
      else if (relevant(target, argument.text)) return true;
    }
  }
  return !!node.forEachChild(
    (child) => uncertain(child, target, argumentsToCheck) || undefined
  );
}

async function mayLoadProvider(
  checks: BindingContext,
  target: RouteTarget,
  nodes: Node[]
) {
  const types = await checks.checker.getTypeAtLocation(nodes);
  checks.assertCurrent();
  for (const type of types) {
    const choices = type.isUnionType() ? await type.getTypes() : [type];
    if (
      choices.some(
        (choice) =>
          choice.isStringLiteralType() && relevant(target, choice.value)
      )
    )
      return true;
  }
  return false;
}

export async function reachability(
  checks: BindingContext,
  source: SourceFile,
  dependencies?: DependencyCatalog,
  target?: RouteTarget
) {
  const visited = new Set<string>();
  const pending = [source];
  const argumentsToCheck: Node[] = [];
  let incomplete = false;

  for (const file of pending) {
    if (visited.has(file.fileName)) {
      continue;
    }

    visited.add(file.fileName);
    if (!incomplete && uncertain(file, target, argumentsToCheck)) {
      incomplete = true;
    }

    for (const statement of file.statements) {
      if (!isImportDeclaration(statement) && !isExportDeclaration(statement)) {
        continue;
      }

      if (isImportDeclaration(statement)) {
        const clause = statement.importClause;
        const named = clause?.namedBindings;
        if (
          clause?.phaseModifier === SyntaxKind.TypeKeyword ||
          (!clause?.name &&
            named &&
            isNamedImports(named) &&
            named.elements.length &&
            named.elements.every((item) => item.isTypeOnly))
        ) {
          continue;
        }
      } else if (
        statement.isTypeOnly ||
        (statement.exportClause &&
          isNamedExports(statement.exportClause) &&
          statement.exportClause.elements.length &&
          statement.exportClause.elements.every((item) => item.isTypeOnly))
      ) {
        continue;
      }

      const specifier = statement.moduleSpecifier;
      if (!specifier || !isStringLiteralLikeNode(specifier)) {
        continue;
      }

      const resolved =
        await checks.program.getResolvedModuleFromModuleSpecifier(
          specifier,
          file.fileName
        );

      if (!resolved) {
        if (relevant(target, specifier.text)) incomplete = true;
        continue;
      }

      const name = resolved.resolvedFileName;
      // A component used inside another installed package is not a consumer
      // import from the owner. Diagnostics and map inference have no target
      // and still check the full graph.
      if (
        target &&
        !relevant(target, specifier.text) &&
        !relevant(target, name) &&
        (resolved.isExternalLibraryImport ||
          dependencies?.entries.has(specifier.text))
      )
        continue;
      if (visited.has(name)) {
        continue;
      }

      if (/\.d\.[cm]?ts$/.test(name)) {
        if (!/^lit(?:-html)?(?:\/|$)/.test(specifier.text)) {
          const entry = dependencies?.entries.get(specifier.text);
          if (
            entry &&
            (entry.declaration === name || entry.types.modules.has(name))
          ) {
            for (const path of entry.graph.modules.keys()) visited.add(path);
            if (
              entry.graph.incomplete &&
              (!target ||
                (entry.graph.localIncomplete &&
                  relevant(target, specifier.text)) ||
                Array.from(entry.graph.external).some((edge) =>
                  relevant(target, edge)
                ))
            )
              incomplete = true;
          } else if (
            relevant(target, specifier.text) ||
            relevant(target, name)
          ) {
            incomplete = true;
          }
        }

        continue;
      }

      const next = await readProgramSource(checks.program, name);
      if (next) {
        pending.push(next);
      } else if (relevant(target, specifier.text) || relevant(target, name)) {
        incomplete = true;
      }
    }
  }

  // Only a selected package route needs type evidence. A wide string alone
  // cannot identify the provider, so generic loaders keep their suggestions.
  if (!incomplete && target && argumentsToCheck.length) {
    incomplete = await mayLoadProvider(checks, target, argumentsToCheck);
    checks.assertCurrent();
  }
  return {visited, incomplete};
}
