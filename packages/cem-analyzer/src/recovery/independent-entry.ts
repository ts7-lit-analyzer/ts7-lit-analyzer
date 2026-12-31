import {dirname} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {lookup} from '../graph/lookup.js';
import type {ModuleGraph, ModuleDependency} from '../graph/module-graph.js';
import {inside} from './installed-paths.js';

/** Symmetric proof for introducing or withdrawing one installed entry.
 * Other routes must keep their order and resolution, including prior misses. */
export function independentEntry(
  smaller: ModuleGraph,
  larger: ModuleGraph,
  files: ReadonlySet<string>
) {
  const old = lookup(smaller).modules;
  const current = lookup(larger).modules;
  if (!files.size || old.size + files.size !== current.size) return;
  let entry: ModuleDependency | undefined;
  const ordered = larger.modules.filter((m) => !files.has(m.fileName));
  if (ordered.length !== smaller.modules.length) return;
  for (const [index, module] of ordered.entries()) {
    const prior = smaller.modules[index];
    if (
      prior.fileName !== module.fileName ||
      prior.packageName !== module.packageName ||
      prior.packageVersion !== module.packageVersion
    )
      return;
    if (prior.dependencies === module.dependencies) continue;
    const retained = [];
    for (const edge of module.dependencies) {
      if (!edge.resolvedFileName || !files.has(edge.resolvedFileName)) {
        retained.push(edge);
        continue;
      }
      if (
        entry ||
        !edge.sideEffectOnly ||
        !edge.resolutionInputs?.length ||
        edge.implementationFileName ||
        edge.moduleSpecifier.startsWith('.') ||
        /\.d\.[cm]?ts$/i.test(module.fileName)
      )
        return;
      entry = edge;
    }
    if (!isDeepStrictEqual(retained, prior.dependencies)) return;
  }
  if (!entry?.resolutionInputs?.length) return;
  const root = dirname(entry.resolutionInputs[0]);
  for (const name of old.keys()) if (inside(root, name)) return;
  for (const name of files) {
    const module = current.get(name);
    if (
      !module ||
      !inside(root, name) ||
      module.referencePaths?.length ||
      module.dependencies.some(
        (edge) => !edge.resolvedFileName || !files.has(edge.resolvedFileName)
      )
    )
      return;
  }
  return {root, entry};
}
