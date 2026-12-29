import {existsSync, realpathSync, symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {
  comparisonDependencies,
  graph,
  manifest,
  ownership,
  productGraph,
  readLock,
  requireCompatible,
} from './dependencies.js';
import {linkDependencies} from './revisions.js';
import {createTestProject} from '../../project-builder.js';

const lock = readLock('pnpm-lock.yaml');
const original = productGraph('.');
const read = (directory: string) => manifest('.', directory);

const core = 'packages/analyzer-core';
const editor = 'packages/vscode-extension';
const cli = 'packages/analyzer-cli';
const name = '@jridgewell/sourcemap-codec';
const pin = lock.importers[core].dependencies![name];
const key = name + '@' + pin.version;
const storePath =
  'node_modules/.pnpm/@jridgewell+sourcemap-codec@' + pin.version;

function moved(to = editor) {
  const edited = structuredClone(lock);
  delete edited.importers[core].dependencies![name];
  delete edited.importers[editor].devDependencies![name];
  edited.importers[to].dependencies![name] = {...pin};
  return edited;
}

function resolved(edited: typeof lock) {
  return graph(edited, (folder) => {
    const pkg = read(folder);
    for (const section of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
    ] as const) {
      pkg[section] = Object.fromEntries(
        Object.entries(edited.importers[folder][section] ?? {}).map(
          ([dependency, entry]) => [dependency, entry.specifier]
        )
      );
    }

    return pkg;
  });
}

const sdk = lock.importers['.'].devDependencies!.typescript.version;
const previous = '7.0.0-beta.1';

function earlierSdk(): typeof lock {
  return JSON.parse(JSON.stringify(lock).replaceAll(sdk, previous));
}

test('a TypeScript-only change uses the installed head SDK for both revisions', () => {
  const older = earlierSdk();
  older.packages['typescript@' + previous].resolution = {
    integrity: 'sha512-' + 'A'.repeat(86) + '==',
  };
  const base = resolved(older);
  const plan = comparisonDependencies(original, original, base, original);
  expect(plan.sharedSdk).toEqual({base: previous, head: sdk, effective: sdk});
  expect(plan.transfer).toBeUndefined();
  expect(() => comparisonDependencies(base, base, base, original)).toThrow();
  expect(() =>
    comparisonDependencies(original, base, base, original)
  ).toThrow();
});

test('sharing an SDK cannot hide a mixed pin, changed owner, distribution or product input', () => {
  function reject(change: (edited: typeof lock) => void) {
    const edited = earlierSdk();
    change(edited);
    expect(() =>
      comparisonDependencies(original, original, resolved(edited), original)
    ).toThrow();
  }
  const native = '@typescript/typescript-linux-x64';
  const compiler = 'typescript@' + previous;
  reject((edited) => {
    delete edited.importers[editor].devDependencies!.typescript;
  });
  reject((edited) => {
    edited.importers[core].dependencies!.typescript.specifier = '^' + previous;
  });
  reject((edited) => {
    delete edited.snapshots[compiler].optionalDependencies![native];
  });
  reject((edited) => {
    edited.snapshots[compiler].dependencies = {[name]: pin.version};
  });
  reject((edited) => {
    edited.snapshots[native + '@' + previous].dependencies = {
      [name]: pin.version,
    };
  });
  reject((edited) => {
    edited.packages[key].resolution = {integrity: 'changed'};
  });
  const tampered = structuredClone(lock);
  tampered.packages['typescript@' + sdk].resolution = {
    integrity: 'sha512-' + 'A'.repeat(86) + '==',
  };
  expect(() =>
    comparisonDependencies(original, original, resolved(tampered), original)
  ).toThrow('Incompatible pnpm');
});

test('a scoped package called typescript keeps its own pin', () => {
  function scoped(edited: typeof lock) {
    const scopedName = '@example/typescript';
    const version = '1.0.0';
    edited.importers[core].dependencies![scopedName] = {
      specifier: version,
      version,
    };
    edited.packages[scopedName + '@' + version] = {};
    edited.snapshots[scopedName + '@' + version] = {};
    return resolved(edited);
  }
  const head = scoped(structuredClone(lock));
  expect(
    comparisonDependencies(head, head, scoped(earlierSdk()), head).sharedSdk
      ?.effective
  ).toBe(sdk);
});

test('a stale native SDK link cannot supply the shared compiler', ({
  onTestFinished,
}) => {
  const {root, write} = createTestProject(onTestFinished);
  const pkg = '@typescript/typescript-' + process.platform + '-' + process.arch;
  const wrapper = join(
    'node_modules/.pnpm',
    'typescript@' + sdk,
    'node_modules'
  );
  const stale = join(
    'node_modules/.pnpm',
    pkg.replace('/', '+') + '@' + previous,
    'node_modules',
    pkg
  );
  write(
    'product/package.json',
    JSON.stringify({devDependencies: {typescript: previous}})
  );
  write(
    join(wrapper, 'typescript/package.json'),
    JSON.stringify({name: 'typescript', version: sdk})
  );
  write(join(wrapper, '@typescript/.keep'), '');
  write(
    join(stale, 'package.json'),
    JSON.stringify({name: pkg, version: previous})
  );
  symlinkSync(
    join(root, wrapper, 'typescript'),
    join(root, 'node_modules/typescript'),
    'dir'
  );
  symlinkSync(join(root, stale), join(root, wrapper, pkg), 'dir');
  const {sharedSdk} = comparisonDependencies(
    original,
    original,
    resolved(earlierSdk()),
    original
  );
  expect(() =>
    linkDependencies(join(root, 'product'), '.', undefined, root, sharedSdk)
  ).toThrow('Unexpected native TypeScript origin');
});

test('one runtime leaf can change owner in either direction, including a retained test copy', () => {
  const baseline = resolved(moved());
  expect(ownership(original, original, original, original)).toBeUndefined();
  for (const [installed, current] of [
    [core, original],
    [editor, baseline],
  ] as const) {
    expect(ownership(current, current, baseline, original)).toEqual({
      name,
      version: pin.version,
      installed,
      base: editor,
      head: core,
    });
    expect(ownership(current, current, original, baseline)).toEqual({
      name,
      version: pin.version,
      installed,
      base: core,
      head: editor,
    });
  }

  expect(() => ownership(original, baseline, baseline, original)).toThrow(
    'installed dependencies'
  );
  expect(() =>
    ownership(original, original, baseline, resolved(moved(cli)))
  ).toThrow('base and head');
});

test('a transfer cannot hide a different resolution or an ambiguous owner', () => {
  function reject(change: (edited: typeof lock) => void) {
    const edited = moved();
    change(edited);
    expect(() =>
      ownership(original, original, resolved(edited), original)
    ).toThrow('Incompatible pnpm');
  }

  reject((edited) => {
    edited.importers[cli].dependencies![name] = pin;
  });
  reject((edited) => {
    edited.importers[cli].optionalDependencies = {[name]: pin};
  });
  reject((edited) => {
    delete edited.importers[editor].dependencies![name];
  });
  reject((edited) => {
    edited.importers[editor].dependencies![name].specifier = '^' + pin.version;
  });
  reject((edited) => {
    edited.packages[key].resolution!.integrity = 'different';
  });
  reject((edited) => {
    edited.snapshots[key].dependencies = {commander: '14.0.3'};
  });
  reject((edited) => {
    edited.importers['../outside'] = {dependencies: {[name]: pin}};
  });
  const stale = structuredClone(lock);
  stale.importers[editor].devDependencies![name].version = '0.0.0';
  expect(() =>
    ownership(original, graph(stale, read), resolved(moved()), original)
  ).toThrow('Unverified installed');
});

test('identical unsupported resolutions remain ineligible to move', () => {
  for (const change of [
    (edited: typeof lock) => {
      delete edited.packages[key].resolution;
    },
    (edited: typeof lock) => {
      edited.snapshots[key].dependencies = {commander: '14.0.3'};
    },
    (edited: typeof lock) => {
      Object.assign(edited.packages[key], {
        peerDependencies: {typescript: '*'},
      });
    },
  ]) {
    const before = moved();
    const after = structuredClone(lock);
    change(before);
    change(after);
    const current = resolved(after);
    expect(() =>
      ownership(current, current, resolved(before), current)
    ).toThrow('Incompatible pnpm');
  }
});

test('a core-only build uses the installed editor runtime link and cannot borrow test dependencies', ({
  onTestFinished,
}) => {
  const {root, write} = createTestProject(onTestFinished);
  const baseline = resolved(moved());
  const transfer = ownership(baseline, baseline, baseline, original);
  const product = join(root, 'product');
  const runtime = join('node_modules', name);
  const pkg = JSON.stringify({name, version: pin.version});
  write(
    'product/' + core + '/package.json',
    JSON.stringify({
      dependencies: {[name]: pin.version},
      devDependencies: {vitest: '5.1.2'},
    })
  );
  write(core + '/' + runtime + '/package.json', pkg);
  write(editor + '/node_modules/@jridgewell/.keep', '');
  const source = join(storePath, runtime);
  write(join(source, 'package.json'), pkg);
  const link = () => linkDependencies(product, core, transfer, root);
  expect(link).toThrow('ENOENT');
  symlinkSync(join(root, source), join(root, editor, runtime), 'dir');
  link();
  expect(realpathSync(join(product, core, runtime))).toBe(join(root, source));
  expect(existsSync(join(product, core, 'node_modules/vitest'))).toBe(false);
  expect(existsSync(join(product, editor))).toBe(false);
});

test('a replaced runtime link or a stale package manifest fails before linking', ({
  onTestFinished,
}) => {
  const transfer = ownership(original, original, resolved(moved()), original);
  for (const [location, version, failure, move] of [
    ['test-tools', pin.version, 'origin', undefined],
    [storePath, '0.0.0', 'version', undefined],
    [storePath + '_patch_hash=abc123', pin.version, 'origin', transfer],
    ['node_modules/.pnpm/installed', pin.version, 'origin', transfer],
  ] as const) {
    const {root, write} = createTestProject(onTestFinished);
    write(
      'product/' + core + '/package.json',
      JSON.stringify({
        dependencies: {[name]: pin.version},
      })
    );
    const source = join(location, 'node_modules', name);
    write(join(source, 'package.json'), JSON.stringify({name, version}));
    write(join(core, 'node_modules/@jridgewell/.keep'), '');
    symlinkSync(
      join(root, source),
      join(root, core, 'node_modules', name),
      'dir'
    );
    expect(() =>
      linkDependencies(join(root, 'product'), core, move, root)
    ).toThrow(failure);
  }
});

test('the installed product graph matches the checked-in graph, independent of test tools', () => {
  const edited = structuredClone(lock);
  delete edited.importers['.'].devDependencies!.vitest;
  expect(graph(edited, read)).toEqual(original);
  expect(productGraph('.', 'node_modules/.pnpm/lock.yaml')).toEqual(original);
});

test('rejects a changed transitive integrity, peer or SDK resolution and broken workspace links', () => {
  const changed = structuredClone(lock);
  const dependency = Object.keys(changed.packages).find((key) =>
    key.startsWith('entities@')
  )!;
  expect(dependency).toBeTruthy();
  changed.packages[dependency] = {resolution: {integrity: 'different'}};
  expect(() =>
    requireCompatible(original, graph(changed, read), 'base')
  ).toThrow('Incompatible pnpm');
  const moved = structuredClone(lock);
  moved.importers['packages/analyzer-core'].dependencies![
    '@ts7-lit-analyzer/cem-analyzer'
  ].version = 'link:../other';
  expect(() => graph(moved, read)).toThrow('workspace resolution');
  const peer = structuredClone(lock);
  const entry =
    peer.importers['packages/analyzer-cli'].devDependencies![
      '@commander-js/extra-typings'
    ];
  entry.version = entry.version.replace('commander@14.0.3', 'commander@0');
  expect(() => graph(peer, read)).toThrow('Missing locked dependency');
  const compiler = structuredClone(lock);
  compiler.importers['.'].devDependencies!.typescript.specifier = '7.0.0';
  expect(() => graph(compiler, read)).toThrow('Outdated lockfile');
});

test('unsupported resolution inputs fail closed', ({onTestFinished}) => {
  const {write} = createTestProject(onTestFinished);
  const file = write('pnpm-lock.yaml', 'lockfileVersion: "4"');
  expect(() => readLock(file)).toThrow('Unsupported');
});

test('only the verified discovery rename is comparable in either direction', () => {
  const historical = structuredClone(lock);
  const former = 'packages/cem-analyzer-ts7';
  const current = 'packages/cem-analyzer';
  const oldId = '@ts7-lit-analyzer/cem-analyzer-ts7';
  historical.importers[former] = historical.importers[current];
  expect(() => graph(historical, read)).toThrow('exactly one discovery');
  delete historical.importers[current];
  const dependencies = historical.importers[core].dependencies!;
  dependencies[oldId] = {
    ...dependencies['@ts7-lit-analyzer/cem-analyzer'],
    version: 'link:../cem-analyzer-ts7',
  };
  delete dependencies['@ts7-lit-analyzer/cem-analyzer'];

  function previous() {
    return graph(historical, (folder) => {
      if (folder === former) {
        return {...read(current), name: oldId};
      }

      const pkg = read(folder);
      if (folder === core) {
        delete pkg.dependencies!['@ts7-lit-analyzer/cem-analyzer'];
        pkg.dependencies![oldId] = 'workspace:*';
      }

      return pkg;
    });
  }

  const before = previous();
  expect(before.discovery.folder).toBe(former);
  expect(ownership(original, original, before, original)).toBeUndefined();
  expect(ownership(original, original, original, before)).toBeUndefined();
  expect(() => ownership(original, before, original, before)).toThrow(
    'Stale installed'
  );
  historical.packages[key].resolution!.integrity = 'different';
  expect(() => ownership(original, original, previous(), original)).toThrow(
    'Incompatible pnpm'
  );
  dependencies[oldId].version = 'link:../cem-analyzer';
  expect(previous).toThrow('workspace resolution');
  delete historical.importers[former];
  expect(previous).toThrow('exactly one discovery');
});
