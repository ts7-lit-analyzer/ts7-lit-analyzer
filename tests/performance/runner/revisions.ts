import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve, sep} from 'node:path';
import type {Product, Selection, Side} from '../types.js';
import {
  buildTool,
  manifest,
  comparisonDependencies,
  productNames,
  discoveryNames,
  productGraph,
} from './dependencies.js';
import {
  discoveryAt,
  materialize,
  referenceContract,
  restoreWorkload,
  workload,
  type Endpoint,
} from './inputs.js';

function link(source: string, destination: string) {
  mkdirSync(dirname(destination), {recursive: true});
  symlinkSync(realpathSync(source), destination, 'junction');
}

type Comparison = ReturnType<typeof comparisonDependencies>;
type Ownership = Comparison['transfer'];

function installedPackage(
  checkout: string,
  folder: string,
  name: string,
  version: string,
  transfer: Ownership
) {
  const path = join(checkout, folder, 'node_modules', name);
  const target = realpathSync(path);
  const store = join(realpathSync(checkout), 'node_modules/.pnpm');
  assert.ok(
    resolve(dirname(path), readlinkSync(path)) === target &&
      target.startsWith(store + sep) &&
      target.endsWith(sep + join('node_modules', name)),
    'Unexpected installed package origin for ' + path
  );

  if (transfer?.name === name) {
    // A plain pnpm 12 registry leaf has no patch or peer suffix.
    const key = name.replace('/', '+') + '@' + transfer.version;
    assert.equal(
      target,
      join(store, key, 'node_modules', name),
      'Unexpected transferred package origin for ' + path
    );
  }

  const actual = manifest(target, '.');
  assert.equal(actual.name, name, 'Installed package mismatch for ' + path);
  assert.equal(
    actual.version,
    version,
    'Installed version mismatch for ' + path
  );
  return target;
}

// The wrapper resolves its own native executable. A stale platform link
// can otherwise run a different compiler despite a current installed lock.
function verifySharedSdk(checkout: string, wrapper: string, version: string) {
  const store = join(realpathSync(checkout), 'node_modules/.pnpm');
  assert.equal(
    wrapper,
    join(store, 'typescript@' + version, 'node_modules/typescript'),
    'Unexpected shared TypeScript origin'
  );
  const name =
    '@typescript/typescript-' + process.platform + '-' + process.arch;
  const resolveFromSdk = createRequire(join(wrapper, 'lib/getExePath.js'));
  const native = dirname(
    realpathSync(resolveFromSdk.resolve(name + '/package.json'))
  );
  const expected = join(
    store,
    name.replace('/', '+') + '@' + version,
    'node_modules',
    name
  );
  assert.equal(native, expected, 'Unexpected native TypeScript origin');
  const pkg = manifest(native, '.');
  assert.equal(pkg.name, name);
  assert.equal(pkg.version, version, 'Unexpected native TypeScript version');
}

export function linkDependencies(
  root: string,
  folder: string,
  transfer: Ownership,
  checkout = '.',
  sharedSdk?: Comparison['sharedSdk']
) {
  const installedFolder = discoveryNames.some(
    (candidate) => folder === 'packages/' + candidate
  )
    ? discoveryAt(checkout).folder
    : folder;
  const pkg = manifest(root, folder);
  const dependencies = {
    ...Object.fromEntries(
      Object.entries(pkg.devDependencies ?? {}).filter(([name]) =>
        buildTool(folder, name)
      )
    ),
    ...pkg.dependencies,
    ...pkg.optionalDependencies,
  };

  for (const [name, version] of Object.entries(dependencies)) {
    const destination = join(root, folder, 'node_modules', name);
    if (version.startsWith('workspace:')) {
      const target = join(root, 'packages', name.split('/').at(-1)!);
      assert.equal(manifest(target, '.').name, name);
      link(target, destination);
    } else {
      const owner =
        transfer?.name === name ? transfer.installed : installedFolder;
      const effective =
        name === 'typescript' && sharedSdk ? sharedSdk.effective : version;
      const source = installedPackage(
        checkout,
        owner,
        name,
        effective,
        transfer
      );
      if (sharedSdk && name === 'typescript')
        verifySharedSdk(checkout, source, effective);
      link(source, destination);
    }
  }
}

/** Only the frozen drivers can resolve these tools. */
function linkDrivers(
  root: string,
  folder: string,
  directories: string[],
  transfer: Ownership
) {
  const pkg = manifest('.', folder);
  const tools = {...pkg.devDependencies};
  if (transfer?.installed === folder) {
    tools[transfer.name] = transfer.version;
  }

  for (const [name, version] of Object.entries(tools)) {
    if (!buildTool(folder, name)) {
      const source = installedPackage('.', folder, name, version, transfer);
      for (const directory of directories) {
        link(source, join(root, folder, directory, 'node_modules', name));
      }
    }
  }
}

function build(
  root: string,
  products: Product[],
  {transfer, sharedSdk}: Comparison
) {
  linkDependencies(root, '.', transfer, '.', sharedSdk);
  const compiler = join(root, 'node_modules/typescript/bin/tsc');
  for (const name of productNames(discoveryAt(root).name)) {
    if (name === 'analyzer-cli' && !products.includes('cli')) continue;
    if (name === 'vscode-extension' && !products.includes('editor')) continue;

    const folder = join('packages', name);
    const cwd = join(root, folder);
    linkDependencies(root, folder, transfer, '.', sharedSdk);
    const options = {
      cwd,
      stdio: ['ignore', 2, 2] as ['ignore', number, number],
    };

    if (name === 'vscode-extension') {
      const cache = join(folder, '.vscode-test');
      if (existsSync(cache)) link(cache, join(root, cache));
      execFileSync(
        process.execPath,
        [join(cwd, 'node_modules/rolldown/bin/cli.mjs'), '-c'],
        options
      );
    }

    execFileSync(
      process.execPath,
      [compiler, '-p', 'tsconfig.build.json'],
      options
    );
  }

  linkDrivers(root, '.', ['tests'], transfer);
  if (products.includes('editor')) {
    linkDrivers(root, 'packages/vscode-extension', ['test', 'e2e'], transfer);
  }
}

type Builds = {
  roots: Record<Side, string>;
  workload: ReturnType<typeof workload>;
  ownership: Ownership;
  sharedSdk: Comparison['sharedSdk'];
  referenceContracts?: Record<Side, ReturnType<typeof referenceContract>>;
};

export async function withBuilds<T>(
  sources: Record<Side, Endpoint> & {policy?: string | undefined},
  selection: readonly Pick<Selection, 'name' | 'product'>[],
  measure: (builds: Builds) => Promise<T>
) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'lit-compare-')));
  try {
    const frozen = join(dir, 'workload');
    const inputs = workload(frozen, '.', sources.policy);
    const roots = {base: join(dir, 'base'), head: join(dir, 'head')};
    materialize(sources.base, roots.base);
    materialize(sources.head, roots.head);
    const comparison = comparisonDependencies(
      productGraph('.'),
      productGraph('.', 'node_modules/.pnpm/lock.yaml'),
      productGraph(roots.base),
      productGraph(roots.head)
    );

    const {transfer, sharedSdk} = comparison;
    if (transfer) {
      const {name, version, installed} = transfer;
      const source = installedPackage('.', installed, name, version, transfer);
      for (const owner of new Set([transfer.base, transfer.head])) {
        if (manifest('.', owner).devDependencies?.[name]) {
          assert.equal(
            installedPackage('.', owner, name, version, transfer),
            source,
            'Ambiguous installed runtime dependency ' + name
          );
        }
      }
    }

    const reference = selection.some((item) => item.name === 'cli-reference');
    const builds: Builds = {
      roots,
      workload: inputs,
      ownership: transfer,
      sharedSdk,
    };
    if (reference) {
      builds.referenceContracts = {
        base: referenceContract(sources.base, roots.base),
        head: referenceContract(sources.head, roots.head),
      };
    }

    const products = selection.map((item) => item.product);
    for (const root of Object.values(roots)) {
      restoreWorkload(frozen, root);
      build(root, products, comparison);
    }

    return await measure(builds);
  } finally {
    rmSync(dir, {recursive: true, force: true, maxRetries: 3});
  }
}
