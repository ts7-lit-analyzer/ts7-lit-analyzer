import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {dirname, isAbsolute, join, resolve, sep} from 'node:path';
import {manifest, discoveryIdentity, productNames} from './dependencies.js';
import type {ReferenceVersion} from '../../scenarios/reference-apps.js';

export function discoveryAt(root: string) {
  return discoveryIdentity((path) =>
    existsSync(join(root, path, 'package.json'))
  );
}

function products(discovery: string) {
  return [
    'tsconfig.base.json',
    'package.json',
    'pnpm-lock.yaml',
    ...productNames(discovery).flatMap((name) =>
      ['package.json', 'tsconfig.json', 'tsconfig.build.json', 'src'].map(
        (file) => 'packages/' + name + '/' + file
      )
    ),
    'packages/vscode-extension/rolldown.config.mjs',
    'packages/vscode-extension/licenses',
    'packages/vscode-extension/syntaxes',
  ];
}
const preparedReference = 'tests/fixtures/reference';
const harness = [
  'tests/performance',
  'tests/helpers',
  'tests/scenarios',
  'tests/editor',
  'tests/project-builder.ts',
  'packages/vscode-extension/test/helpers',
  'packages/vscode-extension/e2e',
  'packages/vscode-extension/src/test/provider-races.ts',
  preparedReference,
];
const defaultStore = '.test-dist/perf-snapshots';
type Edits = Record<string, string>;
export type Endpoint = {
  revision: string;
  edits: Edits;
  kind: 'commit' | 'working' | 'snapshot';
  id: string;
};

function git(...args: string[]) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function digest(value: Buffer | string) {
  return createHash('sha256').update(value).digest('hex');
}

// Exact assertion files from before the workspace declared a contract version.
const reviewed = new Map<string, ReferenceVersion>([
  ['a81dccbda3d4ad30e40f16ca5a243d891259ac5f5d589843c55e26269b4f19ee', 1],
  ['956a8c0da90c26def6c3d80b9c243d8da73d506090c13318394ffa83c7d12621', 2],
  ['258c3fda54b41b94db48af9c6a3572bf3400a8eb11c26eb817dd818a0b8a7db3', 3],
  ['fa9ad6b5a341aab6cab6bdffab29b2a47ec3e6a3f63eda54599bde14892fbc98', 4],
]);

export function referenceContract(
  source: Endpoint,
  root: string
): {
  version: ReferenceVersion;
  origin: string;
  sha256?: string;
} {
  const {testContracts} = manifest(root, '.');
  if (testContracts !== undefined) {
    const version = testContracts?.['cli-reference'];
    assert.ok(version === 4, 'Invalid cli-reference version in ' + source.id);
    return {version, origin: 'manifest'};
  }

  const path = 'tests/scenarios/reference-apps.ts';
  const edited = Object.hasOwn(source.edits, path);
  const sha256 = edited
    ? source.edits[path]
    : digest(
        execFileSync('git', ['cat-file', 'blob', source.revision + ':' + path])
      );
  const version = reviewed.get(sha256);
  assert.ok(version, 'Unrecognized cli-reference assertions in ' + source.id);
  return {version, origin: edited ? source.kind : 'commit', sha256};
}

function entries(
  root: string,
  paths: string[],
  copyTo?: string,
  policy = root
) {
  const hash = createHash('sha256');
  function visit(file: string, originRoot: string) {
    const source = join(originRoot, file);
    const stat = lstatSync(source);
    if (stat.isDirectory()) {
      for (const name of readdirSync(source).sort()) {
        if (['.vite', '.cache', '.git', '.DS_Store'].includes(name)) continue;
        visit(join(file, name), originRoot);
      }
      return;
    }

    const dest = copyTo && join(copyTo, file);
    if (dest) mkdirSync(dirname(dest), {recursive: true});
    const link = stat.isSymbolicLink();
    if (link) {
      const target = readlinkSync(source);
      const reference = resolve(root, preparedReference) + sep;
      assert.ok(
        resolve(source).startsWith(reference) &&
          !isAbsolute(target) &&
          resolve(dirname(source), target).startsWith(reference),
        'Unexpected link in measurement input ' + file
      );
    } else {
      assert.ok(stat.isFile(), 'Unsupported measurement input ' + file);
    }
    if (dest) cpSync(source, dest, {recursive: true, verbatimSymlinks: true});

    // Generated install paths vary by machine. The reference lockfile and
    // authored packages define those inputs, including workspace links.
    if (
      file.includes('node_modules' + sep + '.') ||
      file.endsWith('.tsbuildinfo')
    )
      return;
    const origin = dest || source;
    const value = link ? readlinkSync(origin) : readFileSync(origin);
    hash.update(JSON.stringify([file, link, digest(value)]));
  }

  for (const path of paths) {
    visit(path, path === preparedReference ? root : policy);
  }
  return hash.digest('hex');
}

export function workload(destination?: string, root = '.', policy = root) {
  const sources = entries(root, harness, destination, policy);
  const lock = digest(readFileSync(join(root, 'pnpm-lock.yaml')));
  return {id: digest(sources + lock), sources, lock};
}

export function restoreWorkload(frozen: string, root: string) {
  for (const file of harness) {
    const destination = join(root, file);
    mkdirSync(dirname(destination), {recursive: true});
    cpSync(join(frozen, file), destination, {
      recursive: true,
      verbatimSymlinks: true,
    });
  }
}

function edits() {
  const files = [
    ...git('diff', '--name-only', '--no-renames', '-z', 'HEAD', '--').split(
      '\0'
    ),
    ...git('ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ].filter(Boolean);
  return Object.fromEntries(
    files.sort().map((file) => {
      const stat = lstatSync(file, {throwIfNoEntry: false});
      if (!stat) return [file, 'deleted'];
      if (stat.isSymbolicLink()) return [file, 'link:' + readlinkSync(file)];
      return [file, stat.isFile() ? digest(readFileSync(file)) : 'directory'];
    })
  );
}

export function changedFiles(base: Endpoint, head: Endpoint) {
  const changed = new Set(
    git(
      'diff',
      '--name-only',
      '--no-renames',
      '-z',
      base.revision,
      head.revision,
      '--'
    )
      .split('\0')
      .filter(Boolean)
  );
  for (const file of [...Object.keys(base.edits), ...Object.keys(head.edits)]) {
    if (base.edits[file] !== head.edits[file]) changed.add(file);
  }
  return [...changed].sort();
}

function revision(ref: string) {
  return git(
    'rev-parse',
    '--verify',
    '--end-of-options',
    ref + '^{commit}'
  ).trim();
}

function identity(rev: string, changes: Edits, source: string) {
  return digest(JSON.stringify([rev, changes, source]));
}

export function endpoint(ref?: string, store = defaultStore): Endpoint {
  if (ref === undefined) {
    const revisionId = revision('HEAD');
    const changes = edits();
    const id = identity(
      revisionId,
      changes,
      entries('.', products(discoveryAt('.').name))
    );
    return {revision: revisionId, edits: changes, id, kind: 'working'};
  }

  if (ref.startsWith('snapshot:')) {
    const id = ref.slice('snapshot:'.length);
    assert.match(id, /^[a-f0-9]{64}$/, 'Invalid snapshot identifier');
    const root = join(store, id);
    const snapshot: Endpoint = JSON.parse(
      readFileSync(join(root, 'capture.json'), 'utf8')
    );
    assert.equal(snapshot.kind, 'snapshot');
    assert.match(snapshot.revision, /^[0-9a-f]{40,64}$/);
    assert.equal(
      identity(
        snapshot.revision,
        snapshot.edits,
        entries(root, products(discoveryAt(root).name))
      ),
      id,
      'Snapshot was modified'
    );
    return {...snapshot, id};
  }

  const id = revision(ref);
  return {id, revision: id, kind: 'commit', edits: {}};
}

export function materialize(
  source: Endpoint,
  root: string,
  store = defaultStore
) {
  mkdirSync(root, {recursive: true});
  if (source.kind === 'commit') {
    const paths = new Set(
      git('ls-tree', '--name-only', source.revision + ':packages')
        .trim()
        .split('\n')
        .map((name) => 'packages/' + name)
    );
    const discovery = discoveryIdentity((path) => paths.has(path));
    const archive = execFileSync(
      'git',
      ['archive', source.revision, '--', ...products(discovery.name)],
      {maxBuffer: 64 * 1024 * 1024}
    );
    execFileSync('tar', ['-xf', '-', '-C', root], {input: archive});
    entries(root, products(discoveryAt(root).name));
  } else {
    const path = source.kind === 'snapshot' ? join(store, source.id) : '.';
    const files = entries(path, products(discoveryAt(path).name), root);
    assert.equal(
      identity(source.revision, source.edits, files),
      source.id,
      'Product inputs changed while preparing comparison'
    );
  }
}

export function capture(store = defaultStore) {
  mkdirSync(store, {recursive: true});
  const temp = mkdtempSync(join(store, 'capture-'));
  try {
    const working = endpoint();
    materialize(working, temp);
    const snapshot: Endpoint = {...working, kind: 'snapshot'};
    writeFileSync(join(temp, 'capture.json'), JSON.stringify(snapshot));
    const path = join(store, snapshot.id);
    if (!existsSync(path)) renameSync(temp, path);
    const ref = 'snapshot:' + snapshot.id;
    endpoint(ref, store);
    return ref;
  } finally {
    rmSync(temp, {recursive: true, force: true});
  }
}
