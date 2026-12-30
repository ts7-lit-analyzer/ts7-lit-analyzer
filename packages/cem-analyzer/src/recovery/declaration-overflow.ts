import {basename, dirname} from 'node:path';
import {lookup} from '../graph/lookup.js';
import {
  getImplementationFileName,
  type ModuleGraph,
  type ModuleDependency,
} from '../graph/module-graph.js';

function importKey(file: string, edge: ModuleDependency) {
  return JSON.stringify([file, edge.moduleSpecifier, edge.resolutionMode]);
}

export const declarationLimit = 512;

export function affectedRoot(roots: ReadonlySet<string>, file: string) {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    if (roots.has(folder)) return folder;
    if (basename(folder) === 'node_modules' || dirname(folder) === folder)
      return;
  }
}

// Beyond the revision budget keep only bounded reasons to distrust reuse.
// A package name or path can veto reuse, never prove a registration or type.
export class DeclarationOverflow {
  private readonly roots = new Set<string>();
  private readonly imports = new Set<string>();
  private saturated = false;

  get active() {
    return this.saturated || !!this.roots.size || !!this.imports.size;
  }

  private add(target: Set<string>, key: string) {
    if (target.has(key)) return;
    if (this.roots.size + this.imports.size >= declarationLimit)
      this.saturated = true;
    else target.add(key);
  }

  watch(root: string) {
    this.add(this.roots, root);
  }

  inherit(previous: DeclarationOverflow) {
    this.saturated ||= previous.saturated;
    for (const root of previous.roots) this.watch(root);
    for (const name of previous.imports) this.add(this.imports, name);
  }

  // Restoring an unresolved import may revive the old declaration. Remember
  // only the exact importing file, specifier and resolution mode.
  retain(
    previous: DeclarationOverflow,
    before: ModuleGraph,
    after: ModuleGraph
  ) {
    if (!previous.active) return;
    if (previous.saturated) {
      // Exact identities no longer fit. Only a fresh graph without possible
      // installed inputs can retire that broader fallback.
      this.saturated ||=
        after.unresolvedModules.length > 0 ||
        after.modules.some(
          (m) =>
            getImplementationFileName(m.fileName) ||
            m.dependencies.some(
              (e) => e.externalLibrary || e.resolutionInputs?.length
            )
        );
      return;
    }
    for (const module of after.modules) {
      const root = affectedRoot(previous.roots, module.fileName);
      if (root) this.watch(root);
      if (!previous.imports.size && !after.unresolvedModules.length) continue;
      for (const edge of module.dependencies) {
        const unresolved = !edge.resolvedFileName && !edge.ambient;
        if (!unresolved && !previous.imports.size) continue;
        const key = importKey(module.fileName, edge);
        if (
          previous.imports.has(key) ||
          (unresolved &&
            lookup(before)
              .modules.get(module.fileName)
              ?.dependencies.some(
                (prior) =>
                  prior.resolvedFileName &&
                  prior.moduleSpecifier === edge.moduleSpecifier &&
                  prior.resolutionMode === edge.resolutionMode &&
                  affectedRoot(previous.roots, prior.resolvedFileName)
              ))
        )
          this.add(this.imports, key);
      }
    }
  }
}
