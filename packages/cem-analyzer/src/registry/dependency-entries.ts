import {dirname, join} from 'node:path';
import {select} from '../recovery/resolution.js';
import {realpathSync} from 'node:fs';
import {json, local, object, type Artifacts} from '../recovery/artifacts.js';

export function canonical(path: string) {
  try {
    return realpathSync.native(path);
  } catch {
    return undefined;
  }
}

export interface PublicEntry {
  specifier: string;
  runtime: string;
  declaration: string | undefined;
}

export function packageAt(store: Artifacts, root: string) {
  const read = store.read(root, join(root, 'package.json'));
  return read.status === 'read' ? json(read.text) : undefined;
}

export function ancestors(start: string) {
  const dirs = [start];
  while (dirname(start) !== start) {
    start = dirname(start);
    dirs.push(start);
  }
  return dirs;
}

export function directPackages(pkg: Record<string, unknown>) {
  const names = new Set<string>();
  for (const key of [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ]) {
    const entries = pkg[key];
    if (!object(entries)) continue;
    for (const name of Object.keys(entries)) {
      if (/^(?:@[\w~-][\w.~-]*\/)?[\w~-][\w.~-]*$/.test(name)) names.add(name);
    }
  }
  return names;
}

export function publicEntries(
  root: string,
  name: string,
  pkg: Record<string, unknown>,
  conditions: Set<string>
) {
  const types = new Set([...conditions, 'types']);
  const entries: PublicEntry[] = [];
  const patterns: string[] = [];
  let complete = true;
  const exports = pkg.exports;
  if (exports === undefined) {
    const value = typeof pkg.main === 'string' ? pkg.main : 'index.js';
    const runtime = local(root, root, value);
    const declaration =
      typeof pkg.types === 'string' ? local(root, root, pkg.types) : undefined;
    if (runtime) entries.push({specifier: name, runtime, declaration});
    return {entries, complete, patterns};
  }
  const paths =
    object(exports) && Object.keys(exports).some((key) => key.startsWith('.'))
      ? exports
      : {'.': exports};
  for (const [key, value] of Object.entries(paths)) {
    if (value === null || /\.(?:scss|css|svg|json)$/.test(key)) continue;
    if (key.startsWith('./') && key.includes('*')) {
      const target = select(value, conditions);
      const pattern = target?.startsWith('./') && local(root, root, target);
      if (pattern && pattern.split('*').length <= 2) patterns.push(pattern);
      else complete = false;
      continue;
    }
    if (
      !(key === '.' || /^\.\/[\w./-]+$/.test(key)) ||
      key.split('/').includes('..')
    ) {
      complete = false;
      continue;
    }
    const target = select(value, conditions);
    const type = select(value, types);
    if (!target && type && /\.d\.[cm]?ts$/.test(type)) continue;
    const runtime = target?.startsWith('./') && local(root, root, target);
    if (!runtime || /\.d\.[cm]?ts$/.test(runtime)) {
      complete = false;
      continue;
    }
    if (!/\.[cm]?[jt]sx?$/.test(runtime)) {
      complete = false;
      continue;
    }
    const declaration =
      type && type !== target ? local(root, root, type) : undefined;
    entries.push({specifier: name + key.slice(1), runtime, declaration});
  }
  return {entries, complete, patterns};
}
