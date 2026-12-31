import {dirname, resolve} from 'node:path';
import type {ModuleClosure} from './dependency-modules.js';

function local(file: string, from: string) {
  return from.startsWith('.') ? resolve(dirname(file), from) : undefined;
}

// Follow a value binding through named exports and stars. A repeated pair
// closes a cycle. Distinct origins for the same spelling are ambiguous.
function origin(graph: ModuleClosure, file: string | undefined, name: string) {
  if (!file) return;
  const pending = [{file, name}];
  const seen = new Set<string>();
  let result: string | undefined;
  for (const item of pending) {
    const key = JSON.stringify([item.file, item.name]);
    if (seen.has(key)) continue;
    seen.add(key);
    const facts = graph.modules.get(item.file);
    if (!facts) return;
    if (facts.exports?.has(item.name)) {
      if (facts.blockedExports?.has(item.name)) return;
      const ref = facts.exports.get(item.name);
      if (!ref) return;
      if (ref.from) {
        const next = local(item.file, ref.from);
        if (!next) return;
        pending.push({file: next, name: ref.name});
      } else {
        const id = item.file + '#' + ref.name;
        if (result && result !== id) return;
        result = id;
      }
    } else if (item.name !== 'default') {
      for (const from of facts.stars ?? []) {
        const next = local(item.file, from);
        if (!next) return;
        pending.push({file: next, name: item.name});
      }
    }
  }
  return result;
}

export function registeredOwner(
  graph: ModuleClosure,
  site: string,
  name: string
) {
  const imported = graph.modules.get(site)?.imports?.get(name);
  return imported
    ? origin(graph, local(site, imported.from), imported.name)
    : site + '#' + name;
}

// Side effects may establish reachability but never export a binding.
export function componentExports(
  graph: ModuleClosure,
  entry: string,
  owner: string
) {
  const files = new Set([entry]);
  const checked = new Set<string>();
  for (const file of files) {
    const facts = graph.modules.get(file);
    for (const key of facts?.exports?.keys() ?? []) {
      if (checked.has(key) || (file !== entry && key === 'default')) continue;
      checked.add(key);
      if (origin(graph, entry, key) === owner) return true;
    }
    for (const from of facts?.stars ?? []) {
      const next = local(file, from);
      if (next) files.add(next);
    }
  }
  return false;
}
