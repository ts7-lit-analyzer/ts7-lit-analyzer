import {DeclarationOverflow, declarationLimit} from './declaration-overflow.js';
import {lookup} from '../graph/lookup.js';
import type {ModuleGraph} from '../graph/module-graph.js';
import {countWork} from '../work.js';
import {
  realpathSync,
  statSync,
  lstatSync,
  openSync,
  closeSync,
  readSync,
  fstatSync,
  constants,
} from 'node:fs';
import {open} from 'node:fs/promises';
import {isProxy} from 'node:util/types';
import {basename, isAbsolute, resolve, dirname} from 'node:path';
import {diskStamp, inside, RevisionPass} from './installed-paths.js';
import type {MetadataOptions} from '../contracts.js';

export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function local(root: string, dir: string, path: string) {
  if (!path || /[\\:%?#\0]/.test(path) || isAbsolute(path)) return;
  const file = resolve(dir, path);
  return inside(root, file) ? file : undefined;
}

export function json(text: string | undefined) {
  if (!text) return;
  try {
    const value: unknown = JSON.parse(text);
    return object(value) ? value : undefined;
  } catch {
    return;
  }
}

type Artifact =
  | {status: 'absent' | 'blocked'; invalidPath?: boolean}
  | {status: 'read'; text: string; file: string};
type ArtifactKind = 'supplement' | 'manifest' | 'startupManifest';
interface ArtifactRead {
  bytes: number;
  stamp: string;
  savedStamp?: string;
  result: Artifact;
}
interface DeclarationObservations {
  files: ReadonlyMap<string, DeclarationRevision>;
  overflow: DeclarationOverflow;
}
interface DeclarationRevision {
  root: string;
  entry?: boolean;
  stamp: string | undefined;
}
interface Observation {
  root: string;
  identity?: string | null;
  supplement?: ArtifactRead;
  manifest?: ArtifactRead;
  startupManifest?: ArtifactRead;
}

const artifactKinds: readonly ArtifactKind[] = [
  'supplement',
  'manifest',
  'startupManifest',
];
const maxSupplementFileBytes = 1_048_576;
const maxSupplementBytes = 8_388_608;
const maxManifestFileBytes = 32 * 1024 * 1024;
const maxManifestBytes = 128 * 1024 * 1024;

/** One budget for all manifest reads in a recovery or editor preload lease. */
export class ManifestReadBudget {
  private remaining = maxManifestBytes;

  limit() {
    return Math.min(maxManifestFileBytes, this.remaining);
  }

  charge(bytes: number) {
    if (bytes > this.limit()) return false;
    this.remaining -= bytes;
    return true;
  }
}

function metadataPath(file: string) {
  return /\.(?:[cm]?js|json)$/.test(file);
}

function overlayTarget(name: string) {
  try {
    countWork('physicalChecks');
    return realpathSync.native(name);
  } catch {
    return name;
  }
}

/** Keep only supplemental documents on the discovery state. */
export function metadataDocuments(overlays?: ReadonlyMap<string, string>) {
  const documents = new Map<string, string>();
  if (overlays) {
    for (const [name, text] of overlays)
      if (metadataPath(name)) documents.set(name, text);
  }
  return documents;
}

// Editor documents may use a different package link than the consumer.
// Resolve only supplemental inputs and never use an overlay to select a
// file. The permitted package and artifact are established by inspect.
class ArtifactOverlays {
  readonly documents: ReadonlyMap<string, string>;
  private targets?: Map<string, {text: string | null; aliases: string[]}>;

  constructor(overlays: ReadonlyMap<string, string>, includeSources = false) {
    this.documents = includeSources
      ? new Map(
          [...overlays].filter(
            ([name]) => metadataPath(name) || /\.[cm]?tsx?$/.test(name)
          )
        )
      : metadataDocuments(overlays);
  }

  get(file: string) {
    if (!this.documents.size) return;
    if (!this.targets) {
      this.targets = new Map();
      for (const [name, text] of this.documents) {
        const target = overlayTarget(name);
        const previous = this.targets.get(target);
        if (!previous) this.targets.set(target, {text, aliases: [name]});
        else {
          previous.aliases.push(name);
          if (previous.text !== text) previous.text = null;
        }
      }
    }
    return this.targets.get(file);
  }
}

function inspect(
  root: string,
  path: string,
  overlays: ArtifactOverlays,
  options: MetadataOptions,
  kind: ArtifactKind | 'identity' | 'declaration'
) {
  if (!inside(root, path)) return;
  try {
    let file: string;
    try {
      file = realpathSync.native(path);
    } catch (error) {
      if (kind === 'identity' || !object(error) || error.code !== 'ENOENT') {
        return;
      }
      if (lstatSync(path, {throwIfNoEntry: false})?.isSymbolicLink()) return;
      const parent = realpathSync.native(dirname(path));
      if (parent !== root && !inside(root, parent)) return;
      file = path;
    }
    if (!inside(root, file)) return;
    if (options.allowRead?.(file) === false) return {stamp: 'denied'};
    if (kind === 'identity') {
      return statSync(file).isFile() ? {file, stamp: file} : undefined;
    }
    if (kind === 'declaration') {
      const stat = statSync(file, {bigint: true});
      if (!stat.isFile() || file !== path) return;
      return {file, stamp: diskStamp(file, stat)};
    }

    const input = overlays.get(file);
    if (input) {
      const {aliases, text} = input;
      const identity = JSON.stringify([file, aliases]);
      if (text === null)
        return {stamp: 'conflicting-overlays:' + identity, aliases};
      return {file, text, aliases, stamp: 'overlay:' + identity + text};
    }
    const stat = statSync(file, {bigint: true});
    if (!stat.isFile()) return;
    if (kind === 'supplement' && stat.size > maxSupplementFileBytes)
      return {stamp: 'oversize'};
    return {
      file,
      stamp: diskStamp(file, stat),
    };
  } catch (error) {
    if (object(error) && error.code === 'ENOENT') return {stamp: 'absent'};
    return;
  }
}

function savedStamp(file: string) {
  try {
    const stat = statSync(file, {bigint: true});
    return stat.isFile() ? diskStamp(file, stat) : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

// Recheck the opened file after path resolution. Reading one extra byte
// rules out both truncated and expanded files while a build replaces them.
function readLocal(file: string, limit: number, verifyRevision: boolean) {
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  );
  try {
    const stat = fstatSync(fd, {bigint: true});
    if (!stat.isFile() || stat.size > limit) return;
    const size = Number(stat.size);
    const buffer = Buffer.alloc(size + 1);
    if (
      readSync(fd, buffer) !== size ||
      (verifyRevision &&
        diskStamp(file, fstatSync(fd, {bigint: true})) !==
          diskStamp(file, stat))
    )
      return;
    return {text: buffer.toString('utf8', 0, size), size};
  } finally {
    closeSync(fd);
  }
}

/** Each attempt, including negative resolution, belongs to one consumer lease. */
export class Artifacts {
  readonly observations = new Map<string, Observation>();
  private readonly packages = new Map<string, Observation>();

  private rememberObservation(path: string, input: Observation) {
    this.observations.set(path, input);
    if (basename(path) === 'package.json') this.packages.set(path, input);
  }
  readonly options: MetadataOptions;
  private readonly overlays: ArtifactOverlays;
  private readonly inputs = new Set<string>();
  private supplementBytes = 0;
  private readonly pathLimit: number;
  private readonly includeSources: boolean;
  truncated = false;
  private readonly manifestBudget: ManifestReadBudget;
  constructor(
    options: MetadataOptions,
    overlays: ReadonlyMap<string, string>,
    manifestBudget = new ManifestReadBudget(),
    policy?: {pathLimit: number; includeSources: boolean}
  ) {
    this.options = options;
    this.includeSources = policy?.includeSources ?? false;
    this.overlays = new ArtifactOverlays(overlays, this.includeSources);
    this.manifestBudget = manifestBudget;
    this.pathLimit = policy?.pathLimit ?? 512;
  }
  private overLimit() {
    if (this.observations.size < this.pathLimit) return false;
    this.truncated = true;
    return true;
  }
  releaseText() {
    for (const observation of this.observations.values()) {
      for (const kind of artifactKinds) {
        const result = observation[kind]?.result;
        if (result?.status === 'read') result.text = '';
      }
    }
  }

  // Declarations are already part of the consumer program. Record file
  // revisions only, never read their text or add it to the JS program.
  private readonly declarations = new Map<string, DeclarationRevision>();
  private readonly overflow = new DeclarationOverflow();

  private remember(path: string, input: DeclarationRevision) {
    if (
      this.declarations.size >= declarationLimit &&
      !this.declarations.has(path)
    )
      this.overflow.watch(input.root);
    else this.declarations.set(path, input);
  }

  // Extending a lazy scope may replace recovery without updating the
  // consumer program. Keep the original revisions until an explicit update.
  inheritDeclarations(previous: Artifacts) {
    if (this === previous) return;
    this.overflow.inherit(previous.overflow);
    for (const [path, input] of previous.declarations)
      this.remember(path, input);
  }

  private inherited: Set<string> | undefined;

  // Both independent scans have finished. Import stamps and watch paths only.
  // Never use released text as input to a second scan.
  inheritObserved(previous: Artifacts, removed?: string) {
    if (
      this.options.allowRead ||
      previous.options.allowRead ||
      this.truncated ||
      previous.truncated ||
      this.overflow.active ||
      previous.overflow.active ||
      this.declarations.size ||
      previous.declarations.size ||
      this.observations.size + previous.observations.size >= this.pathLimit ||
      this.supplementBytes + previous.supplementBytes >= maxSupplementBytes ||
      !this.inputs.isDisjointFrom(previous.inputs)
    )
      return false;
    for (const store of [previous, this]) {
      for (const [path, observation] of store.observations) {
        if (
          observation.manifest?.result.status === 'blocked' ||
          (observation.manifest?.result.status === 'read' &&
            observation.manifest.result.file !== path) ||
          observation.startupManifest ||
          observation.supplement?.result.status === 'blocked' ||
          (observation.supplement?.result.status === 'read' &&
            observation.supplement.result.file !== path)
        )
          return false;
      }
    }
    this.inherited = new Set();
    for (const [path, input] of previous.observations) {
      if (input.root === removed) continue;
      if (
        input.manifest?.result.status === 'read' &&
        !this.manifestBudget.charge(input.manifest.bytes)
      )
        return false;
      this.supplementBytes += input.supplement?.bytes ?? 0;
      this.rememberObservation(path, {...input});
      this.inherited.add(path);
    }
    for (const path of previous.inputs)
      if (!removed || !inside(removed, path)) this.inputs.add(path);
    return true;
  }

  private validationPass() {
    // A proxy or an inherited policy can supply callbacks dynamically.
    if (process.platform === 'win32' || isProxy(this.options)) {
      return;
    }
    const prototype: unknown = Object.getPrototypeOf(this.options);
    if (
      (prototype === Object.prototype || prototype === null) &&
      !('allowRead' in this.options)
    ) {
      return new RevisionPass();
    }
    return;
  }

  private revision(
    root: string,
    path: string,
    pass?: RevisionPass,
    previous?: string
  ) {
    countWork('artifactChecks');
    if (pass?.unchanged(root, path, previous)) {
      return previous;
    }
    const info = inspect(
      root,
      path,
      this.overlays,
      this.options,
      'declaration'
    );
    if (info?.stamp === 'denied') return;
    return info?.stamp;
  }

  watchDeclaration(root: string, path: string, entry = false) {
    const current = this.declarations.get(path);
    if (current) {
      if (entry && !current.entry) {
        this.declarations.set(path, {...current, entry});
      }
      return;
    }

    if (this.declarations.size >= declarationLimit) {
      this.overflow.watch(root);
      return;
    }
    this.declarations.set(path, {
      root,
      stamp: this.revision(root, path),
      entry,
    });
  }

  declarationRefresh() {
    const pass = this.validationPass();
    const result = this.collectRevisions(pass);
    // A package export can redirect the entry without touching its old
    // declaration. Detect this before the owned graph reuses its resolution.
    if (
      !result.rebuild &&
      !this.checkMetadata(this.overlays, pass, this.packages)
    )
      result.rebuild = true;
    if (pass && !pass.confirmed()) {
      // A new graph needs independent observations of the changed paths.
      return {...this.collectRevisions(), rebuild: true};
    }
    return result;
  }

  private collectRevisions(pass?: RevisionPass) {
    let rebuild = this.overflow.active;
    const revisions = new Map<string, DeclarationRevision>();
    for (const [path, {root, stamp, entry = false}] of this.declarations) {
      const current = this.revision(root, path, pass, stamp);
      if (!stamp || stamp !== current) rebuild = true;
      revisions.set(path, {root, stamp: current, entry});
    }
    return {rebuild, revisions: {files: revisions, overflow: this.overflow}};
  }

  // A deleted declaration can disappear from the new resolution graph.
  // Retain negative evidence for restoration, not the retired package tree.
  confirmUpdate(
    {files: revisions, overflow}: DeclarationObservations,
    before: ModuleGraph,
    graph: ModuleGraph,
    retained?: {artifacts: Artifacts; documents: ReadonlyMap<string, string>}
  ) {
    // Another recovery can run host callbacks that change our access policy.
    let metadataCurrent = false;
    let overlays: ArtifactOverlays | undefined;
    if (retained) {
      if (retained.artifacts === this) {
        overlays = new ArtifactOverlays(retained.documents);
      } else {
        metadataCurrent = retained.artifacts.current(retained.documents);
      }
    }

    const pass = this.validationPass();
    if (overlays) {
      metadataCurrent = this.checkMetadata(overlays, pass);
    }

    // A changed script invalidates its record but never skips declaration checks.
    const abort = () => {
      throw new DOMException(
        'Installed declaration changed during discovery.',
        'AbortError'
      );
    };
    const confirm = (path: string, {root, stamp}: DeclarationRevision) => {
      if (stamp !== this.revision(root, path, pass, stamp)) abort();
    };
    for (const [path, input] of revisions) confirm(path, input);
    for (const [path, input] of this.declarations)
      if (!revisions.has(path)) confirm(path, input);
    if (pass && !pass.confirmed()) {
      abort();
    }

    this.overflow.retain(overflow, before, graph);
    // An entry can temporarily lose its last recognizable export. Keep the
    // old watch only while the project still reaches the declaration.
    for (const [path, input] of revisions) {
      if (
        !this.declarations.has(path) &&
        (!input.stamp ||
          input.stamp === 'absent' ||
          (input.entry && lookup(graph).modules.has(path)))
      )
        this.remember(path, input);
    }
    return {metadataCurrent};
  }

  /** A static reference can reach a barrel through a different package link.
   * Check identity without admitting its contents as implementation evidence. */
  identity(root: string, path: string) {
    const prior = this.observations.get(path);
    if ((prior && prior.root !== root) || (!prior && this.overLimit())) {
      return;
    }
    if (prior?.identity !== undefined) {
      return prior.identity;
    }

    const file = inspect(
      root,
      path,
      this.overlays,
      this.options,
      'identity'
    )?.file;
    this.inputs.add(path);
    if (file) {
      this.inputs.add(file);
    }
    this.rememberObservation(path, {...prior, root, identity: file ?? null});
    return file;
  }

  read(root: string, path: string): Artifact {
    return this.readArtifact(root, path, 'supplement');
  }
  readManifest(root: string, path: string): Artifact {
    return this.readArtifact(root, path, 'manifest');
  }
  /** Startup accepts saved manifest bytes only. Observe aliases even on a miss. */
  async readStartupManifest(root: string, path: string): Promise<Artifact> {
    const prior = this.observations.get(path);
    if ((prior && prior.root !== root) || (!prior && this.overLimit()))
      return {status: 'blocked', invalidPath: true};
    if (prior?.startupManifest) return prior.startupManifest.result;
    const info = inspect(
      root,
      path,
      this.overlays,
      this.options,
      'startupManifest'
    );
    let saved = info?.text !== undefined ? 'unavailable' : undefined;
    let result: Artifact = info
      ? {status: 'blocked'}
      : {status: 'blocked', invalidPath: true};
    if (info?.file) {
      try {
        const handle = await open(
          info.file,
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
        );
        try {
          const before = await handle.stat({bigint: true});
          if (before.isFile()) {
            const stamp = diskStamp(info.file, before);
            if (saved !== undefined) saved = stamp;
            if (
              before.size <= this.manifestBudget.limit() &&
              (saved !== undefined || info.stamp === stamp) &&
              this.manifestBudget.charge(Number(before.size))
            ) {
              const size = Number(before.size);
              const buffer = Buffer.alloc(size + 1);
              let read = 0;
              while (read < buffer.length) {
                const {bytesRead} = await handle.read(
                  buffer,
                  read,
                  buffer.length - read,
                  read
                );
                if (!bytesRead) break;
                read += bytesRead;
              }
              if (
                read === size &&
                diskStamp(info.file, await handle.stat({bigint: true})) ===
                  stamp
              ) {
                const text = buffer.toString('utf8', 0, size);
                this.options.observe?.('reads', size);
                if (info.text === undefined || info.text === text)
                  result = {status: 'read', file: info.file, text};
              }
            }
          }
        } finally {
          await handle.close();
        }
      } catch {
        /* A failed read is never evidence of absence. */
      }
    } else if (info?.stamp === 'absent') result = {status: 'absent'};
    return this.record(root, path, 'startupManifest', info, result, saved);
  }
  private readArtifact(
    root: string,
    path: string,
    kind: 'supplement' | 'manifest'
  ): Artifact {
    const blocked = {status: 'blocked', invalidPath: true} as const;
    const prior = this.observations.get(path);
    if (prior && prior.root !== root) return blocked;
    const cached = prior?.[kind];
    if (cached) return cached.result;
    if (!prior && this.overLimit()) return blocked;
    const info = inspect(root, path, this.overlays, this.options, kind);
    const limit =
      kind === 'supplement'
        ? Math.min(
            maxSupplementFileBytes,
            maxSupplementBytes - this.supplementBytes
          )
        : this.manifestBudget.limit();
    let consumed = 0;
    let result: Artifact = info ? {status: 'blocked'} : blocked;
    if (info?.file && limit > 0) {
      try {
        const read =
          info.text === undefined
            ? readLocal(info.file, limit, kind === 'manifest')
            : {text: info.text, size: Buffer.byteLength(info.text)};
        if (read) {
          const bytes =
            kind === 'supplement' ? Buffer.byteLength(read.text) : read.size;
          if (kind === 'supplement') this.supplementBytes += bytes;
          if (
            bytes <= limit &&
            (kind === 'supplement' || this.manifestBudget.charge(bytes))
          ) {
            consumed = bytes;
            this.options.observe?.('reads', bytes);
            result = {status: 'read', file: info.file, text: read.text};
          }
        }
      } catch {
        /* A failed read is never evidence of absence. */
      }
    } else if (info?.stamp === 'absent') result = {status: 'absent'};
    return this.record(root, path, kind, info, result, undefined, consumed);
  }
  private record(
    root: string,
    path: string,
    kind: ArtifactKind,
    info: ReturnType<typeof inspect>,
    result: Artifact,
    savedStamp?: string,
    bytes = 0
  ) {
    this.inputs.add(path);
    if (info?.file) this.inputs.add(info.file);
    for (const alias of info?.aliases ?? []) this.inputs.add(alias);
    const observation = this.observations.get(path) ?? {root};
    observation[kind] = {
      result,
      bytes,
      stamp: info?.stamp ?? 'blocked',
      ...(savedStamp && {savedStamp}),
    };
    this.rememberObservation(path, observation);
    return result;
  }
  matchesOverlays(
    overlays: ReadonlyMap<string, string> = new Map(),
    previous: ReadonlyMap<string, string> = this.overlays.documents
  ) {
    if (this.options.allowRead) return this.current(overlays);
    if (!this.observations.size) return true;
    // During continuous observation a change to an unrelated JS tab
    // needs at most a check of that spelling. Resolve candidate aliases
    // against the inputs we read, including conflicting and retired names.
    for (const path of previous.keys()) {
      if (!overlays.has(path) && this.inputs.has(path)) return false;
    }
    for (const [path, text] of overlays) {
      if (!metadataPath(path) || previous.get(path) === text) continue;
      if (this.inputs.has(path) || this.inputs.has(overlayTarget(path)))
        return false;
    }
    return true;
  }
  current(
    documents: ReadonlyMap<string, string> = this.overlays.documents,
    observation?: AbortSignal
  ) {
    observation?.throwIfAborted();
    const inherited = observation ? this.inherited : undefined;
    this.inherited = undefined;
    const overlays = new ArtifactOverlays(documents, this.includeSources);
    const pass = this.validationPass();
    return (
      this.checkMetadata(overlays, pass, this.observations, inherited) &&
      (pass?.confirmed() ?? true)
    );
  }

  private checkMetadata(
    overlays: ArtifactOverlays,
    pass?: RevisionPass,
    inputs = this.observations,
    inherited?: ReadonlySet<string>
  ) {
    for (const [path, observation] of inputs) {
      if (inherited?.has(path)) continue;
      if (observation.identity !== undefined) {
        countWork('artifactChecks');
        const file = inspect(
          observation.root,
          path,
          overlays,
          this.options,
          'identity'
        )?.file;
        if ((file ?? null) !== observation.identity) {
          return false;
        }
      }

      for (const kind of artifactKinds) {
        const read = observation[kind];
        if (!read) continue;
        countWork('artifactChecks');
        if (
          !overlays.documents.size &&
          !read.savedStamp &&
          read.result.status === 'read' &&
          pass?.unchanged(observation.root, path, read.stamp)
        ) {
          continue;
        }
        const info = inspect(
          observation.root,
          path,
          overlays,
          this.options,
          kind
        );
        if ((info?.stamp ?? 'blocked') !== read.stamp) return false;
        if (
          read.savedStamp &&
          (!info?.file || savedStamp(info.file) !== read.savedStamp)
        )
          return false;
      }
    }
    return true;
  }
  files() {
    return [...this.inputs];
  }
}
