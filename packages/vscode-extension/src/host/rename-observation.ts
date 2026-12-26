import {lstatSync, realpathSync} from 'node:fs';
import {opendir} from 'node:fs/promises';
import {dirname, relative, isAbsolute, sep, join} from 'node:path';
import type {ServerProjectInputs} from '@ts7-lit-analyzer/analyzer-core/server';
import {diskVersion} from './project-inputs.js';

const excluded =
  /^(?:node_modules|\.git|\.svn|\.hg|\.jj|\.bzr|\.yarn|\.pnpm)$/i;
const maxFiles = 1024;
const maxPaths = 2048;
const maxEntries = 8192;

export function local(file: string, root: string) {
  const child = relative(root, file);
  return (
    child !== '..' &&
    !child.startsWith('..' + sep) &&
    !isAbsolute(child) &&
    !child.split(sep).some((part) => excluded.test(part))
  );
}

/** The accepted program alone selects files. Observe directory versions so
 * even a new file under a previously empty folder can veto the final parse. */
export class RenameObservation {
  readonly files = new Set<string>();
  private readonly paths = new Map<string, string | undefined>();
  private readonly root: string;
  private readonly authorized: (directory: string) => boolean;

  constructor(
    inputs: ServerProjectInputs,
    root: string,
    authorized: (directory: string) => boolean
  ) {
    this.root = root;
    this.authorized = authorized;
    const config = inputs.configFileName;
    if (!config || !inputs.lookupDirectories) {
      throw new Error('Unverified rename inputs');
    }

    for (const file of [config, ...inputs.extendedConfigs, ...inputs.sources]) {
      if (local(file, root)) {
        this.observe(dirname(file));
        this.files.add(file);
        if (this.files.size > maxFiles) {
          throw new Error('Too many local rename inputs');
        }
      }
    }

    for (const path of [
      ...inputs.lookupDirectories,
      ...(inputs.resolutionFiles ?? []),
      ...(inputs.configResolutionFiles ?? []),
    ]) {
      if (local(path, root)) {
        this.observe(path);
      }
    }
  }

  private observe(path: string) {
    let point = path;
    const pending: string[] = [];
    while (!this.paths.has(point)) {
      if (this.paths.size + pending.length >= maxPaths) {
        throw new Error('Too many rename lookup paths');
      }

      pending.push(point);
      if (point === this.root) {
        break;
      }

      point = dirname(point);
    }

    for (const current of pending.reverse()) {
      if (lstatSync(current, {throwIfNoEntry: false})?.isSymbolicLink()) {
        throw new Error('Unverified rename dependency');
      }

      this.paths.set(current, diskVersion(current));
    }
  }

  async observeDirectories(signal: AbortSignal) {
    const pending = [this.root];
    let entries = 0;
    for (const dir of pending) {
      signal.throwIfAborted();
      const stamp = this.paths.get(dir);
      if (
        !stamp ||
        !this.authorized(dir) ||
        realpathSync.native(dir) !== dir ||
        stamp !== diskVersion(dir)
      ) {
        return false;
      }

      const directory = await opendir(dir, {bufferSize: 16});
      if (stamp !== diskVersion(dir) || realpathSync.native(dir) !== dir) {
        await directory.close();
        return false;
      }

      for await (const entry of directory) {
        signal.throwIfAborted();
        if (++entries > maxEntries) {
          return false;
        }

        if (excluded.test(entry.name)) {
          continue;
        }

        if (entry.isSymbolicLink()) {
          return false;
        }

        if (entry.isDirectory()) {
          const child = join(dir, entry.name);
          this.observe(child);
          pending.push(child);
        }
      }
    }

    return true;
  }

  current() {
    return this.paths
      .entries()
      .every(([path, stamp]) => stamp === diskVersion(path));
  }
}
