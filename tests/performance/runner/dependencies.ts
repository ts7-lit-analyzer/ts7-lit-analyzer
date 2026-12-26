import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {parseAllDocuments} from 'yaml';

export const packages = [
  'cem-analyzer-ts7',
  'analyzer-core',
  'analyzer-cli',
  'vscode-extension',
];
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

const folders = ['.', ...packages.map((name) => 'packages/' + name)];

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
    Object.keys(lock.importers).some((path) => !folders.includes(path)) ||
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
  const manifests = new Map(folders.map((path) => [path, read(path)]));
  const inputs: Record<string, unknown> = {settings};
  const leaves = new Map<string, Leaf>();
  const links = new Set<string>();
  const visited = new Set<string>();
  function visit(key: string) {
    if (visited.has(key)) {
      return;
    }

    visited.add(key);
    const snapshot = snapshots[key];
    const entry = entries[key.split('(')[0]];
    assert.ok(snapshot && entry, 'Missing locked dependency ' + key);
    inputs[key] = {entry, snapshot};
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
    inputs[path + '/packageManager'] = pkg.packageManager;
    inputs[path + '/peerDependencies'] = pkg.peerDependencies;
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
        const key = [path, section, name].join('/');
        inputs[key] = entry;
        if (entry.specifier.startsWith('workspace:')) {
          const target = name.split('/').at(-1)!;
          assert.ok(
            packages.includes(target) &&
              entry.version === 'link:../' + target &&
              manifests.get('packages/' + target)?.name === name,
            'Unexpected workspace resolution for ' + name
          );
          if (section === 'dependencies') {
            links.add([path, 'packages/' + target].sort().join(':'));
          }
        } else {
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

  return {inputs, leaves, links};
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
