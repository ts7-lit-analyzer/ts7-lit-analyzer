import {createHash, randomUUID} from 'node:crypto';
import {dirname, join} from 'node:path';
import {
  ModuleKind,
  ModuleResolutionKind,
  type API,
  type Program,
  type RawCompilerOptions,
} from 'typescript/async';
import {
  isExternalModule,
  isImportDeclaration,
  isStringLiteralLikeNode,
} from 'typescript/ast';
import {mapInBatches} from '../batches.js';
import type {MetadataOptions} from '../contracts.js';
import {Artifacts} from '../recovery/artifacts.js';
import {inside} from '../recovery/installed-paths.js';
import {readManifest} from '../recovery/manifest.js';
import {readProgramFormat, readProgramSource} from '../work.js';
import {nodeResolution} from '../graph/module-graph.js';
import {
  ancestors,
  canonical,
  directPackages,
  packageAt,
  publicEntries,
  type PublicEntry,
} from './dependency-entries.js';
import {componentExports, registeredOwner} from './component-exports.js';
import {dependencyModules, type ModuleClosure} from './dependency-modules.js';

const noticeThreshold = 1024;
const pathLimit = 4096;
export interface DependencyLimit {
  readonly provider: string;
  readonly paths: number;
  readonly truncated: boolean;
}
type Evidence = 'registration' | 'manifest' | 'map' | 'conditional' | 'name';
interface Entry extends PublicEntry {
  graph: ModuleClosure;
  types: ModuleClosure;
}
interface Candidate {
  provider: string;
  root: string;
  kind: Evidence;
  site: string;
  owner: string;
  entries: Entry[];
  complete: boolean;
  routeComplete: boolean;
  patterns: string[];
}

export interface DependencyChoice {
  readonly source: string;
  readonly revision?: string;
  readonly reason?: 'unverified' | 'incomplete' | 'reachable';
  readonly specifier?: string;
  readonly evidence?: 'registration' | 'manifest' | 'map';
}

export class DependencyCatalog {
  private observation: AbortSignal | undefined;
  watched(signal: AbortSignal) {
    if (this.owner) this.observation = signal;
  }
  private readonly revisions = new WeakMap<Program, string>();
  revision(program: Program, file: string, tag: string) {
    let id = this.revisions.get(program);
    if (!id) {
      id = randomUUID();
      this.revisions.set(program, id);
    }
    return createHash('sha256')
      .update(JSON.stringify([id, file, tag]))
      .digest('hex');
  }
  readonly limits: DependencyLimit[] = [];
  readonly tags = new Map<string, Candidate[]>();
  readonly entries = new Map<string, Entry>();
  private readonly packages: DependencyCatalog[] = [];
  include(pkg: DependencyCatalog) {
    this.packages.push(pkg);
    this.limits.push(...pkg.limits);
    for (const [tag, candidates] of pkg.tags)
      this.tags.set(tag, [...(this.tags.get(tag) ?? []), ...candidates]);
    for (const [name, entry] of pkg.entries) this.entries.set(name, entry);
  }
  owner?: string;
  readonly store: Artifacts;
  private readonly paths = new Map<string, string | undefined>();
  constructor(store: Artifacts) {
    this.store = store;
  }
  observe(path: string) {
    const target = canonical(path);
    this.paths.set(path, target);
    return target;
  }
  current(overlays: ReadonlyMap<string, string>, verifyRoute = false): boolean {
    // A package that previously had no matching tag can gain a competing
    // registration before its watch event arrives.
    if (
      !verifyRoute &&
      this.observation &&
      !this.observation.aborted &&
      !this.store.options.allowRead
    )
      return true;
    const valid =
      this.currentConsumer(overlays) &&
      this.packages.every((pkg) => pkg.current(overlays));
    if (!valid) this.observation = undefined;
    return valid;
  }
  private currentConsumer(overlays: ReadonlyMap<string, string>) {
    for (const [path, value] of this.paths) {
      if (canonical(path) !== value) return false;
    }
    return this.store.current(overlays);
  }
  files(projectRoot: string): string[] {
    // A package-less consumer can probe all the way to the filesystem root.
    // Keep those misses for validation without watching unrelated ancestors.
    const scope = this.owner ?? projectRoot;
    return [
      ...this.store.files().filter((path) => inside(scope, path)),
      ...[...this.paths]
        .filter(([path, target]) => target || inside(scope, path))
        .map(([path]) => path),
      ...this.packages.flatMap((pkg) => pkg.store.files()),
    ];
  }
  async prepare(
    api: API<boolean>,
    root: string,
    provider: string,
    conditions: Set<string>,
    signal?: AbortSignal
  ) {
    const pkg = packageAt(this.store, root);
    if (!pkg || pkg.name !== provider) return;
    const manifest = readManifest(this.store, root, pkg);
    const selection = publicEntries(root, provider, pkg, conditions);
    const scan = dependencyModules(api, this.store, root, signal);
    const entries: Entry[] = [];
    const sites = new Map<string, Candidate>();
    const add = (
      tag: string,
      owner: string,
      kind: Evidence,
      site: string,
      offset?: number
    ) => {
      if (!/^[a-z][a-z0-9._-]*-[a-z0-9._-]*$/.test(tag)) return;
      const key = JSON.stringify([tag, owner, kind, site, offset]);
      if (sites.has(key)) return;
      const candidate = {
        provider,
        root,
        kind,
        site,
        owner,
        entries,
        complete: selection.complete && !selection.patterns.length,
        routeComplete: selection.complete,
        patterns: selection.patterns,
      };
      sites.set(key, candidate);
      const list = this.tags.get(tag) ?? [];
      list.push(candidate);
      this.tags.set(tag, list);
    };
    for (const [key, records] of manifest?.registrations ?? []) {
      for (const record of records) {
        const modules = manifest?.definitionSites.get(record.tagName);
        if (modules?.size) {
          for (const site of modules)
            add(record.tagName, key, 'manifest', site);
        } else add(record.tagName, key, 'name', key.split('#')[0]);
      }
    }

    for (const entry of selection.entries) {
      signal?.throwIfAborted();
      if (this.store.truncated) break;
      const graph = await scan(entry.runtime);
      const types = await scan(
        entry.declaration ?? entry.runtime.replace(/\.([cm]?)js$/, '.d.$1ts'),
        true
      );

      const data = {...entry, graph, types};
      entries.push(data);
      this.entries.set(entry.specifier, data);
      for (const closure of [graph, types]) {
        for (const [site, module] of closure.modules) {
          for (const {tag, name, kind, offset} of module.sites) {
            if (closure === types && kind !== 'map') continue;
            add(tag, name, kind, site, offset);
          }
        }
      }
    }
    // A hidden definition can still establish a registration, never a public
    // route. Its imports may contain another registration for that same tag.
    if (pkg.exports !== undefined) {
      for (const [tag, modules] of manifest?.definitionSites ?? []) {
        let incomplete = false;
        for (const site of modules) {
          if (this.store.truncated) break;
          if (!/\.[cm]?[jt]s$/.test(site)) {
            incomplete = true;
            continue;
          }
          if (entries.some((entry) => entry.graph.modules.has(site))) continue;
          const graph = await scan(site);
          incomplete ||= graph.incomplete;
          for (const [path, module] of graph.modules) {
            for (const record of module.sites) {
              if (record.tag === tag && record.kind !== 'map')
                add(tag, record.name, record.kind, path, record.offset);
            }
          }
        }
        if (incomplete)
          for (const candidate of this.tags.get(tag) ?? []) {
            candidate.complete = false;
            candidate.routeComplete = false;
          }
      }
    }
    const paths = this.store.observations.size;
    if (paths >= noticeThreshold)
      this.limits.push({provider, paths, truncated: this.store.truncated});
    if (
      this.store.truncated ||
      entries.some((entry) => entry.graph.incomplete)
    ) {
      const blocked =
        this.store.truncated ||
        entries.some(
          ({graph}) =>
            graph.localIncomplete ||
            Array.from(graph.external).some(
              (edge) => edge === provider || edge.startsWith(provider + '/')
            )
        );
      for (const candidate of sites.values()) {
        candidate.complete = false;
        if (blocked) candidate.routeComplete = false;
      }
    }
  }

  choice(tag: string) {
    const candidates = this.tags.get(tag);
    if (!candidates) return;
    const roots = new Set(candidates.map((item) => item.root));
    if (
      roots.size !== 1 ||
      candidates.some(
        (item) => !item.routeComplete || item.kind === 'conditional'
      )
    )
      return;
    const runtime = candidates.filter((item) => item.kind === 'registration');
    const definitions = candidates.filter((item) => item.kind === 'manifest');
    const maps = candidates.filter((item) => item.kind === 'map');
    const selected = runtime.length
      ? runtime
      : definitions.length
        ? definitions
        : maps;
    if (selected.length !== 1) return;
    const [item] = selected;
    const {entries, kind, site} = item;
    if (kind === 'name' || kind === 'conditional') return;
    if (kind === 'map' && candidates.some((candidate) => !candidate.complete))
      return;
    if (definitions.length > 1) return;
    const registered =
      kind === 'registration'
        ? entries.find((entry) => entry.graph.modules.has(site))
        : undefined;
    if (kind === 'registration' && !registered) return;
    const identity = registered
      ? registeredOwner(registered.graph, site, item.owner)
      : item.owner;
    if (!identity) return;
    const owner = identity.split('#').at(-1)!;
    const classFile =
      kind === 'map' ? site : identity.slice(0, identity.lastIndexOf('#'));
    if (
      maps.some((map) => map.owner !== owner) ||
      definitions.some((def) => def.owner !== identity)
    )
      return;
    const eligible = entries.filter((entry) => {
      if (kind === 'map') return entry.types.modules.has(site);
      if (definitions.some((def) => def.site === entry.runtime)) return true;
      if (entry.runtime === site) return true;
      if (
        !entry.graph.modules.has(site) &&
        !definitions.some((def) => entry.graph.modules.has(def.site))
      )
        return false;
      return componentExports(entry.graph, entry.runtime, identity);
    });
    if (eligible.length !== 1) return;
    const [entry] = eligible;
    if (!entry.graph.modules.has(entry.runtime)) return;
    for (const pattern of item.patterns) {
      const [prefix, suffix] = pattern.split('*');
      if (
        [
          site,
          classFile,
          entry.runtime,
          ...definitions.map((def) => def.site),
        ].some((path) =>
          suffix === undefined
            ? path === prefix
            : path.startsWith(prefix) && path.endsWith(suffix)
        )
      )
        return;
    }
    if (kind === 'registration' && !entry.graph.modules.has(site)) return;
    if (
      kind === 'map' &&
      (classOnly(entry.graph) ||
        entries.some((other) => other.types.incomplete && other.declaration))
    )
      return;
    return {entry, kind};
  }
}

function classOnly(graph: ModuleClosure) {
  let found = false;
  for (const module of graph.modules.values()) {
    if (module.classOnly) found = true;
    else if (!module.forwardsOnly) return false;
  }
  return found;
}

async function registrationImportMode(program: Program, file: string) {
  const source = await readProgramSource(program, file);
  if (!source || source.isDeclarationFile || !isExternalModule(source)) return;
  for (const statement of source.statements) {
    if (
      !isImportDeclaration(statement) ||
      statement.importClause?.phaseModifier
    )
      continue;
    const specifier = statement.moduleSpecifier;
    if (!isStringLiteralLikeNode(specifier)) return;
    return program.getModeForUsageLocation(file, specifier);
  }

  const options = program.getProject().parsedCommandLine.options;
  if (nodeResolution(options)) return readProgramFormat(program, file);

  // Bundler can report an implied CommonJS format for an ordinary .ts
  // module even though a side-effect import selects the import condition.
  const {module, moduleResolution} = options;
  if (
    (moduleResolution !== undefined &&
      moduleResolution !== ModuleResolutionKind.Bundler) ||
    (options.resolvePackageJsonExports === false &&
      options.resolvePackageJsonImports === false) ||
    /\.c[jt]s$/.test(file)
  )
    return;
  const esm =
    module !== undefined &&
    module >= ModuleKind.ES2015 &&
    module <= ModuleKind.ESNext;
  return esm || module === ModuleKind.Preserve ? ModuleKind.ESNext : undefined;
}

export class DependencyTags {
  private readonly api: API<boolean>;
  overlays: ReadonlyMap<string, string>;
  private readonly catalogs = new Map<string, Promise<DependencyCatalog>>();
  options: MetadataOptions = {};
  constructor(api: API<boolean>, overlays: ReadonlyMap<string, string>) {
    this.api = api;
    this.overlays = overlays;
  }
  private readonly packages = new Map<string, Promise<DependencyCatalog>>();
  private async installed(
    root: string,
    name: string,
    conditions: Set<string>,
    signal?: AbortSignal
  ) {
    const key = JSON.stringify([root, name, ...conditions]);
    const existing = this.packages.get(key);
    if (existing) {
      const pkg = await existing;
      if (pkg.current(this.overlays)) return pkg;
      if (this.packages.get(key) !== existing) return this.packages.get(key)!;
    }
    const pkg = new DependencyCatalog(
      new Artifacts(this.options, this.overlays, undefined, {
        pathLimit,
        includeSources: true,
      })
    );
    const result = pkg
      .prepare(this.api, root, name, conditions, signal)
      .then(() => {
        pkg.store.releaseText();
        return pkg;
      });
    this.packages.set(key, result);
    try {
      return await result;
    } catch (error) {
      if (this.packages.get(key) === result) this.packages.delete(key);
      throw error;
    }
  }
  private async build(
    dir: string,
    conditions: Set<string>,
    signal?: AbortSignal
  ) {
    const store = new Artifacts(this.options, this.overlays);
    const catalog = new DependencyCatalog(store);
    const dirs = ancestors(dir);
    for (const folder of dirs) {
      const pkg = packageAt(store, folder);
      if (!pkg) continue;
      catalog.owner = folder;

      const packages = await mapInBatches(
        [...directPackages(pkg)],
        4,
        async (name) => {
          signal?.throwIfAborted();
          for (const parent of dirs) {
            const root = catalog.observe(join(parent, 'node_modules', name));
            if (root) return this.installed(root, name, conditions, signal);
          }
          return undefined;
        }
      );
      for (const installed of packages)
        if (installed) catalog.include(installed);

      break;
    }
    store.releaseText();
    return catalog;
  }
  async forFile(program: Program, file: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const dir = dirname(file);
    const options = program.getCompilerOptions();
    const node = nodeResolution(program.getProject().parsedCommandLine.options);
    const mode = node ? await readProgramFormat(program, file) : options.module;
    const conditions = new Set([
      'default',
      ...(node ? ['node'] : []),
      mode === ModuleKind.CommonJS ? 'require' : 'import',
      ...(options.customConditions ?? []).filter(
        (condition) => condition !== 'types'
      ),
    ]);
    const key = JSON.stringify([dir, ...conditions]);
    const existing = this.catalogs.get(key);
    if (existing) {
      const catalog = await existing;
      if (catalog.current(this.overlays)) return catalog;
      if (this.catalogs.get(key) !== existing) return this.catalogs.get(key)!;
    }
    const result = this.build(dir, conditions, signal).then((catalog) => {
      signal?.throwIfAborted();
      if (!catalog.current(this.overlays))
        throw new DOMException(
          'Dependency inputs changed during discovery.',
          'AbortError'
        );
      return catalog;
    });
    this.catalogs.set(key, result);
    try {
      return await result;
    } catch (error) {
      if (this.catalogs.get(key) === result) this.catalogs.delete(key);
      throw error;
    }
  }

  validRoute(catalog: DependencyCatalog) {
    return catalog.current(this.overlays, true);
  }
  valid(catalog: DependencyCatalog) {
    return catalog.current(this.overlays);
  }
  async resolve(
    program: Program,
    file: string,
    catalog: DependencyCatalog,
    tag: string
  ) {
    const choice = catalog.choice(tag);
    if (!choice) return;
    const {entry, kind} = choice;
    const path = await this.resolveEntry(program, file, entry.specifier);
    if (
      !path ||
      (path !== entry.runtime &&
        path !== entry.declaration &&
        !entry.types.modules.has(path))
    )
      return;
    if (!catalog.current(this.overlays)) return;
    return {
      specifier: entry.specifier,
      evidence: kind,
      revision: catalog.revision(program, file, tag),
    };
  }

  async localImport(
    program: Program,
    file: string,
    specifier: string,
    target: string,
    declaration: string,
    catalog: DependencyCatalog
  ) {
    for (const path of [target, declaration]) {
      if (path.includes('/node_modules/') || canonical(path) !== path)
        return false;
      if (catalog.owner && !inside(catalog.owner, path)) return false;
      for (const dir of ancestors(dirname(path))) {
        if (dir === catalog.owner || dir === dirname(file)) break;
        const pkg = catalog.store.read(dir, join(dir, 'package.json'));
        if (pkg.status !== 'absent') return false;
      }
    }
    const resolved = await this.resolveEntry(program, file, specifier);
    return resolved === target;
  }

  private async resolveEntry(
    program: Program,
    file: string,
    specifier: string
  ) {
    const mode = await registrationImportMode(program, file);
    if (mode !== ModuleKind.ESNext) return;
    const resolver = await this.api.createModuleResolver(
      program.getProject().parsedCommandLine.options as RawCompilerOptions
    );
    try {
      const answer = await resolver.resolveModuleName(
        specifier,
        dirname(file),
        mode
      );
      const name = answer.resolvedModule?.resolvedFileName;
      if (!name) return;
      return canonical(name);
    } finally {
      await resolver.dispose();
    }
  }
}
