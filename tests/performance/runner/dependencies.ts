import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {parseAllDocuments} from 'yaml';

export const discoveryNames = ['cem-analyzer', 'cem-analyzer-ts7'] as const;

export function discoveryIdentity(hasFolder: (folder: string) => boolean) {
  const matches = discoveryNames.filter((name) =>
    hasFolder('packages/' + name)
  );
  assert.equal(matches.length, 1, 'Expected exactly one discovery package');
  const name = matches[0];
  return {name, folder: 'packages/' + name, id: '@ts7-lit-analyzer/' + name};
}

export function productNames(discovery: string) {
  return [discovery, 'analyzer-core', 'analyzer-cli', 'vscode-extension'];
}
type Entry = {specifier: string; version: string};
type Importer = {
  dependencies?: Record<string, Entry>;
  devDependencies?: Record<string, Entry>;
  optionalDependencies?: Record<string, Entry>;
};
type Snapshot = {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};
type Lock = {
  lockfileVersion: string;
  importers: Record<string, Importer>;
  packages: Record<string, {resolution?: {integrity?: string}}>;
  snapshots: Record<string, Snapshot>;
};

export type Manifest = {
  name: string;
  version?: string;
  packageManager?: string;
  peerDependencies?: Record<string, string>;
  testContracts?: Record<string, unknown> | null;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

export function manifest(root: string, folder: string): Manifest {
  return JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8'));
}

export function readLock(file: string): Lock {
  // pnpm 12 puts its own executable in a separate YAML document.
  const documents = parseAllDocuments(readFileSync(file, 'utf8'));
  const document = documents.at(-1);
  assert.ok(
    document && documents.every((item) => !item.errors.length),
    'Invalid pnpm lockfile'
  );
  const lock: Lock = document.toJS();
  assert.ok(
    lock?.lockfileVersion === '9.0' &&
      lock.snapshots &&
      lock.packages &&
      lock.importers?.['.'],
    'Unsupported pnpm lockfile'
  );
  return lock;
}

const buildTools = new Set([
  'typescript',
  'rolldown',
  '@types/node',
  '@types/vscode',
  '@types/semver',
  '@commander-js/extra-typings',
]);

export function buildTool(folder: string, name: string) {
  // The compiler gets VS Code types from the extension, not the root drivers.
  if (folder === '.') {
    return name === 'typescript' || name === '@types/node';
  }

  return buildTools.has(name);
}

type Leaf = {owner: string; name: string; version: string};

function transferable(
  lock: Lock,
  manifests: Map<string, Manifest>,
  owner: string,
  name: string,
  pin: Entry
) {
  const key = name + '@' + pin.version;
  const entry = lock.packages[key];
  const integrity = entry?.resolution?.integrity;
  if (
    owner === '.' ||
    Object.keys(lock.importers).some((path) => !manifests.has(path)) ||
    buildTools.has(name) ||
    pin.specifier !== pin.version ||
    !/^\d+\.\d+\.\d+$/.test(pin.version) ||
    !integrity ||
    !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity) ||
    !isDeepStrictEqual(entry, {resolution: {integrity}}) ||
    !isDeepStrictEqual(lock.snapshots[key], {})
  ) {
    return false;
  }

  for (const [path, pkg] of manifests) {
    const importer = lock.importers[path];
    if (
      !importer ||
      (path !== owner && importer.dependencies?.[name]) ||
      importer.optionalDependencies?.[name] ||
      pkg.peerDependencies?.[name]
    ) {
      return false;
    }

    const helper = importer.devDependencies?.[name];
    const declared = pkg.devDependencies?.[name];
    if (
      (helper || declared) &&
      (declared !== pin.specifier || !isDeepStrictEqual(helper, pin))
    ) {
      return false;
    }
  }

  return true;
}

/** Compare the resolved product and compiler graph, including peer contexts and integrity. */
export function graph(lock: Lock, read: (folder: string) => Manifest) {
  const {importers, packages: entries, snapshots, ...settings} = lock;
  const discovery = discoveryIdentity((path) => Object.hasOwn(importers, path));
  const packages = productNames(discovery.name);
  const folders = ['.', ...packages.map((name) => 'packages/' + name)];
  const manifests = new Map(folders.map((path) => [path, read(path)]));
  assert.equal(
    manifests.get(discovery.folder)?.name,
    discovery.id,
    'Invalid discovery identity'
  );
  assert.equal(
    manifests.get('packages/analyzer-core')?.dependencies?.[discovery.id],
    'workspace:*',
    'Invalid discovery dependency'
  );
  const inputs: Record<string, unknown> = {settings};
  const leaves = new Map<string, Leaf>();
  const sdkPins = new Set<string>();
  const links = new Set<string>();
  const resolutions = new Map<
    string,
    {entry: Lock['packages'][string]; snapshot: Snapshot}
  >();
  function visit(key: string) {
    if (resolutions.has(key)) {
      return;
    }

    const snapshot = snapshots[key];
    const entry = entries[key.split('(')[0]];
    assert.ok(snapshot && entry, 'Missing locked dependency ' + key);
    const resolution = {entry, snapshot};
    resolutions.set(key, resolution);
    inputs[key] = resolution;
    for (const [name, version] of Object.entries({
      ...snapshot.dependencies,
      ...snapshot.optionalDependencies,
    })) {
      visit(name + '@' + version);
    }
  }

  for (const [path, pkg] of manifests) {
    const importer = importers[path];
    assert.ok(importer, 'Missing workspace importer ' + path);
    const role = path === discovery.folder ? 'packages/cem-analyzer' : path;
    inputs[role + '/packageManager'] = pkg.packageManager;
    inputs[role + '/peerDependencies'] = pkg.peerDependencies;
    for (const section of [
      'dependencies',
      'optionalDependencies',
      'devDependencies',
    ] as const) {
      const current = pkg[section] ?? {};
      const pinned = importer[section] ?? {};
      for (const name of new Set([
        ...Object.keys(current),
        ...Object.keys(pinned),
      ])) {
        assert.match(name, /^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/);
        if (section === 'devDependencies' && !buildTool(path, name)) {
          continue;
        }

        const entry = pinned[name];
        assert.ok(
          entry && current[name] === entry.specifier,
          'Outdated lockfile for ' + path + ' ' + name
        );
        const isDiscovery = name === discovery.id;
        const key = [
          role,
          section,
          isDiscovery ? '@ts7-lit-analyzer/cem-analyzer' : name,
        ].join('/');
        if (
          discoveryNames.some(
            (candidate) => name === '@ts7-lit-analyzer/' + candidate
          )
        ) {
          assert.ok(
            isDiscovery && entry.specifier === 'workspace:*',
            'Unexpected discovery resolution'
          );
        }
        if (name === 'typescript') sdkPins.add(key);
        if (entry.specifier.startsWith('workspace:')) {
          const target = name.split('/').at(-1)!;
          assert.ok(
            packages.includes(target) &&
              entry.version === 'link:../' + target &&
              manifests.get('packages/' + target)?.name === name,
            'Unexpected workspace resolution for ' + name
          );
          inputs[key] = isDiscovery
            ? {...entry, version: 'link:../cem-analyzer'}
            : entry;
          if (section === 'dependencies') {
            links.add([path, 'packages/' + target].sort().join(':'));
          }
        } else {
          inputs[key] = entry;
          visit(name + '@' + entry.version);
          if (
            section === 'dependencies' &&
            transferable(lock, manifests, path, name, entry)
          ) {
            leaves.set(key, {owner: path, name, version: entry.version});
          }
        }
      }
    }
  }

  return {
    inputs,
    leaves,
    links,
    discovery,
    resolutions,
    sdkPins,
    sdk: importers['.'].devDependencies?.typescript?.version,
  };
}

export function productGraph(
  root: string,
  file = join(root, 'pnpm-lock.yaml')
) {
  return graph(readLock(file), (directory) => manifest(root, directory));
}

export function requireCompatible(
  expected: ReturnType<typeof graph>,
  actual: ReturnType<typeof graph>,
  label: string,
  allowTransfer = false
) {
  const keys = new Set([
    ...Object.keys(expected.inputs),
    ...Object.keys(actual.inputs),
  ]);
  const changed = [...keys].filter(
    (key) => !isDeepStrictEqual(expected.inputs[key], actual.inputs[key])
  );
  if (!changed.length) {
    return;
  }

  const [removed, added] = changed;
  const from = expected.leaves.get(removed);
  const to = actual.leaves.get(added);
  if (
    allowTransfer &&
    expected.discovery.name === actual.discovery.name &&
    changed.length === 2 &&
    from &&
    to &&
    from.name === to.name &&
    expected.links.has([from.owner, to.owner].sort().join(':')) &&
    isDeepStrictEqual(expected.inputs[removed], actual.inputs[added])
  ) {
    return {
      name: from.name,
      version: from.version,
      from: from.owner,
      to: to.owner,
    };
  }

  throw new Error(
    'Incompatible pnpm lockfile or build inputs in ' + label + ' at ' + removed
  );
}

export function ownership(
  checkout: ReturnType<typeof graph>,
  installed: ReturnType<typeof graph>,
  base: ReturnType<typeof graph>,
  head: ReturnType<typeof graph>
) {
  assert.equal(
    checkout.discovery.name,
    installed.discovery.name,
    'Stale installed discovery'
  );
  requireCompatible(checkout, installed, 'installed dependencies');
  const before = requireCompatible(checkout, base, 'base', true);
  const after = requireCompatible(checkout, head, 'head', true);
  requireCompatible(base, head, 'base and head', true);
  const transfer = before ?? after;
  if (!transfer) {
    return;
  }

  const {name, version, from} = transfer;
  assert.ok(
    installed.leaves.has([from, 'dependencies', name].join('/')),
    'Unverified installed runtime dependency ' + name
  );
  return {
    name,
    version,
    installed: from,
    base: before?.to ?? from,
    head: after?.to ?? from,
  };
}

type ProductGraph = ReturnType<typeof graph>;

// Only project out the version and integrity of the SDK and its native leaves.
// All owner keys, platform metadata and unrelated resolutions remain comparable.
function withSharedSdk(product: ProductGraph, version: string) {
  assert.match(
    version,
    /^7\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:alpha|beta|rc)(?:\.(?:0|[1-9]\d*))?)?$/
  );
  const inputs = {...product.inputs};
  for (const key of product.sdkPins) {
    assert.deepEqual(
      inputs[key],
      {specifier: version, version},
      'Mixed TypeScript pins at ' + key
    );
    inputs[key] = 'shared TypeScript';
  }

  function artifact(name: string) {
    const key = name + '@' + version;
    const resolved = product.resolutions.get(key);
    assert.ok(resolved, 'Missing SDK package ' + key);
    const {resolution, ...metadata} = resolved.entry;
    const integrity = resolution?.integrity;
    assert.ok(
      integrity && /^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity),
      'Invalid SDK integrity for ' + key
    );
    assert.deepEqual(resolution, {integrity});
    delete inputs[key];
    return {metadata, snapshot: resolved.snapshot};
  }

  const compiler = artifact('typescript');
  const native = compiler.snapshot.optionalDependencies;
  assert.ok(
    native && Object.keys(native).length,
    'Missing native TypeScript packages'
  );
  assert.deepEqual(compiler.snapshot, {optionalDependencies: native});
  const platforms = new Map<string, unknown>();
  for (const [name, pin] of Object.entries(native)) {
    assert.match(name, /^@typescript\/typescript-[a-z0-9]+-[a-z0-9]+$/);
    assert.equal(pin, version);
    const distribution = artifact(name);
    assert.deepEqual(distribution.snapshot, {optional: true});
    platforms.set(name, distribution.metadata);
  }
  assert.ok(
    platforms.has(
      '@typescript/typescript-' + process.platform + '-' + process.arch
    ),
    'Missing active SDK platform'
  );
  inputs['shared TypeScript'] = {compiler: compiler.metadata, platforms};
  return {...product, inputs};
}

export function comparisonDependencies(
  checkout: ProductGraph,
  installed: ProductGraph,
  base: ProductGraph,
  head: ProductGraph
) {
  if (base.sdk === head.sdk)
    return {
      transfer: ownership(checkout, installed, base, head),
      sharedSdk: undefined,
    };

  assert.ok(base.sdk && head.sdk, 'Missing TypeScript pin');
  assert.equal(
    checkout.discovery.name,
    installed.discovery.name,
    'Stale installed discovery'
  );
  assert.equal(checkout.discovery.name, head.discovery.name);
  assert.equal(base.discovery.name, head.discovery.name);
  requireCompatible(checkout, installed, 'installed dependencies');
  requireCompatible(checkout, head, 'head');
  requireCompatible(
    withSharedSdk(base, base.sdk),
    withSharedSdk(head, head.sdk),
    'base and head'
  );
  return {
    transfer: undefined,
    sharedSdk: {base: base.sdk, head: head.sdk, effective: head.sdk},
  };
}
