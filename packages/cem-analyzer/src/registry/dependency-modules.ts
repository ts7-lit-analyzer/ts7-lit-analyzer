import {dirname} from 'node:path';
import type {API} from 'typescript/async';
import {local, type Artifacts} from '../recovery/artifacts.js';
import {
  dependencySyntax,
  type ModuleFacts,
} from '../strategies/dependency-tags.js';

export interface ModuleClosure {
  modules: Map<string, ModuleFacts>;
  incomplete: boolean;
  localIncomplete: boolean;
  external: Set<string>;
}

export function dependencyModules(
  api: API<boolean>,
  store: Artifacts,
  root: string,
  signal?: AbortSignal
) {
  const cache = new Map<string, ModuleFacts | undefined>();
  async function scan(path: string) {
    signal?.throwIfAborted();
    if (cache.has(path)) return cache.get(path);
    cache.set(path, undefined);
    const input = store.read(root, path);
    if (input.status !== 'read') return;
    if (
      !/customElement|HTMLElementTagNameMap|\b(?:import|export|require|class)\b/.test(
        input.text
      )
    ) {
      const facts = {edges: [], sites: [], opaque: false, classOnly: false};
      cache.set(path, facts);
      return facts;
    }
    const lease = await api.createSourceFile(path, input.text);
    try {
      const facts = dependencySyntax(lease.sourceFile, (specifier) => {
        const helper = local(root, dirname(path), specifier);
        if (!helper || !/[.]m?js$/.test(helper)) return;
        const body = store.read(root, helper);
        if (body.status === 'read') return body.text;
        return;
      });
      cache.set(path, facts);
      return facts;
    } finally {
      await lease.dispose();
    }
  }

  return async function closure(
    start: string,
    types = false
  ): Promise<ModuleClosure> {
    const modules = new Map<string, ModuleFacts>();
    const external = new Set<string>();
    let localIncomplete = false;
    const pending = new Set([start]);
    for (const file of pending) {
      if (store.truncated && !cache.has(file)) {
        localIncomplete = true;
        break;
      }
      const facts = await scan(file);
      if (!facts) {
        localIncomplete = true;
        continue;
      }
      modules.set(file, facts);
      if (facts.opaque) localIncomplete = true;
      for (const edge of facts.edges) {
        if (edge === 'tslib' || /^lit(?:-html|-element)?(?:\/|$)/.test(edge))
          continue;
        if (!edge.startsWith('.')) {
          external.add(edge);
          continue;
        }
        const target = local(root, dirname(file), edge);
        if (!target || !/[.][cm]?[jt]s$/.test(target)) {
          localIncomplete = true;
          continue;
        }
        pending.add(types ? target.replace(/\.([cm]?)js$/, '.d.$1ts') : target);
      }
    }
    return {
      modules,
      localIncomplete,
      external,
      incomplete: localIncomplete || external.size > 0,
    };
  };
}
