import assert from 'node:assert/strict';
import {
  chmodSync,
  mkdirSync,
  realpathSync,
  renameSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import {join} from 'node:path';
import {test, vi} from 'vitest';
import {Artifacts} from '../dist/recovery/artifacts.js';
import {createTestProject} from '../../../tests/project-builder.js';

const graph = {rootFiles: [], modules: [], unresolvedModules: []};

for (const folderCount of [1, 2]) {
  test.skipIf(process.platform === 'win32')(
    'sibling validation shares directory work for each pass, folder count ' +
      folderCount,
    (t) => {
      const {root, write} = createTestProject(t.onTestFinished);
      const store = new Artifacts({}, new Map());
      const files = Array.from({length: 16}, (_, i) => {
        const stem = 'group' + (i % folderCount) + '/file' + i;
        const script = write(stem + '.js', 'export {};');
        const declaration = write(stem + '.d.ts', 'export {};');
        store.watchDeclaration(root, declaration);
        assert.equal(store.read(root, script).status, 'read');
        return {script, declaration};
      });
      const resolve = vi.spyOn(realpathSync, 'native');
      const shared = () => {
        const count = resolve.mock.calls.length;
        assert.ok(
          count > 0 && count < files.length,
          'expected shared resolution, got ' +
            count +
            ' lookups for ' +
            files.length +
            ' files'
        );
        resolve.mockClear();
      };
      try {
        for (let i = 0; i < 2; i++) {
          const {revisions, rebuild} = store.declarationRefresh();
          assert.equal(rebuild, false);
          shared();
          store.confirmUpdate(revisions, graph, graph);
          shared();
          assert.equal(store.current(), true);
          shared();
        }
        const last = files.at(-1)!;
        writeFileSync(last.script, 'export { };');
        writeFileSync(last.declaration, 'export { };');
        assert.equal(store.current(), false);
        assert.equal(store.declarationRefresh().rebuild, true);
      } finally {
        resolve.mockRestore();
      }
    }
  );
}

test('permission decisions run for every checked path including a denied sibling', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const calls: string[] = [];
  let denied: string | undefined;
  const store = new Artifacts(
    {
      allowRead(file) {
        calls.push(file);
        return file !== denied;
      },
    },
    new Map()
  );
  const files = ['one', 'two'].map((name) =>
    write(name + '.d.ts', 'export {};')
  );
  for (const file of files) store.watchDeclaration(root, file);
  calls.length = 0;
  const {revisions, rebuild} = store.declarationRefresh();
  assert.equal(rebuild, false);
  assert.deepEqual(calls, files);
  calls.length = 0;
  denied = files[1];
  assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
    name: 'AbortError',
  });
  assert.deepEqual(calls, files);
  assert.equal(store.declarationRefresh().rebuild, true);
});

for (const stage of [
  'refresh',
  'confirmation',
  'metadata',
  'joint publication',
] as const) {
  for (const route of [
    'store',
    'store/package',
    'store/package/lib',
    'store/package/lib/classes',
  ]) {
    test(
      stage + ' rejects a same-inode redirect at ' + route + ' during a pass',
      (t) => {
        const {root, write} = createTestProject(t.onTestFinished);
        const pkg = join(root, 'store', 'package');
        const independent = join(root, 'independent');
        mkdirSync(independent);
        const moved = join(root, 'moved');
        const dir = join(root, route);
        const suffix = stage === 'metadata' ? '.js' : '.d.ts';
        const joint = stage === 'joint publication';
        const first = write(
          'store/package/lib/classes/a' + (joint ? '.js' : suffix),
          'export {};'
        );
        const last = write(
          'store/package/lib/classes/b' + suffix,
          'export {};'
        );
        const gap = join(independent, 'missing' + suffix);
        const store = new Artifacts({}, new Map());
        for (const path of [first, gap, last]) {
          const parent = path === gap ? independent : pkg;
          if (stage === 'metadata' || (joint && path === first))
            store.read(parent, path);
          else store.watchDeclaration(parent, path);
        }
        const {revisions} = store.declarationRefresh();
        const publish = () =>
          store.confirmUpdate(
            revisions,
            graph,
            graph,
            joint ? {artifacts: store, documents: new Map()} : undefined
          );
        const native = realpathSync.native;
        let swapped = false;
        const probe = vi
          .spyOn(realpathSync, 'native')
          .mockImplementation((path, options) => {
            if (path === gap && !swapped) {
              renameSync(dir, moved);
              symlinkSync(moved, dir, 'junction');
              swapped = true;
            }
            return native(path, options);
          });
        try {
          if (stage === 'confirmation' || joint)
            assert.throws(publish, {
              name: 'AbortError',
            });
          else if (stage === 'metadata') assert.equal(store.current(), false);
          else assert.equal(store.declarationRefresh().rebuild, true);
          assert.equal(swapped, true);
        } finally {
          probe.mockRestore();
          if (swapped) {
            unlinkSync(dir);
            renameSync(moved, dir);
          }
        }
        assert.equal(store.current(), true);
        assert.equal(store.declarationRefresh().rebuild, false);
        assert.equal(publish().metadataCurrent, joint);
      }
    );
  }
}

test('links and overlay input still require full inspection', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const path = write('pkg/item.js', 'export {};');
  const sibling = write('pkg/extra.js', 'export {};');
  const outside = write('other.js', 'export {};');
  const pkg = join(root, 'pkg');
  const store = new Artifacts({}, new Map());
  store.read(pkg, sibling);
  store.read(pkg, path);
  assert.equal(store.current(new Map([[path, 'export const a=1;']])), false);
  renameSync(path, path + '.saved');
  symlinkSync(outside, path, 'file');
  assert.equal(store.current(), false);
});

test('a later pass rechecks the exact directory spelling even when the file is unchanged', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const pkg = join(root, 'pkg');
  const store = new Artifacts({}, new Map());
  for (const name of ['a', 'b']) {
    store.watchDeclaration(
      pkg,
      write('pkg/lib/' + name + '.d.ts', 'export {};')
    );
    assert.equal(
      store.read(pkg, write('pkg/lib/' + name + '.js', 'export {};')).status,
      'read'
    );
  }
  const {revisions} = store.declarationRefresh();
  renameSync(join(pkg, 'lib'), join(pkg, 'LIB'));
  assert.equal(store.current(), false);
  assert.equal(store.declarationRefresh().rebuild, true);
  assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
    name: 'AbortError',
  });
});

test('one ordinary file still has a fresh revision after replacement with identical bytes', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const store = new Artifacts({}, new Map());
  const path = write('item.d.ts', 'export {};');
  store.watchDeclaration(root, path);
  const {revisions, rebuild} = store.declarationRefresh();
  assert.equal(rebuild, false);
  renameSync(write('next.d.ts', 'export {};'), path);
  assert.equal(store.declarationRefresh().rebuild, true);
  assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
    name: 'AbortError',
  });
});

test('lazy publication shares the sibling pass but still confirms declarations after metadata changes', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const store = new Artifacts({}, new Map());
  const script = write('lib/panel.js', 'export {};');
  const declaration = write('lib/panel.d.ts', 'export {};');
  store.watchDeclaration(root, declaration);
  assert.equal(store.read(root, script).status, 'read');
  const {revisions} = store.declarationRefresh();
  const publish = () =>
    store.confirmUpdate(revisions, graph, graph, {
      artifacts: store,
      documents: new Map(),
    });
  const resolve = vi.spyOn(realpathSync, 'native');
  try {
    assert.equal(publish().metadataCurrent, true);
    if (process.platform !== 'win32') {
      const parent = join(root, 'lib');
      assert.equal(
        resolve.mock.calls.filter(([file]) => file === parent).length,
        1
      );
    }
    writeFileSync(script, 'export { };');
    assert.equal(publish().metadataCurrent, false);
    writeFileSync(declaration, 'export { };');
    assert.throws(publish, {name: 'AbortError'});
  } finally {
    resolve.mockRestore();
  }
});

test('retained observations respect their own permissions and do not supply a proof to a different recovery', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const script = write('lib/panel.js', 'export {};');
  const file = write('lib/panel.d.ts', 'export {};');
  const calls: string[] = [];
  let denied = false;
  const previous = new Artifacts(
    {
      allowRead(path) {
        calls.push(path);
        return !denied;
      },
    },
    new Map()
  );
  const next = new Artifacts(
    {
      allowRead(path) {
        calls.push(path);
        return true;
      },
    },
    new Map()
  );
  assert.equal(previous.read(root, script).status, 'read');
  next.watchDeclaration(root, file);
  const {revisions} = next.declarationRefresh();
  calls.length = 0;
  denied = true;
  const outcome = next.confirmUpdate(revisions, graph, graph, {
    artifacts: previous,
    documents: new Map(),
  });
  assert.equal(outcome.metadataCurrent, false);
  assert.deepEqual(calls, [script, file]);
});

test('a permission change during prior metadata verification takes effect before confirmation', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const script = write('pkg/panel.js', 'export {};');
  const file = write('pkg/panel.d.ts', 'export {};');
  let publish = false;
  const calls: string[] = [];
  const next = new Artifacts({}, new Map());
  const previous = new Artifacts(
    {
      allowRead() {
        if (publish) {
          next.options.allowRead = (path) => {
            calls.push(path);
            return false;
          };
        }
        return true;
      },
    },
    new Map()
  );

  previous.read(root, script);
  next.watchDeclaration(root, file);
  const {revisions} = next.declarationRefresh();
  publish = true;
  assert.throws(
    () =>
      next.confirmUpdate(revisions, graph, graph, {
        artifacts: previous,
        documents: new Map(),
      }),
    {name: 'AbortError'}
  );
  assert.deepEqual(calls, [file]);
});

test('a dynamic access policy is evaluated per inspected file', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  let observations = 0;
  let active = false;
  const store = new Artifacts({}, new Map());
  Object.defineProperty(store.options, 'allowRead', {
    get() {
      if (active && ++observations === 2) {
        return () => false;
      }
      return undefined;
    },
  });

  for (const name of ['a', 'b']) {
    store.watchDeclaration(root, write('pkg/' + name + '.d.ts', 'export {};'));
  }
  active = true;
  assert.equal(store.declarationRefresh().rebuild, true);
  assert.equal(observations, 2);
});

test('a case-only ancestor rename between siblings invalidates confirmation', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const store = new Artifacts({}, new Map());
  const folder = join(root, 'pkg', 'lib');
  const renamed = join(root, 'pkg', 'LIB');
  const first = write('pkg/lib/classes/a.d.ts', 'export {};');
  const last = write('pkg/lib/classes/b.d.ts', 'export {};');
  const gap = join(root, 'missing.d.ts');
  for (const file of [first, gap, last]) {
    store.watchDeclaration(root, file);
  }
  const {revisions} = store.declarationRefresh();
  const native = realpathSync.native;
  let swapped = false;
  const probe = vi
    .spyOn(realpathSync, 'native')
    .mockImplementation((path, options) => {
      if (path === gap && !swapped) {
        renameSync(folder, renamed);
        swapped = true;
      }
      return native(path, options);
    });
  try {
    assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
      name: 'AbortError',
    });
    assert.equal(swapped, true);
    const changed = store.declarationRefresh();
    assert.equal(changed.rebuild, true);
    new Artifacts({}, new Map()).confirmUpdate(changed.revisions, graph, graph);
  } finally {
    probe.mockRestore();
    if (swapped) {
      renameSync(renamed, folder);
    }
  }
  store.confirmUpdate(revisions, graph, graph);
});

test('sibling validation preserves missing files and identity-only observations', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const pkg = join(root, 'pkg');
  const sibling = write('pkg/a.js', 'export {};');
  const path = write('pkg/b.js', 'export {};');
  const absent = join(pkg, 'missing.js');
  const store = new Artifacts({}, new Map());
  assert.equal(store.read(pkg, sibling).status, 'read');
  assert.equal(store.identity(pkg, path), path);
  store.read(pkg, absent);
  assert.equal(store.current(), true);

  renameSync(path, path + '.saved');
  symlinkSync(sibling, path, 'file');
  assert.equal(store.current(), false);
  unlinkSync(path);
  renameSync(path + '.saved', path);
  assert.equal(store.current(), true);
  write('pkg/missing.js', 'export {};');
  assert.equal(store.current(), false);
});

test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'a permission change invalidates both kinds of file observation',
  (t) => {
    const {root, write} = createTestProject(t.onTestFinished);
    const store = new Artifacts({}, new Map());
    const file = write('b.d.ts', 'export {};');
    const script = write('b.js', 'export {};');
    store.watchDeclaration(root, file);
    assert.equal(store.read(root, script).status, 'read');
    const {revisions} = store.declarationRefresh();
    try {
      chmodSync(file, 0);
      chmodSync(script, 0);
      assert.equal(store.current(), false);
      assert.equal(store.declarationRefresh().rebuild, true);
      assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
        name: 'AbortError',
      });
    } finally {
      chmodSync(file, 0o600);
      chmodSync(script, 0o600);
    }
    const fresh = new Artifacts({}, new Map());
    fresh.watchDeclaration(root, file);
    assert.equal(fresh.read(root, script).status, 'read');
    assert.equal(fresh.declarationRefresh().rebuild, false);
    assert.equal(fresh.current(), true);
  }
);

test('host document iteration precedes access policy selection', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  const store = new Artifacts({}, new Map());
  store.read(root, write('panel.js', 'export {};'));

  class Documents extends Map<string, string> {
    override [Symbol.iterator]() {
      store.options.allowRead = () => false;
      return super[Symbol.iterator]();
    }
  }

  assert.equal(store.current(new Documents()), false);
  delete store.options.allowRead;
  const {revisions} = store.declarationRefresh();
  const outcome = store.confirmUpdate(revisions, graph, graph, {
    artifacts: store,
    documents: new Documents(),
  });
  assert.equal(outcome.metadataCurrent, false);
});

test('host options can provide a read policy without an own property', (t) => {
  const {root, write} = createTestProject(t.onTestFinished);
  let granted = true;
  const policy = new Proxy(
    {},
    {
      get(_target, key) {
        return key === 'allowRead' ? () => granted : undefined;
      },
    }
  );
  const store = new Artifacts(policy, new Map());
  store.watchDeclaration(root, write('panel.d.ts', 'export {};'));
  assert.equal(store.declarationRefresh().rebuild, false);

  granted = false;
  assert.equal(store.declarationRefresh().rebuild, true);
});

for (const phase of ['metadata', 'preflight', 'publication'] as const) {
  test.skipIf(process.platform === 'win32')(
    phase + ' rejects writes during final directory verification',
    (t) => {
      const {root, write} = createTestProject(t.onTestFinished);
      const store = new Artifacts({}, new Map());
      const file = write(
        phase === 'metadata' ? 'lib/panel.js' : 'lib/panel.d.ts',
        'export {};'
      );
      if (phase === 'metadata') {
        store.read(root, file);
      } else {
        store.watchDeclaration(root, file);
      }
      const {revisions} = store.declarationRefresh();
      const native = realpathSync.native;
      let changed = false;
      const spy = vi
        .spyOn(realpathSync, 'native')
        .mockImplementation((path, options) => {
          if (path === join(root, 'lib') && !changed) {
            changed = true;
            writeFileSync(file, 'export { };');
          }
          return native(path, options);
        });
      try {
        if (phase === 'preflight') {
          assert.equal(store.declarationRefresh().rebuild, true);
        } else if (phase === 'metadata') {
          assert.equal(store.current(), false);
        } else {
          assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
            name: 'AbortError',
          });
        }
        assert.equal(changed, true);
      } finally {
        spy.mockRestore();
      }
    }
  );
}

test.skipIf(process.platform === 'win32')(
  'directory exhaustion falls back to full inspection of later siblings',
  (t) => {
    const {root, write} = createTestProject(t.onTestFinished);
    const store = new Artifacts({}, new Map());
    for (let i = 0; i < 256; i++) {
      store.watchDeclaration(
        root,
        write('part' + i + '/lib/panel.d.ts', 'export {};')
      );
    }
    const last = write('extra/sub/leaf.d.ts', 'export {};');
    store.watchDeclaration(join(root, 'extra'), last);
    const proof = vi.spyOn(realpathSync, 'native');
    try {
      const {revisions, rebuild} = store.declarationRefresh();
      assert.equal(rebuild, false);
      assert.ok(proof.mock.calls.some(([file]) => file === last));
      store.confirmUpdate(revisions, graph, graph);
      writeFileSync(last, 'export { };');
      assert.equal(store.declarationRefresh().rebuild, true);
      assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
        name: 'AbortError',
      });
    } finally {
      proof.mockRestore();
    }
  }
);

test.skipIf(process.platform === 'win32')(
  'a transient closing error cannot replace verified observations',
  (t) => {
    const {root, write} = createTestProject(t.onTestFinished);
    const store = new Artifacts({}, new Map());
    store.watchDeclaration(root, write('lib/panel.d.ts', 'export {};'));
    store.read(root, write('lib/panel.js', 'export {};'));
    const {revisions} = store.declarationRefresh();
    const native = realpathSync.native;
    let fail = false;
    const probe = vi
      .spyOn(realpathSync, 'native')
      .mockImplementation((path, options) => {
        if (path === join(root, 'lib') && fail) {
          fail = false;
          throw Object.assign(new Error('Unavailable'), {code: 'EIO'});
        }
        return native(path, options);
      });
    try {
      fail = true;
      assert.equal(store.current(), false);
      assert.equal(store.current(), true);
      fail = true;
      const retry = store.declarationRefresh();
      assert.equal(retry.rebuild, true);
      assert.deepEqual(retry.revisions, revisions);
      fail = true;
      assert.throws(() => store.confirmUpdate(revisions, graph, graph), {
        name: 'AbortError',
      });
      assert.equal(store.declarationRefresh().rebuild, false);
      store.confirmUpdate(revisions, graph, graph);
    } finally {
      probe.mockRestore();
    }
  }
);
