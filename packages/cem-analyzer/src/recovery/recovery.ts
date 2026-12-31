import {independentEntry} from './independent-entry.js';
import {inside} from './installed-paths.js';
import {countWork, readProgramSource} from '../work.js';
import {affectedRoot, declarationLimit} from './declaration-overflow.js';
import {graphUpdate} from '../graph/observed.js';
import {lookup} from '../graph/lookup.js';
import {collectSupplementary} from './program.js';
import {isDeepStrictEqual} from 'node:util';
import {dirname, relative, sep} from 'node:path';
import {
  forwardedName,
  ownsForwardedClass,
  plainEdge,
  plainReference,
  sameImportedParent,
  singleStar,
} from './forwarding.js';
import {stableBase, type ImportedBase} from './imported-subclasses.js';
import {InstalledFields, installedFields} from './installed-fields.js';
import {mixinInput, mixinExports} from './mixin.js';
import type {API, Checker, Program, RetainedSourceFile} from 'typescript/async';
import {NodeFlags, type SourceFile} from 'typescript/ast';
import {
  getImplementationFileName,
  getModuleSpecifiers,
  type ModuleGraph,
  type ModuleDependency,
} from '../graph/module-graph.js';
import {
  createFragment,
  declarationEvidence,
  mergeFragment,
  type MutableFragment,
  type ConfigurationWrite,
  type FrameworkStrategy,
} from '../strategies/abstract.js';
import {Artifacts, local} from './artifacts.js';
import {readManifest, hints, type Hint, type Manifest} from './manifest.js';
import {
  exportedClass,
  relativeModules,
  syntax,
  valueExport,
  type ModuleSyntax,
  type NamedImport,
  type Reference,
} from './syntax.js';
import {entry} from './resolution.js';
import {factorySources} from './factory-sources.js';
import {checkStaticCalls, type StaticOwner} from './static-setup.js';
import type {MemberConfiguration, MetadataOptions} from '../contracts.js';

/** A known static entry or uncertain ownership affects only its field
 * and alias. An opaque map can displace any decorator. */
function ownWrites(
  writes: readonly ConfigurationWrite[],
  own: ReadonlySet<string>
) {
  const fields = new Set<string>();
  const aliases = new Set<string>();
  for (const write of writes) {
    if (write.kind === 'map') continue;
    if (write.kind !== 'member') return [];
    const {memberName, origin, attribute} = write.configuration;
    if (origin === 'compiled-decorator' && own.has(memberName)) continue;
    fields.add(memberName);
    if ('name' in attribute) aliases.add(attribute.name);
    if (attribute.kind === 'unresolved') return [];
  }
  return writes.filter((write) => {
    if (write.kind !== 'member') return false;
    const {memberName, attribute} = write.configuration;
    return (
      !fields.has(memberName) &&
      !('name' in attribute && aliases.has(attribute.name))
    );
  });
}

const maxVisits = 4096;
interface Runtime {
  path?: string;
  status: 'read' | 'absent' | 'blocked';
  info?: ModuleSyntax;
}

type ForwardingCheck = (tooDeep?: boolean) => boolean;
interface BaseRoute {
  file: string;
  js: Runtime;
  depth: number;
}

export interface Owner {
  root: string;
  ambiguous?: boolean;
  /** Nested plain subclasses prove only the receiver's own compiled decorators. */
  ownDecorators?: ReadonlySet<string>;
  fragment: MutableFragment;
  status: Runtime['status'];
  hints: Map<string, Hint>;
  standalone?: ReturnType<typeof hints>['standalone'];
  manifestFile?: string;
  path: string;
  /** Established by matching the declaration and implementation export routes. */
  runtimeClass?: string;
}

/** One scope of resolved declarations. Only serializable metadata outlives the syntax leases. */
export class Recovery {
  readonly artifacts: Artifacts;
  readonly contributions = new Map<
    string,
    import('./returned-class.js').Contribution[]
  >();
  readonly owners = new Map<string, Owner>();
  private readonly visitedDeclarations = new Set<string>();
  private readonly limitedRoots = new Set<string>();

  get hasBindingEvidence() {
    return this.owners.size > 0 || this.limitedRoots.size > 0;
  }

  // Unvisited receivers and bases can still supply types. Observe their
  // declarations when used, without following any more runtime routes.
  observeLimitedDeclaration(id: string) {
    if (!this.limitedRoots.size) return false;
    const file = id.slice(0, id.lastIndexOf('#'));
    if (!getImplementationFileName(file)) return false;
    const root = affectedRoot(this.limitedRoots, file);
    if (!root) return false;
    if (this.watchDeclarations) this.artifacts.watchDeclaration(root, file);
    return true;
  }

  // Both successful and negative mixin decisions depend on the consumer's
  // type environment. Keep file keys, never symbols from a retired checker.
  private visits = 0;
  private reached = 0;
  private readonly checkerSources = new Set<string>();
  readonly origins = new WeakMap<
    MemberConfiguration | ConfigurationWrite,
    string
  >();

  private readonly api: API<boolean>;
  private readonly graph: ModuleGraph;
  private readonly conditions: readonly string[];
  private readonly watchDeclarations: boolean;
  private readonly collectFactories: boolean;
  factories: ReturnType<typeof factorySources>;
  private ready?: Promise<void>;
  private strategies: readonly FrameworkStrategy[] = [];
  private readonly byFile = new Map<string, string[]>();
  constructor(
    api: API<boolean>,
    graph: ModuleGraph,
    options: MetadataOptions,
    overlays: ReadonlyMap<string, string>,
    conditions: readonly string[],
    watchDeclarations: boolean,
    collectFactories: boolean
  ) {
    this.collectFactories = collectFactories;
    this.api = api;
    this.graph = graph;
    this.conditions = conditions;
    this.watchDeclarations = watchDeclarations;
    this.artifacts = new Artifacts(options, overlays);
  }

  dependsOnChecker(files?: ReadonlySet<string>) {
    return files
      ? !this.checkerSources.isDisjointFrom(files)
      : !!this.checkerSources.size;
  }

  /** A fresh proof can change inherited bindings without changing any artifact. */
  retainsProof(next: Recovery) {
    return this === next || !this.dependsOnChecker();
  }

  /** Reuse recovery through local routing changes only if the roots of
   * package traversal and the declaration graph are still identical. */
  samePackages(graph: ModuleGraph, previous: ModuleGraph) {
    if (!this.ready) return false;
    const visited = this.visitedDeclarations;
    const update = graphUpdate(previous, graph);
    const isEntry = (edge: ModuleDependency) =>
      !!edge.resolutionInputs?.length &&
      !!edge.resolvedFileName &&
      !edge.implementationFileName &&
      !edge.moduleSpecifier.startsWith('.') &&
      !this.strategies.some((strategy) =>
        strategy.isFrameworkModule?.(edge.moduleSpecifier)
      );
    // Usage affects reverse bindings, but it does not change installed
    // JavaScript, the package entry or the declaration it describes.
    function packageEdge(edge: ModuleDependency) {
      if (!edge.sideEffectOnly) return edge;
      const result = {...edge};
      delete result.sideEffectOnly;
      return result;
    }
    if (update) {
      // Only a changed declaration or a change in package entry points,
      // including their relative order, can affect the recovery traversal.
      const before = lookup(previous).modules;
      const after = lookup(graph).modules;
      const affected = new Set([...update.sources, ...update.moved]);
      const changed = [...affected].some((file) => {
        const old = before.get(file)?.dependencies;
        const current = after.get(file)?.dependencies;
        if (/\.d\.[cm]?ts$/i.test(file))
          return visited.has(file) && old !== current;
        const left = old?.filter(isEntry).map(packageEdge) ?? [];
        const right = current?.filter(isEntry).map(packageEdge) ?? [];
        return (
          (update.moved.has(file) && !!right.length) ||
          !isDeepStrictEqual(left, right)
        );
      });
      if (!changed) return true;
    }
    function inputs(graph: ModuleGraph) {
      countWork('packageModules', graph.modules.length);
      const entries = new Map<string, ModuleDependency>();
      const declarations = new Map<string, readonly ModuleDependency[]>();
      for (const module of graph.modules) {
        if (/\.d\.[cm]?ts$/i.test(module.fileName)) {
          if (visited.has(module.fileName))
            declarations.set(module.fileName, module.dependencies);
        } else {
          for (const edge of module.dependencies) {
            if (isEntry(edge)) {
              const key = JSON.stringify([
                edge.resolvedFileName,
                edge.moduleSpecifier,
                edge.resolutionMode,
              ]);
              if (!entries.has(key)) entries.set(key, packageEdge(edge));
            }
          }
        }
      }
      return {declarations, entries: [...entries.values()]};
    }
    return isDeepStrictEqual(inputs(graph), inputs(this.graph));
  }

  // Only independently scanned entries are detachable. No reference to the
  // previous recovery, program, lease or pending operation survives publication.
  private isolated = new Map<string, {visits: number; reached: number}>();

  private canTransfer() {
    return (
      !!this.ready &&
      !this.dependsOnChecker() &&
      !this.limitedRoots.size &&
      !this.contributions.size &&
      !this.factories
    );
  }

  async reconcileEntry(
    previous: Recovery,
    before: ModuleGraph,
    change: {added: string[]; removed: string[]},
    program: Program,
    checker: Checker,
    signal: AbortSignal
  ) {
    if (
      !previous.canTransfer() ||
      !isDeepStrictEqual(this.conditions, previous.conditions) ||
      !!change.added.length === !!change.removed.length
    )
      return false;
    signal.throwIfAborted();
    const adding = !!change.added.length;
    const files = new Set(adding ? change.added : change.removed);
    const route = adding
      ? independentEntry(before, this.graph, files)
      : independentEntry(this.graph, before, files);
    if (!route) return false;
    const {root, entry} = route;
    this.isolated = new Map(previous.isolated);
    if (adding) {
      for (const input of previous.artifacts.observations.values())
        if (
          input.root === root ||
          inside(input.root, root) ||
          inside(root, input.root)
        )
          return false;
      const declarations: SourceFile[] = [];
      for (const name of files) {
        const source = await readProgramSource(program, name);
        if (!source?.isDeclarationFile) return false;
        declarations.push(source);
      }
      await this.prepare(
        checker,
        program,
        declarations,
        previous.strategies,
        entry
      );
      if (
        !this.canTransfer() ||
        this.visits + previous.visits >= maxVisits ||
        this.reached + previous.reached >= declarationLimit ||
        [...this.artifacts.observations.values()].some(
          (input) => input.root !== root
        )
      )
        return false;
      this.isolated.set(root, {visits: this.visits, reached: this.reached});
    } else {
      const prior = this.isolated.get(root);
      if (!prior) return false;
      this.isolated.delete(root);
      this.strategies = previous.strategies;
      this.ready = Promise.resolve();
      this.visits = -prior.visits;
      this.reached = -prior.reached;
    }
    if (
      !this.artifacts.inheritObserved(
        previous.artifacts,
        adding ? undefined : root
      )
    )
      return false;
    this.visits += previous.visits;
    this.reached += previous.reached;
    for (const name of previous.visitedDeclarations)
      if (!files.has(name)) this.visitedDeclarations.add(name);
    for (const [name, ids] of previous.byFile)
      if (!files.has(name)) this.byFile.set(name, ids);
    for (const [id, owner] of previous.owners) {
      if (!adding && owner.root === root) continue;
      this.owners.set(id, owner);
      for (const write of owner.fragment.configurationWrites ?? [])
        this.origins.set(
          write.kind === 'member' ? write.configuration : write,
          id
        );
    }
    return true;
  }

  compatible(
    graph: ModuleGraph,
    changed: readonly string[],
    overlays: ReadonlyMap<string, string>
  ) {
    if (
      !this.ready ||
      changed.some((file) => /\.d\.[cm]?ts$/.test(file)) ||
      !this.artifacts.current(overlays)
    )
      return false;
    return (
      graph.modules.length === this.graph.modules.length &&
      graph.modules.every((m, i) => {
        const previous = this.graph.modules[i];
        return (
          m.fileName === previous.fileName &&
          (m.dependencies === previous.dependencies ||
            isDeepStrictEqual(m.dependencies, previous.dependencies))
        );
      })
    );
  }

  validate(
    overlays?: ReadonlyMap<string, string>,
    changed?: () => void,
    observation?: AbortSignal
  ) {
    if (this.artifacts.current(overlays, observation)) return;
    changed?.();
    throw new DOMException(
      'Dependency metadata changed during discovery.',
      'AbortError'
    );
  }
  async supplement(
    checker: Checker,
    program: Program,
    files: readonly SourceFile[],
    fragments: Map<string, MutableFragment>,
    strategies: readonly FrameworkStrategy[],
    selected?: ReadonlySet<string>
  ) {
    await this.prepare(checker, program, files, strategies);
    const ids = selected
      ? [...selected].flatMap((file) => this.byFile.get(file) ?? [])
      : this.owners.keys();
    for (const id of ids) {
      const {fragment} = this.owners.get(id)!;
      for (const write of fragment.configurationWrites ?? []) {
        this.origins.set(
          write.kind === 'member' ? write.configuration : write,
          id
        );
      }
      const target = fragments.get(id) ?? createFragment(fragment.declaration);
      const registrations = fragment.registrations.filter(
        (r) => r.strategy !== 'manifest' || !target.registrations.length
      );
      mergeFragment(target, {...fragment, registrations});
      fragments.set(id, target);
    }
  }
  private prepare(
    checker: Checker,
    program: Program,
    files: readonly SourceFile[],
    strategies: readonly FrameworkStrategy[],
    entry?: ModuleDependency
  ) {
    this.ready ??= this.scan(checker, program, files, strategies, entry).then(
      () => {
        for (const [id, {fragment}] of this.owners) {
          const {fileName} = fragment.declaration;
          const ids = this.byFile.get(fileName) ?? [];
          ids.push(id);
          this.byFile.set(fileName, ids);
        }
      }
    );
    return this.ready;
  }
  private async scan(
    checker: Checker,
    program: Program,
    files: readonly SourceFile[],
    strategies: readonly FrameworkStrategy[],
    onlyEntry?: ModuleDependency
  ) {
    this.strategies = strategies;
    const declarations = new Map<string, SourceFile>(
      files.filter((f) => f.isDeclarationFile).map((f) => [f.fileName, f])
    );
    if (!declarations.size) return;
    const graph = new Map(this.graph.modules.map((m) => [m.fileName, m]));
    const cache = new Map<string, ModuleSyntax>();
    const runtime = new Map<string, Runtime>();
    const returned = new InstalledFields();
    const implementations = new Map<string, string>();
    const leases: RetainedSourceFile[] = [];
    const store = this.artifacts;
    const api = this.api;
    const owners = this.owners;
    const unverified = new Map<string, Owner>();
    const verifiedBases = new Map<string, string>();
    const staticOwners = new Map<string, StaticOwner>();
    const manifests = new Map<string, Manifest>();
    // One barrel may expose many names from the same few files. Bound
    // distinct modules and named follow-ups separately from IO and bytes.
    const visitedFiles = new Set<string>();
    const observeDeclarations = this.watchDeclarations;
    function reach(root: string, file: string) {
      if (observeDeclarations && declarations.has(file))
        store.watchDeclaration(root, file);
      visitedFiles.add(file);
    }

    const seen = new Set<string>();
    const limitedRoots = this.limitedRoots;
    const deferred = new Map<
      string,
      {root: string; file: string; name: string; depth: number}
    >();
    // An erased name can only yield negative evidence here. Leave room
    // for independent value routes within the same scan and visit limits.
    function defer(root: string, file: string, name: string, depth: number) {
      const key = JSON.stringify([root, file, name]);
      const prior = deferred.get(key);
      if (prior) prior.depth = Math.min(prior.depth, depth);
      else if (deferred.size < maxVisits)
        deferred.set(key, {root, file, name, depth});
      else limitedRoots.add(root);
    }
    const exhausted = (file: string, root?: string) => {
      const stopped =
        seen.size >= maxVisits ||
        (visitedFiles.size >= declarationLimit && !visitedFiles.has(file));
      if (stopped && root) limitedRoots.add(root);
      return stopped;
    };
    const conditions = this.conditions;
    const blocked: Runtime = {status: 'blocked'};
    const missing: Runtime = {status: 'absent'};

    async function load(
      root: string,
      path: string | undefined,
      role: 'implementation' | 'evidence' = 'implementation'
    ): Promise<Runtime> {
      if (!path || !/\.[cm]?js$/.test(path)) return blocked;
      const read = store.read(root, path);
      if (read.status !== 'read') {
        return read.invalidPath ? blocked : {path, status: read.status};
      }

      let result = runtime.get(read.file);
      if (!result) {
        try {
          store.options.observe?.('parses');
          countWork('dependencyParses');
          const lease = await api.createSourceFile(read.file, read.text);
          leases.push(lease);
          const file = lease.sourceFile;
          result =
            file.flags & NodeFlags.ThisNodeOrAnySubNodesHasError
              ? {path, status: 'blocked'}
              : {path, status: 'read', info: syntax(file, strategies)};
        } catch {
          result = {path, status: 'blocked'};
        }
        runtime.set(read.file, result);
      }

      // An elided barrel can corroborate an export without making its
      // other imports or registrations part of the installed runtime.
      if (role === 'implementation' && result.info) {
        implementations.set(path, read.text);
      }
      return result.path === path ? result : {...result, path};
    }
    const visited = this.visitedDeclarations;
    function declared(file: string) {
      visited.add(file);
      const source = declarations.get(file);
      if (!source) return;
      const info = cache.get(file) ?? syntax(source, strategies);
      cache.set(file, info);
      return info;
    }

    // Two uses of one specifier can select different package conditions.
    // Use the declaring import or re-export, not the first matching spelling.
    function declarationEdge(file: string, ref: Reference) {
      const edges = graph.get(file)?.dependencies;
      if (!edges || !ref.from) {
        return;
      }
      const matches = edges.filter((edge) => edge.moduleSpecifier === ref.from);
      if (matches.length < 2) {
        return matches[0];
      }
      const source = declarations.get(file);
      if (!source || ref.position === undefined) {
        return;
      }
      const index = getModuleSpecifiers(source).findIndex(
        (specifier) => specifier.node.pos === ref.position
      );
      const edge = edges[index];
      return edge?.moduleSpecifier === ref.from ? edge : undefined;
    }

    const checkerSources = this.checkerSources;
    const signatureFor = mixinExports(checker, (file, specifier, name) => {
      checkerSources.add(file);
      const edges = graph
        .get(file)
        ?.dependencies.filter((e) => e.moduleSpecifier === specifier);
      const target = edges?.[0]?.resolvedFileName;
      if (
        !edges ||
        !target ||
        edges.some(
          (e) =>
            e.resolvedFileName !== target ||
            e.resolutionMode !== edges[0]!.resolutionMode
        )
      )
        return;
      const key = JSON.stringify(['mixin', target, name]);
      if (!seen.has(key)) {
        if (exhausted(target)) return;
        // A helper can be imported from another package. The resolver has
        // identified its exact declaration, not a package tree to explore.
        reach(dirname(target), target);
        seen.add(key);
      }
      visited.add(target);
      checkerSources.add(target);
      return declarations.get(target);
    });
    async function follow(root: string, js: Runtime, from: string | undefined) {
      if (!js.info) return js.status === 'absent' ? missing : blocked;
      if (!js.path || !from?.startsWith('.')) return blocked;
      const next = await load(root, local(root, dirname(js.path), from));
      return next.status === 'absent'
        ? {...next, status: 'blocked' as const}
        : next;
    }

    const referenceFiles = new Map<string, Set<string> | null>();
    function skipsBarrel(root: string, js: Runtime, barrel: string) {
      // A linked module can resolve the same relative spelling from a different directory.
      if (
        !js.path ||
        !js.info ||
        dirname(js.path) !== dirname(js.info.file.fileName)
      ) {
        return false;
      }

      const target = store.identity(root, barrel);
      if (!target || dirname(target) !== dirname(barrel)) {
        return false;
      }

      let references = referenceFiles.get(js.path);
      if (references === undefined) {
        references = new Set<string>();
        const dir = dirname(js.path);
        for (const from of relativeModules(js.info)) {
          const path = local(root, dir, from);
          const file = path && store.identity(root, path);
          if (!file) {
            references = null;
            break;
          }
          references.add(program.getCanonicalFileName(file));
        }
        referenceFiles.set(js.path, references);
      }
      return (
        references !== null &&
        !references.has(program.getCanonicalFileName(target))
      );
    }

    function installedPair(
      root: string,
      file: string,
      js: Runtime
    ): js is Runtime & {path: string; info: ModuleSyntax} {
      // The package itself can be linked. Do not follow a second link
      // between the requested declaration and the implementation.
      return (
        !!js.info &&
        js.path === js.info.file.fileName &&
        js.path === getImplementationFileName(file) &&
        !relative(root, file).split(sep).includes('node_modules') &&
        store.identity(root, file) === file
      );
    }

    async function namedStar(
      root: string,
      {file, js, depth}: BaseRoute,
      star: Pick<NamedImport, 'from' | 'position'>,
      eligible: ForwardingCheck,
      only?: string
    ) {
      if (!js.info) return;
      const name = forwardedName(js.info, star.from);
      if (
        !name ||
        (only !== undefined && name !== only) ||
        !eligible(depth >= 24) ||
        !installedPair(root, file, js)
      )
        return;
      const leaf = declarationEdge(file, {...star, name})?.resolvedFileName;
      const path = local(root, dirname(js.path), star.from);
      if (
        !leaf ||
        !path ||
        getImplementationFileName(leaf) !== path ||
        exhausted(leaf, root)
      )
        return;
      reach(root, leaf);
      const dts = declared(leaf);
      if (!ownsForwardedClass(dts, name)) return;

      // A rejected leaf must never contribute registrations or metadata
      // to another owner in the supplementary program.
      const candidate = await load(root, path, 'evidence');
      if (
        !installedPair(root, leaf, candidate) ||
        !ownsForwardedClass(candidate.info, name)
      )
        return;
      const jsInfo = candidate.info;
      const base = dts.bases.get(name);
      if (!base || dts.unsafe.has(base)) return;
      const intersection = dts.intersections.get(base);
      const parent = intersection ? dts.bases.get(base) : base;
      if (!parent) return;
      const actual = intersection
        ? await mixinInput(
            checker,
            intersection,
            jsInfo.classes.get(name)!,
            jsInfo,
            signatureFor,
            checkerSources
          )
        : jsInfo.bases.get(name);
      if (!actual || !sameImportedParent(dts, jsInfo, parent, actual)) return;
      if (exhausted(leaf, root)) return;
      return {file: leaf, name, path, info: candidate.info};
    }

    async function flattenedBase(
      root: string,
      source: BaseRoute,
      barrelFile: string,
      imported: NamedImport,
      route: string,
      directHeritage: boolean,
      importedSubclass: ImportedBase | undefined,
      eligible: ForwardingCheck
    ): Promise<BaseRoute | undefined> {
      const {file, js, depth} = source;
      const {from, name} = imported;
      const loaded = js.info?.sideEffects.includes(from);
      if (!js.path || (!loaded && !directHeritage && !importedSubclass)) {
        return;
      }

      if (depth + 2 > 24) {
        limitedRoots.add(root);
        eligible(true);
        return;
      }
      if (exhausted(barrelFile, root)) return;
      reach(root, barrelFile);
      const dts = declared(barrelFile);
      const declaration = valueExport(dts, name);
      const target = local(root, dirname(js.path), route);
      const star = loaded && !declaration && singleStar(dts);
      if (star) {
        const path = local(root, dirname(js.path), from);
        if (
          !path ||
          !/^\.\.?\//.test(from) ||
          !/^\.\.?\//.test(route) ||
          getImplementationFileName(barrelFile) !== path ||
          !js.info ||
          !plainEdge(js.info, from, 'effect')
        )
          return;
        const barrel = await load(root, path, 'evidence');
        const owner = await namedStar(
          root,
          {file: barrelFile, js: barrel, depth: depth + 1},
          star,
          eligible,
          name
        );
        if (
          !owner ||
          owner.path !== target ||
          (importedSubclass && !stableBase(owner.info, name, importedSubclass))
        )
          return;
        // The entire barrel is a single re-export. Both runtime imports
        // now reach this exact class and no other owner can be forwarded.
        await load(root, path);
        return {
          file: owner.file,
          js: await load(root, owner.path),
          depth: depth + 2,
        };
      }
      if (
        !target ||
        !declaration?.from?.startsWith('.') ||
        declaration.name !== name
      ) {
        return;
      }

      const barrel = await load(
        root,
        local(root, dirname(js.path), from),
        loaded ? 'implementation' : 'evidence'
      );
      const exported = valueExport(barrel.info, name);
      if (
        !barrel.path ||
        exported?.name !== name ||
        exported.from !== declaration.from ||
        local(root, dirname(barrel.path), exported.from) !== target
      ) {
        return;
      }
      // Check the export reached by the declaration and by the runtime.
      const leaf = declarationEdge(barrelFile, declaration)?.resolvedFileName;
      if (
        !leaf ||
        exhausted(leaf, root) ||
        getImplementationFileName(barrelFile) !==
          local(root, dirname(file), from) ||
        getImplementationFileName(leaf) !==
          local(root, dirname(barrelFile), declaration.from)
      ) {
        return;
      }
      reach(root, leaf);
      const owner = exportedClass(declared(leaf), name);
      if (!owner) {
        return;
      }

      const implementation = await load(root, target);
      if (
        exportedClass(implementation.info, name) !== owner ||
        (importedSubclass &&
          !stableBase(implementation.info, owner, importedSubclass))
      ) {
        return;
      }
      if (
        importedSubclass?.requiresSkippedBarrel &&
        !skipsBarrel(root, js, barrel.path)
      ) {
        return;
      }

      if (loaded) {
        // A real side-effect import can bring more registered owners into scope.
        return {file: barrelFile, js: barrel, depth: depth + 1};
      }
      return {file: leaf, js: implementation, depth: depth + 2};
    }

    // Check declaration identities lazily, only for routes leading to a
    // named star. A rejected wrapper must not suppress a later valid route.
    const rejectedRoutes = new Map<string, number>();
    async function visit(
      root: string,
      file: string,
      js: Runtime,
      depth: number,
      only?: string,
      localBase = false,
      via: ForwardingCheck = () => true
    ): Promise<void> {
      if (depth > 24 || exhausted(file)) {
        limitedRoots.add(root);
        if (depth > 24) via(true);
        return;
      }
      const key = JSON.stringify([file, js.path, js.status, only, localBase]);
      const eligible: ForwardingCheck = (tooDeep) => {
        if (tooDeep) limitedRoots.add(root);
        if (via(tooDeep) && !tooDeep && installedPair(root, file, js))
          return true;
        rejectedRoutes.set(key, tooDeep ? depth : Infinity);
        return false;
      };
      if (seen.has(key)) {
        const bound = rejectedRoutes.get(key);
        if (bound === undefined || depth >= bound || !eligible()) return;
        rejectedRoutes.delete(key);
        seen.add(JSON.stringify(['retry', key, depth]));
      } else seen.add(key);
      reach(root, file);
      const dts = declared(file);
      if (!dts) return;
      const dependency = (specifier: string) =>
        graph
          .get(file)
          ?.dependencies.find((e) => e.moduleSpecifier === specifier)
          ?.resolvedFileName;
      const selected =
        only &&
        (localBase ? {name: only, from: undefined} : dts.exports.get(only));
      const exports = only
        ? selected
          ? [[only, selected] as const]
          : []
        : dts.exports;
      for (const [exported, ref] of exports) {
        const target = localBase ? ref : js.info?.exports.get(exported);
        if (ref.from) {
          const next = declarationEdge(file, ref)?.resolvedFileName;
          if (
            !next ||
            !ref.from.startsWith('.') ||
            !local(root, dirname(file), ref.from)
          )
            continue;
          if (js.info && ref.typeOnly && !target) {
            defer(root, next, ref.name, depth + 1);
            continue;
          }
          await visit(
            root,
            next,
            await follow(
              root,
              js,
              target?.name === ref.name && target.from === ref.from
                ? target.from
                : undefined
            ),
            depth + 1,
            ref.name,
            false,
            (limit) =>
              plainReference(dts, valueExport(dts, exported)) &&
              plainReference(js.info, valueExport(js.info, exported)) &&
              eligible(limit)
          );
          continue;
        }
        const klass = dts.classes.get(ref.name);
        if (!klass || !klass.heritageClauses) continue;
        const evidence = declarationEvidence(klass);
        const valid =
          target &&
          !target.from &&
          target.name === ref.name &&
          !js.info?.unsafe.has(target.name) &&
          !js.info?.unsafe.has(exported);
        const cls = valid && js.info?.classes.get(target.name);
        const base = dts.bases.get(ref.name);
        let parent = base;
        let runtimeParent = js.info?.bases.get(ref.name);
        let ownDecorators: ReadonlySet<string> | undefined;
        let importedSubclass: ImportedBase | undefined;
        let mixinBase: string | undefined;
        let ambiguous = js.status === 'blocked' && !js.path;
        if (base && dts.unsafe.has(base)) ambiguous = true;
        if (base && dts.bases.has(base) && !dts.classes.has(base)) {
          parent = dts.bases.get(base);
          const intersection = dts.intersections.get(base);
          if (runtimeParent) runtimeParent = js.info?.bases.get(runtimeParent);
          else if (cls && js.info && intersection) {
            mixinBase = await mixinInput(
              checker,
              intersection,
              cls,
              js.info,
              signatureFor,
              checkerSources
            );
            runtimeParent = mixinBase;
            if (!ambiguous && depth < 24) {
              const fields = await installedFields(
                checker,
                program,
                intersection,
                cls,
                klass,
                checkerSources,
                dts,
                js.info,
                signatureFor,
                (from) => follow(root, js, from)
              );
              if (fields) {
                ownDecorators = fields.ownDecorators;
                importedSubclass =
                  'imported' in fields ? fields.imported : undefined;
                returned.add(evidence.id, fields.plans);
                runtimeParent = fields.base;
                if (fields.direct) {
                  mixinBase = fields.base;
                }
              }
            }
          }
          if (js.info && !runtimeParent) ambiguous = true;
        }
        const imp = parent ? dts.imports.get(parent) : undefined;
        const actual = runtimeParent
          ? js.info?.imports.get(runtimeParent)
          : undefined;
        // A forwarded argument must identify the same kind of binding.
        // An independent visit can already have supplied facts for the base.
        if (mixinBase && parent) {
          const matchingBinding = imp
            ? actual && !actual.typeOnly
            : dts.classes.has(parent) && js.info?.classes.has(mixinBase);
          if (!matchingBinding || dts.unsafe.has(parent)) {
            ambiguous = true;
          }
        }

        // Ambient heritage can use an import type. Only the installed
        // implementation must import a value to extend it.
        if (
          imp?.from.startsWith('.') &&
          js.info &&
          (!actual ||
            actual.typeOnly ||
            actual.name !== imp.name ||
            !actual.from.startsWith('.') ||
            !runtimeParent ||
            js.info.unsafe.has(runtimeParent))
        ) {
          ambiguous = true;
        }
        // Establish the declaring base before interpreting a subclass static map.
        // An unregistered base need not be exported from its own module.
        if (parent && dts.classes.has(parent)) {
          if (js.info && parent !== runtimeParent) ambiguous = true;
          await visit(
            root,
            file,
            ambiguous ? blocked : js,
            depth + 1,
            parent,
            true,
            eligible
          );
        } else if (imp?.from.startsWith('.')) {
          const next = local(root, dirname(file), imp.from)
            ? declarationEdge(file, imp)?.resolvedFileName
            : undefined;
          const route = cls && !ambiguous ? actual?.from : undefined;
          let target: BaseRoute | undefined;
          if (route && route !== imp.from) {
            if (next) {
              target = await flattenedBase(
                root,
                {file, js, depth},
                next,
                imp,
                route,
                parent === base,
                importedSubclass,
                (limit) =>
                  plainReference(dts, imp) &&
                  plainReference(js.info, actual) &&
                  eligible(limit)
              );
            }
            if (!target) {
              ambiguous = true;
            }
          }
          if (importedSubclass && !next) ambiguous = true;
          if (next) {
            target ??= {
              file: next,
              js: await follow(root, js, ambiguous ? undefined : route),
              depth: depth + 1,
            };
            if (importedSubclass && route === imp.from) {
              const exported = exportedClass(declared(next), imp.name);
              if (
                !exported ||
                getImplementationFileName(next) !== target.js.path ||
                exportedClass(target.js.info, imp.name) !== exported ||
                !stableBase(target.js.info, exported, importedSubclass)
              )
                ambiguous = true;
            }
            await visit(
              root,
              target.file,
              target.js,
              target.depth,
              imp.name,
              false,
              eligible
            );
          }
        } else if (imp?.from && !imp.from.startsWith('.') && !ambiguous) {
          if (
            actual &&
            (actual.from !== imp.from || actual.name !== imp.name)
          ) {
            ambiguous = true;
          } else {
            const edge = declarationEdge(file, imp);
            if (edge) await visitPackage(edge, depth + 1, imp.name);
          }
        }
        // Keep a gap only if no other entry independently reaches this owner.
        if (
          (js.status === 'blocked' && !js.path) ||
          (ambiguous && rejectedRoutes.has(key))
        ) {
          unverified.set(evidence.id, {
            root,
            fragment: createFragment(evidence),
            ambiguous: true,
            status: 'blocked',
            path: getImplementationFileName(file)!,
            hints: new Map(),
          });
          continue;
        }
        const matched = cls && !ambiguous && js.info;
        const fragment = createFragment(evidence);
        const path = js.path ?? getImplementationFileName(file)!;
        if (matched && cls) {
          const key = path + '#' + ref.name;
          if (mixinBase && !ownDecorators) verifiedBases.set(key, mixinBase);
          staticOwners.set(key, {
            node: cls,
            setup: matched.setup.get(ref.name),
          });
        }
        const manifest = manifests.get(root);
        const {fields, standalone, registrations} = hints(
          manifest,
          path,
          ref.name
        );
        if (!localBase && js.status === 'absent')
          fragment.registrations.push(...registrations);
        const previous = owners.get(evidence.id);
        if (previous && (previous.path !== path || previous.root !== root)) {
          owners.set(evidence.id, {
            root,
            fragment: createFragment(evidence),
            ambiguous: true,
            status: 'blocked',
            path,
            hints: fields,
          });
        } else if (
          !previous ||
          (previous.status === 'absent' && !previous.ambiguous && js.path)
        ) {
          owners.set(evidence.id, {
            root,
            ambiguous,
            ...(manifest && js.status === 'absent'
              ? {standalone, manifestFile: manifest.file}
              : {}),
            fragment,
            ...(matched && {
              runtimeClass: ref.name,
              ...(ownDecorators && {ownDecorators}),
            }),
            status: matched
              ? 'read'
              : js.status === 'absent'
                ? 'absent'
                : 'blocked',
            path,
            hints: fields,
          });
        }
      }
      if (localBase) return;
      for (const from of js.info?.sideEffects ?? []) {
        if (from.startsWith('.') && !dts.sideEffects.includes(from))
          await follow(root, js, from);
      }
      for (const from of dts.sideEffects) {
        const next = dependency(from);
        if (!from.startsWith('.') || !local(root, dirname(file), from))
          continue;
        if (!next) {
          if (js.info?.sideEffects.includes(from)) await follow(root, js, from);
          continue;
        }
        await visit(
          root,
          next,
          await follow(
            root,
            js,
            js.info?.sideEffects.includes(from) ? from : undefined
          ),
          depth + 1,
          undefined,
          false,
          (limit) =>
            !!js.info &&
            plainEdge(js.info, from, 'effect') &&
            plainEdge(dts, from, 'effect') &&
            eligible(limit)
        );
      }
      for (const from of dts.stars) {
        const next = dependency(from);
        if (!next || !from.startsWith('.') || !local(root, dirname(file), from))
          continue;
        const runtimeFrom = js.info?.stars.includes(from) ? from : undefined;
        const star = !runtimeFrom && singleStar(dts);
        if (star) {
          const owner = await namedStar(
            root,
            {file, js, depth},
            star,
            eligible,
            only
          );
          if (owner) {
            await visit(
              root,
              owner.file,
              await load(root, owner.path),
              depth + 1,
              owner.name
            );
            continue;
          }
        }
        await visit(
          root,
          next,
          await follow(root, js, runtimeFrom),
          depth + 1,
          only,
          false,
          (limit) =>
            !!js.info &&
            plainEdge(js.info, from, 'star') &&
            plainEdge(dts, from, 'star') &&
            eligible(limit)
        );
      }
    }
    const publicEntries: ModuleDependency[] | undefined = this.collectFactories
      ? []
      : undefined;
    async function visitPackage(
      edge: ModuleDependency,
      depth: number,
      only?: string
    ) {
      const file = edge.resolvedFileName;
      if (
        !file ||
        !declarations.has(file) ||
        edge.implementationFileName ||
        !edge.resolutionInputs?.length ||
        edge.moduleSpecifier.startsWith('.') ||
        strategies.some((strategy) =>
          strategy.isFrameworkModule?.(edge.moduleSpecifier)
        )
      )
        return;
      if (depth > 24 || exhausted(file)) {
        limitedRoots.add(dirname(edge.resolutionInputs[0]));
        return;
      }
      if (depth === 0 && publicEntries) {
        publicEntries.push(edge);
      }

      const info = declared(file);
      if (
        !info ||
        (!info.sideEffects.some((s) => s.startsWith('.')) &&
          !info.stars.some((s) => s.startsWith('.')) &&
          ![...info.exports.values()].some(
            (e) =>
              e.from?.startsWith('.') ||
              info.classes.get(e.name)?.heritageClauses
          ))
      )
        return;
      const resolved = entry(store, edge, conditions);
      if (!resolved) return;
      const {root, pkg} = resolved;
      if (!manifests.has(root))
        manifests.set(root, readManifest(store, root, pkg));
      const js = resolved.absent ? missing : await load(root, resolved.runtime);
      await visit(root, file, js, depth, only);
    }

    try {
      if (onlyEntry) await visitPackage(onlyEntry, 0);
      else {
        const processed = new Set<string>();
        for (const module of this.graph.modules) {
          if (declarations.has(module.fileName)) continue;
          for (const edge of module.dependencies) {
            if (
              !edge.resolutionInputs?.length ||
              edge.moduleSpecifier.startsWith('.')
            )
              continue;
            const key = JSON.stringify([
              edge.resolvedFileName,
              edge.moduleSpecifier,
              edge.resolutionMode,
            ]);
            if (processed.has(key)) continue;
            processed.add(key);
            await visitPackage(edge, 0);
          }
        }
      }
      for (const {root, file, name, depth} of deferred.values()) {
        await visit(root, file, blocked, depth, name);
      }
      for (const [id, owner] of unverified) {
        if (!owners.has(id)) owners.set(id, owner);
      }
      if ([...owners.values()].some((owner) => owner.status === 'read')) {
        const rejected = new Set<string>();
        const incomplete = new Set<string>();
        const facts = await collectSupplementary(
          api,
          implementations,
          strategies,
          {
            verifiedBases,
            factoryCalls: returned.calls,
            verifyHeritage(ancestors) {
              checkStaticCalls(staticOwners, ancestors, strategies, rejected);
            },
            canInheritSupplement(id) {
              // A missing decorator fact does not disprove the class's
              // verified heritage or a child's independent property map.
              return staticOwners.has(id) && !rejected.has(id);
            },
            rejectSupplement(id, reason) {
              (reason === 'identity' ? rejected : incomplete).add(id);
            },
            readSupplement(file, specifier) {
              const origin = store.observations.get(file);
              if (
                origin?.supplement?.result.status !== 'read' ||
                !/^\.\.?\//.test(specifier)
              )
                return;
              const {
                root,
                supplement: {
                  result: {file: canonical},
                },
              } = origin;
              if (dirname(canonical) !== dirname(file)) return;
              const path = local(root, dirname(canonical), specifier);
              if (!path || !/\.[cm]?js$/.test(path)) return;
              const result = store.read(root, path);
              return result.status === 'read' ? result.text : undefined;
            },
          }
        );
        for (const owner of owners.values()) {
          if (owner.status !== 'read') continue;
          const declaration = owner.fragment.declaration;
          const id = owner.path + '#' + declaration.exportName;
          if (rejected.has(id)) {
            owner.status = 'blocked';
            owner.ambiguous = true;
            continue;
          }
          if (incomplete.has(id)) owner.status = 'blocked';
          if (!incomplete.has(id)) {
            const fields = returned.contributions(
              declaration.id,
              facts,
              rejected,
              incomplete
            );
            if (fields.length) {
              this.contributions.set(declaration.id, fields);
              for (const {configuration} of fields) {
                this.origins.set(configuration, configuration.owner!);
              }
            }
          }
          const fragment = facts.get(id);
          if (!fragment) continue;
          let scoped;
          if (owner.ownDecorators) {
            owner.status = 'blocked';
            if (incomplete.has(id)) continue;
            scoped = ownWrites(
              fragment.configurationWrites ?? [],
              owner.ownDecorators
            );
          }
          mergeFragment(owner.fragment, {
            ...fragment,
            ...(scoped && {configurationWrites: scoped, attributes: []}),
            declaration,
            members: [],
            events: [],
          });
        }
      }
      if (publicEntries?.length) {
        this.factories = factorySources(
          store,
          conditions,
          publicEntries,
          cache,
          runtime,
          declarationEdge,
          observeDeclarations
        );
      }
    } finally {
      this.visits = seen.size;
      this.reached = visitedFiles.size;
      store.releaseText();
      await Promise.all(leases.map((l) => l.dispose()));
    }
  }
}
