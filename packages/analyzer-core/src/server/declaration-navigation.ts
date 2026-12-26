import {countWork} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';
import type {SourceRange} from '../contracts.js';
import type {RegistryView} from '../registry.js';
import {deepFreeze} from '../template/deep-freeze.js';
import type {MarkupDefinitionTarget} from '../template/markup-definition.js';
import {decodeMap, mapPath, sourceOffset} from './declaration-map.js';
import type {DefinitionSpans, MappedLocation, ServerProject} from './types.js';

/** The host stamps both the physical file and the lifetime and version of any live buffer. */
export interface NavigationInput {
  readonly path: string;
  readonly file: string;
  readonly stamp: string;
}

/** One request's local authority. Never grant a read on the strength of a path alone. */
export interface NavigationHost {
  /** Stable only across requests whose stamps are comparable. Omit to disable reuse. */
  readonly cacheDomain?: symbol;
  declaration(path: string): NavigationInput | undefined;
  /** Compare the current buffer or disk contents with the leased program's text. */
  matches(
    input: NavigationInput,
    text: string,
    signal: AbortSignal
  ): boolean | Promise<boolean>;
  /** Authorize the lexical and physical paths against the declaration's current roots. */
  input(path: string, declaration: NavigationInput): NavigationInput;
  read(input: NavigationInput, map: boolean): Promise<string>;
  refreshBuffers(): void;
  /** At delivery, also recheck the roots for each supplemental input. */
  current(input: NavigationInput, declaration?: NavigationInput): boolean;
}

/** Zero-based lines and UTF-16 columns, with an exclusive end. */
export interface NavigationRange {
  readonly start: Position;
  readonly end: Position;
}

interface Position {
  readonly line: number;
  readonly character: number;
}

export interface NavigationTarget {
  readonly fileName: string;
  readonly range: NavigationRange;
  readonly identifierRange: NavigationRange;
}

export interface ResolvedDefinition {
  readonly originRange: SourceRange;
  readonly targets: readonly NavigationTarget[];
}

interface Verified {
  declaration: NavigationInput;
  map: NavigationInput;
  source: NavigationInput;
  target: NavigationTarget;
}

interface Candidate {
  fallback: NavigationTarget;
  declaration: NavigationInput;
  key: string;
  verified?: Verified;
}

interface Pending {
  candidate: Candidate;
  location: MappedLocation;
  map: NavigationInput;
  source: NavigationInput;
}

interface Cache {
  view: WeakRef<RegistryView>;
  domain: symbol;
  entries: Map<string, Verified | NavigationInput>;
}

const caches = new WeakMap<ServerProject, Cache>();

function entriesFor(
  cache: Cache | undefined,
  view: RegistryView,
  domain: symbol | undefined
) {
  return cache && cache.domain === domain && cache.view.deref() === view
    ? cache.entries
    : undefined;
}

function sameInput(a: NavigationInput, b: NavigationInput) {
  return a.path === b.path && a.file === b.file && a.stamp === b.stamp;
}

/** Copy primitive evidence only. Host objects can carry editor-specific state. */
function evidence({path, file, stamp}: NavigationInput): NavigationInput {
  return {path, file, stamp};
}

function position(text: string, offset: number): Position {
  const lines = text.slice(0, offset).split(/\r\n|[\r\n]/);
  return {line: lines.length - 1, character: lines.at(-1)!.length};
}

function destination(
  fileName: string,
  text: string,
  spans: DefinitionSpans
): NavigationTarget {
  const range = (span: SourceRange) => ({
    start: position(text, span.start),
    end: position(text, span.end),
  });

  return deepFreeze({
    fileName,
    range: range(spans.range),
    identifierRange: range(spans.identifierRange),
  });
}

function mappedTarget(
  locate: NonNullable<ReturnType<typeof decodeMap>>,
  map: string,
  declaration: string,
  text: string,
  target: MarkupDefinitionTarget,
  generated: Position,
  identifier: SourceRange
) {
  function at(position: Position, name = '') {
    return locate(map, declaration, position.line, position.character, name);
  }

  if (locate.hasSegment(generated.line, generated.character)) {
    const start = at(generated, text.slice(identifier.start, identifier.end));
    return start && {start};
  }

  if (!('kind' in target) || target.kind !== 'jsdoc') {
    return;
  }

  // These offsets only identify candidates. Both syntax trees must confirm
  // the exact block and a unique named tag on the same declaration.
  const block = target.commentRange;
  if (
    !block ||
    block.start < 0 ||
    block.start >= target.range.start ||
    block.end <= target.range.end ||
    block.end > text.length
  ) {
    return;
  }

  const start = at(position(text, block.start));
  const end = at(position(text, block.end));
  if (start && end && start.source === end.source) {
    return {start, block, end};
  }

  return;
}

interface SourceGroup {
  text: string;
  pending: Pending[];
}

interface Read<T> {
  stamp: string;
  value: Promise<T>;
}

function sharedRead<T>(
  reads: Map<string, Read<T>>,
  input: NavigationInput,
  read: () => Promise<T>
) {
  const {file, stamp} = input;
  const prior = reads.get(file);
  if (prior) {
    return prior.stamp === stamp ? prior.value : undefined;
  }

  const value = read();
  reads.set(file, {stamp, value});
  return value;
}

/** Reads are scoped to one request. Reauthorize each path before joining a physical file. */
class NavigationRequest {
  private readonly maps = new Map<string, Read<ReturnType<typeof decodeMap>>>();
  private readonly sources = new Map<string, Read<SourceGroup>>();
  private readonly files: NavigationHost;
  private readonly cache: Cache['entries'] | undefined;
  private readonly current: () => boolean;

  constructor(
    files: NavigationHost,
    cache: Cache['entries'] | undefined,
    current: () => boolean
  ) {
    this.files = files;
    this.cache = cache;
    this.current = current;
  }

  async prepare(
    candidate: Candidate,
    text: string,
    target: MarkupDefinitionTarget,
    identifierRange: SourceRange
  ) {
    countWork('mapLookups');
    const {declaration, fallback, key} = candidate;
    const path = mapPath(target.fileName, text);
    if (!path) {
      return;
    }

    const map = this.files.input(path, declaration);
    const cached = this.cache?.get(key);
    if (
      cached &&
      'declaration' in cached &&
      sameInput(cached.declaration, declaration) &&
      sameInput(cached.map, map)
    ) {
      const source = this.files.input(cached.source.path, declaration);
      if (sameInput(cached.source, source)) {
        countWork('navigationHits');
        candidate.verified = {declaration, map, source, target: cached.target};
        return;
      }
    }

    const locate = await sharedRead(this.maps, map, async () => {
      const value = await this.files.read(map, true);
      return this.current() ? decodeMap(value) : undefined;
    });

    if (!locate || !this.current()) {
      return;
    }

    const mapped = mappedTarget(
      locate,
      map.file,
      declaration.file,
      text,
      target,
      fallback.identifierRange.start,
      identifierRange
    );

    if (!mapped) {
      return;
    }

    const original = mapped.start;
    const source = this.files.input(original.source, declaration);
    const group = await sharedRead<SourceGroup>(
      this.sources,
      source,
      async () => ({
        text: await this.files.read(source, false),
        pending: [],
      })
    );

    if (!group || !this.current()) {
      return;
    }

    const originalOffset = sourceOffset(
      group.text,
      original.line,
      original.column
    );
    if (originalOffset === undefined) {
      return;
    }

    let documentation: MappedLocation['documentation'];
    if (mapped.block && mapped.end) {
      const {line, column} = mapped.end;
      const originalEnd = sourceOffset(group.text, line, column, true);
      if (originalEnd === undefined || originalEnd <= originalOffset) {
        return;
      }

      documentation = {generated: mapped.block, originalEnd};
    }

    group.pending.push({
      candidate,
      source,
      map,
      location: {
        fileName: target.fileName,
        range: target.range,
        identifierRange,
        originalOffset,
        ...(documentation && {documentation}),
      },
    });
  }

  async verify(project: ServerProject, signal: AbortSignal) {
    for (const [file, {value}] of this.sources) {
      if (!this.current()) {
        return;
      }

      try {
        const {text, pending} = await value;
        if (!pending.length || !this.current()) {
          continue;
        }

        const spans = await project.verifyLocations(
          file,
          text,
          pending.map((p) => p.location),
          signal
        );

        if (!this.current()) {
          return;
        }

        for (const [index, {candidate, source, map}] of pending.entries()) {
          const result = spans[index];
          if (result) {
            candidate.verified = {
              declaration: candidate.declaration,
              map,
              source,
              target: destination(file, text, result),
            };
          }
        }
      } catch {
        // An unavailable source or syntax check leaves just this group unmapped.
        signal.throwIfAborted();
      }
    }
  }
}

function deliver(
  project: ServerProject,
  view: RegistryView,
  signal: AbortSignal,
  files: NavigationHost,
  declarations: ReadonlyMap<string, NavigationInput>,
  candidates: readonly Candidate[],
  originRange: SourceRange,
  domain: symbol | undefined,
  previous: Cache | undefined
): ResolvedDefinition | undefined {
  if (signal.aborted || project.current() !== view) {
    return;
  }

  files.refreshBuffers();
  const targets = new Map<string, NavigationTarget>();
  const updates: Cache['entries'] = new Map();
  for (const {fallback, declaration, verified, key} of candidates) {
    let target = fallback;
    if (
      verified &&
      files.current(verified.map, declaration) &&
      files.current(verified.source, declaration)
    ) {
      target = verified.target;
      updates.set(key, {
        declaration: evidence(declaration),
        map: evidence(verified.map),
        source: evidence(verified.source),
        target,
      });
    }

    const identity = JSON.stringify([target.fileName, target.identifierRange]);
    if (!targets.has(identity)) {
      targets.set(identity, target);
    }
  }

  for (const [path, declaration] of declarations) {
    if (!files.current(declaration)) {
      return;
    }

    updates.set(path, evidence(declaration));
  }

  if (
    signal.aborted ||
    project.current() !== view ||
    files.cacheDomain !== domain ||
    !targets.size
  ) {
    return;
  }

  // Commit only after validating the entire response. A competing delivery
  // may already have published a replacement while syntax work was pending.
  if (domain && caches.get(project) === previous) {
    const entries: Cache['entries'] =
      entriesFor(previous, view, domain) ?? new Map();
    for (const [key, verified] of updates) {
      entries.delete(key);
      entries.set(key, verified);
      if (entries.size > 128) {
        entries.delete(entries.keys().next().value!);
      }
    }

    caches.set(project, {view: new WeakRef(view), domain, entries});
  }

  return {originRange, targets: [...targets.values()]};
}

/** Prepare a point definition on the project's own session. Call the returned
 * function synchronously after the host's final ownership and version checks. */
export async function resolveDefinition(
  project: ServerProject,
  fileName: string,
  offset: number,
  files: NavigationHost,
  signal: AbortSignal
): Promise<(() => ResolvedDefinition | undefined) | undefined> {
  signal.throwIfAborted();
  const initial = project.current();
  if (!initial) {
    return;
  }

  const query = () => project.templates.definition(fileName, offset, {signal});
  let definition = await query();
  signal.throwIfAborted();
  const view = project.current();
  if (
    !definition ||
    !view ||
    view.project.id !== initial.project.id ||
    view.snapshotId !== initial.snapshotId
  ) {
    return;
  }

  // Lazy enrichment can advance the generation. Reconfirm on that exact view
  // before requesting any host input, including a declaration stamp.
  if (view !== initial) {
    definition = await query();
    signal.throwIfAborted();
    if (!definition || project.current() !== view) {
      return;
    }
  }

  const domain = files.cacheDomain;
  const current = () => {
    signal.throwIfAborted();
    return project.current() === view && files.cacheDomain === domain;
  };

  const targets = [definition.target, ...(definition.additionalTargets ?? [])];
  const declarations = new Map<string, NavigationInput>();
  for (const target of targets) {
    if (!declarations.has(target.fileName)) {
      const input = files.declaration(target.fileName);
      if (!input) {
        return;
      }

      declarations.set(target.fileName, input);
    }
  }

  const previous = caches.get(project);
  const cache = entriesFor(previous, view, domain);
  const texts = new Map<string, string>();
  for (const [path, input] of declarations) {
    const text = await project.sourceText(path);
    if (!current() || text === undefined) {
      return;
    }

    // A stamp first captured after the point query can already describe a
    // newer disk version than the declaration in the leased program.
    const known = cache?.get(path);
    if (!known || !('stamp' in known) || !sameInput(known, input)) {
      const matches = await files.matches(input, text, signal);
      if (!current() || !matches) {
        return;
      }
    }

    texts.set(path, text);
  }

  for (const input of declarations.values()) {
    if (!files.current(input)) {
      return;
    }
  }

  const request = new NavigationRequest(files, cache, current);
  const candidates: Candidate[] = [];
  for (const target of targets) {
    const {fileName, range, identifierRange} = target;
    const text = texts.get(fileName)!;
    if (
      !identifierRange ||
      identifierRange.start < range.start ||
      identifierRange.end > range.end ||
      identifierRange.end <= identifierRange.start ||
      range.start < 0 ||
      range.end > text.length
    ) {
      continue;
    }

    const candidate: Candidate = {
      declaration: declarations.get(fileName)!,
      fallback: destination(fileName, text, {range, identifierRange}),
      key: JSON.stringify([fileName, range, identifierRange]),
    };

    candidates.push(candidate);
    if (
      candidates.length > 64 ||
      ('kind' in target && target.kind === 'stylesheet')
    ) {
      continue;
    }

    try {
      await request.prepare(candidate, text, target, identifierRange);
    } catch {
      // Unusable map or declined local input. Keep the canonical fallback.
    }

    if (!current()) {
      return;
    }
  }

  await request.verify(project, signal);
  if (!current()) {
    return;
  }

  const {originRange} = definition;
  return () =>
    deliver(
      project,
      view,
      signal,
      files,
      declarations,
      candidates,
      originRange,
      domain,
      previous
    );
}
