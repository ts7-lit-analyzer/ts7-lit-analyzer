import {lstatSync, realpathSync, type BigIntStats} from 'node:fs';
import {dirname, isAbsolute, relative} from 'node:path';
import {declarationLimit} from './declaration-overflow.js';

export function inside(root: string, file: string) {
  const path = relative(root, file);
  return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}

export function diskStamp(file: string, stat: BigIntStats) {
  return [file, stat.ino, stat.ctimeNs, stat.mtimeNs, stat.size].join('|');
}

interface DirectoryChecks {
  visited: Set<string>;
  leaves: Set<string>;
}

// Evidence is provisional until confirmed. Only exact disk observations
// qualify, and each synchronous pass starts again at the package boundary.
export class RevisionPass {
  private readonly roots = new Map<string, DirectoryChecks>();
  private readonly files = new Map<string, string>();
  private remaining = declarationLimit;

  private parent(root: string, dir: string) {
    let checks = this.roots.get(root);
    if (!checks) {
      if (!this.remaining || realpathSync.native(root) !== root) {
        return false;
      }
      checks = {visited: new Set([root]), leaves: new Set([root])};
      this.roots.set(root, checks);
      this.remaining--;
    }
    if (checks.visited.has(dir)) {
      return true;
    }

    const pending: string[] = [];
    for (
      let folder = dir;
      !checks.visited.has(folder);
      folder = dirname(folder)
    ) {
      if (pending.length >= this.remaining || dirname(folder) === folder) {
        return false;
      }
      pending.push(folder);
    }

    for (const folder of pending.reverse()) {
      if (!lstatSync(folder).isDirectory()) {
        return false;
      }
      checks.visited.add(folder);
      checks.leaves.delete(dirname(folder));
      checks.leaves.add(folder);
      this.remaining--;
    }
    return true;
  }

  unchanged(root: string, path: string, stamp: string | undefined) {
    if (!stamp?.startsWith(path + '|') || !inside(root, path)) {
      return false;
    }
    try {
      if (!this.parent(root, dirname(path))) {
        return false;
      }

      if (!this.matches(path, stamp)) {
        return false;
      }
      this.files.set(path, stamp);
      return true;
    } catch {
      return false;
    }
  }

  private matches(path: string, stamp: string) {
    const stat = lstatSync(path, {bigint: true});
    return stat.isFile() && diskStamp(path, stat) === stamp;
  }

  // Resolving each deepest directory also confirms its ancestors. A link
  // back to the original files or a case change can preserve every inode.
  confirmed() {
    try {
      for (const {leaves} of this.roots.values()) {
        for (const dir of leaves) {
          if (realpathSync.native(dir) !== dir) {
            return false;
          }
        }
      }

      // Replacing a file during resolution need not change its directory.
      for (const [path, stamp] of this.files) {
        if (!this.matches(path, stamp)) {
          return false;
        }
      }
      return true;
    } catch {
      return false;
    }
  }
}
