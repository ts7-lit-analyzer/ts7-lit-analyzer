import {constants, realpathSync, statSync, type BigIntStats} from 'node:fs';
import {open} from 'node:fs/promises';
import {basename, dirname, isAbsolute, join, relative, sep} from 'node:path';
import {workspace, type TextDocument} from 'vscode';
import type {
  AnalyzerWork,
  NavigationHost,
  NavigationInput,
} from '@ts7-lit-analyzer/analyzer-core/server';

const cacheDomain = Symbol();
const lifetimes = new WeakMap<TextDocument, number>();
let nextLifetime = 0;

function stamp(info: BigIntStats, doc?: TextDocument) {
  const file = [info.dev, info.ino, info.size, info.ctimeNs, info.mtimeNs].join(
    '/'
  );
  if (!doc) {
    return file;
  }

  if (!lifetimes.has(doc)) {
    lifetimes.set(doc, ++nextLifetime);
  }

  return [file, lifetimes.get(doc), doc.version].join('/');
}

function inside(path: string, root: string) {
  const child = relative(root, path);
  return child !== '..' && !child.startsWith('..' + sep) && !isAbsolute(child);
}

function packageRoot(file: string) {
  let dir = dirname(file);
  for (
    let depth = 0;
    depth < 12 && dir !== dirname(dir) && basename(dir) !== 'node_modules';
    depth++
  ) {
    if (statSync(join(dir, 'package.json'), {throwIfNoEntry: false})?.isFile())
      return dir;
    dir = dirname(dir);
  }
  return;
}

// Resolve each file-backed editor once on acquisition and once again at
// delivery. Two aliases for one file cannot establish an authoritative text.
function buffers(documents: readonly TextDocument[]) {
  const editors = new Map<string, TextDocument | null>();
  for (const doc of documents) {
    if (doc.uri.scheme !== 'file' || doc.uri.authority || doc.isClosed)
      continue;
    try {
      const file = realpathSync.native(doc.uri.fsPath);
      editors.set(file, editors.has(file) ? null : doc);
    } catch {
      // Navigation requires an existing regular file.
    }
  }
  return editors;
}

function inspect(
  path: string,
  documents: ReturnType<typeof buffers>,
  roots?: readonly string[]
): NavigationInput {
  if (roots && !roots.some((root) => inside(path, root)))
    throw new Error('Outside navigation roots');
  const file = realpathSync.native(path);
  if (roots && !roots.some((root) => inside(file, root)))
    throw new Error('Unexpected symlink');
  const info = statSync(file, {bigint: true});
  if (!info.isFile()) throw new Error('Expected regular file');
  const doc = documents.get(file);
  if (doc === null) throw new Error('Ambiguous source buffer');
  return {path, file, stamp: stamp(info, doc)};
}

/** Only this request owns the authorized inputs, editor buffers and reads. */
export class NavigationFiles implements NavigationHost {
  readonly cacheDomain = cacheDomain;
  private work: AnalyzerWork | undefined;
  account(work: AnalyzerWork) {
    this.work = work;
  }

  private remaining = 8 * 1024 * 1024;
  private readonly declarations = new Set<NavigationInput>();
  private readonly inputs = new Map<string, NavigationInput>();
  private readonly reads = new Map<string, Promise<string>>();
  private editors?: ReturnType<typeof buffers>;
  private readonly documents: () => readonly TextDocument[];

  constructor(documents = () => workspace.textDocuments) {
    this.documents = documents;
  }

  private buffers() {
    return (this.editors ??= buffers(this.documents()));
  }

  refreshBuffers() {
    if (this.editors) this.editors = buffers(this.documents());
  }

  declaration(path: string) {
    try {
      const input = inspect(path, this.buffers());
      this.declarations.add(input);
      return input;
    } catch {
      return;
    }
  }

  document(input: NavigationInput) {
    return this.declarations.has(input)
      ? this.buffers().get(input.file)
      : undefined;
  }

  async matches(input: NavigationInput, text: string, signal: AbortSignal) {
    signal.throwIfAborted();
    if (!this.declarations.has(input)) {
      return false;
    }

    const doc = this.buffers().get(input.file);
    const expected = text.replace(/^\uFEFF/, '');
    if (doc) {
      return doc.getText().replace(/^\uFEFF/, '') === expected;
    }

    try {
      const buffer = await this.readDisk(input, {
        expectedBytes: Buffer.byteLength(expected),
        signal,
      });
      signal.throwIfAborted();
      return (
        new TextDecoder('utf-8', {fatal: true}).decode(buffer) === expected
      );
    } catch {
      signal.throwIfAborted();
      return false;
    }
  }

  private roots(input: NavigationInput) {
    if (!this.declarations.has(input)) {
      throw new Error('Unrecognized declaration');
    }

    const roots: string[] = [];
    const directory = packageRoot(input.file);
    if (directory) roots.push(directory);
    for (const {uri} of workspace.workspaceFolders ?? []) {
      if (uri.scheme !== 'file' || uri.authority) continue;
      roots.push(uri.fsPath, realpathSync.native(uri.fsPath));
    }
    return roots;
  }

  input(path: string, declaration: NavigationInput) {
    const input = inspect(path, this.buffers(), this.roots(declaration));
    const previous = this.inputs.get(input.file);
    if (previous && !this.current(previous)) throw new Error('Changed input');
    this.inputs.set(input.file, input);
    return input;
  }

  current(input: NavigationInput, declaration?: NavigationInput) {
    try {
      const roots = declaration && this.roots(declaration);
      const latest = inspect(input.path, this.buffers(), roots);
      return latest.file === input.file && latest.stamp === input.stamp;
    } catch {
      return false;
    }
  }

  async read(input: NavigationInput, map = false) {
    if (this.inputs.get(input.file) !== input) {
      throw new Error('Unauthorized navigation input');
    }

    const limit = map ? 1024 * 1024 : 2 * 1024 * 1024;
    let pending = this.reads.get(input.file);
    if (!pending) {
      if (this.reads.size >= 32) throw new Error('Too many navigation inputs');
      if (this.work) {
        const key = map ? 'mapReads' : 'sourceReads';
        this.work.counts[key] = (this.work.counts[key] ?? 0) + 1;
      }
      pending = this.readText(input, Math.min(limit, this.remaining));
      this.reads.set(input.file, pending);
    }

    const text = await pending;
    if (Buffer.byteLength(text) > limit || !this.current(input))
      throw new Error('Invalid navigation input');
    return text;
  }

  private async readText(input: NavigationInput, limit: number) {
    const doc = this.buffers().get(input.file);
    if (doc) {
      if (doc.offsetAt(doc.lineAt(doc.lineCount - 1).range.end) > limit)
        throw new Error('Buffer too large');
      const text = doc.getText();
      const bytes = Buffer.byteLength(text);
      if (bytes > limit) throw new Error('Buffer too large');
      this.remaining -= bytes;
      return text;
    }

    const buffer = await this.readDisk(input, {limit});
    return new TextDecoder('utf-8', {fatal: true}).decode(buffer);
  }

  private async readDisk(
    input: NavigationInput,
    options: {limit: number} | {expectedBytes: number; signal: AbortSignal}
  ) {
    const handle = await open(
      input.file,
      constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW
    );

    try {
      const info = await handle.stat({bigint: true});
      if (!info.isFile() || stamp(info) !== input.stamp) {
        throw new Error('Invalid file');
      }

      const bytes = Number(info.size);
      if ('limit' in options) {
        if (bytes > options.limit) {
          throw new Error('Invalid file');
        }

        this.remaining -= bytes;
      } else {
        // The program already owns this text. Bound this comparison by its
        // actual encoded size, allowing for an optional UTF-8 BOM.
        options.signal.throwIfAborted();
        if (
          bytes !== options.expectedBytes &&
          bytes !== options.expectedBytes + 3
        ) {
          throw new Error('Changed declaration');
        }
      }

      const buffer = Buffer.alloc(bytes);
      const {bytesRead} = await handle.read(buffer);
      if (bytesRead !== bytes) throw new Error('Incomplete file');
      return buffer;
    } finally {
      await handle.close();
    }
  }
}
