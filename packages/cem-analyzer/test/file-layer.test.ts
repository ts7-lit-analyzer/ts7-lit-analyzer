import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {API, type CreateSnapshotParams, type Snapshot} from 'typescript/async';
import {test, vi, type TestContext} from 'vitest';
import {createEmbeddedDiscovery, ProjectContext} from '../dist/embedded.js';

const fileName = '/virtual/main.ts';
const second = '/virtual/second.ts';
const text = 'export const value = 0;';
const changed = {[fileName]: 'export const value = 1;'};

function current(session: unknown) {
  return (session as {state: {snapshot: Snapshot}}).state.snapshot;
}

async function open(t: TestContext, bound?: number, closeError?: RegExp) {
  const client = new API({cwd: '/virtual', runExternalCode: false});
  const owner = new ProjectContext(client, bound);
  t.onTestFinished(() =>
    closeError ? assert.rejects(owner.dispose(), closeError) : owner.dispose()
  );
  const session = await createEmbeddedDiscovery(
    {
      mode: 'standalone',
      currentDirectory: '/virtual',
      rootFiles: [fileName, second],
      files: [
        {fileName, text},
        {fileName: second, text},
      ],
    },
    owner
  );
  const view = await session.collect();
  const snapshot = current(session);
  const native: {update(params: CreateSnapshotParams): Promise<Snapshot>} =
    snapshot;
  const update = vi.spyOn(native, 'update');
  const read = (files: Record<string, string> = changed) =>
    owner.read(view, (base) =>
      base.readLayer(files, async ({program, checker}) => {
        assert.notEqual(program, base.program);
        assert.notEqual(checker, base.checker);
        assert.equal(program.id, base.program.id);
        assert.equal((await base.program.getSourceFile(fileName))?.text, text);
        return (await program.getSourceFile(fileName))?.text;
      })
    );

  return {owner, session, view, read, update, snapshot, client};
}

test('layers serialize, reuse exact inputs and release before deriving another child', async (t) => {
  const {owner, view, read, update, session} = await open(t);
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const pair = {...changed, [second]: changed[fileName]};
  const first = owner.read(view, (base) =>
    base.readLayer(pair, async (layer) => {
      entered.resolve();
      await gate.promise;
      return () => layer.program;
    })
  );

  await entered.promise;
  const next = read({[second]: changed[fileName], ...changed});
  await setImmediate();
  assert.equal(update.mock.calls.length, 1);
  gate.resolve();
  assert.throws(await first, /expired/);
  assert.equal(await next, changed[fileName]);
  assert.equal(update.mock.calls.length, 1);

  const firstChild = await update.mock.results[0].value;
  const disposing = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const dispose = firstChild.dispose.bind(firstChild);
  const release = vi.spyOn(firstChild, 'dispose');
  release.mockImplementationOnce(async () => {
    disposing.resolve();
    await finish.promise;
    await dispose();
  });
  const replacement = read();
  await disposing.promise;
  await setImmediate();
  assert.equal(update.mock.calls.length, 1);
  finish.resolve();
  await replacement;
  assert.equal(release.mock.calls.length, 1);
  assert.ok(
    release.mock.invocationCallOrder[0] < update.mock.invocationCallOrder[1]
  );
  await read({[fileName]: 'export const value = 2;'});
  assert.equal(update.mock.calls.length, 3);
  assert.equal(await session.collect(), view);
  const last = await update.mock.results[2].value;
  await session.update([{fileName, text: text + '\n'}]);
  assert.ok(last.isDisposed(), 'a retained parent must retire its idle layer');
});

test('failed updates, unusable children, failed reads and cancellation do not poison a lease', async (t) => {
  const {owner, view, read, snapshot, update} = await open(t);
  const independent = await open(t);
  await independent.read();
  const parent = vi.spyOn(snapshot, 'dispose');
  update
    .mockRejectedValueOnce(new Error('update failed'))
    .mockResolvedValueOnce(snapshot);
  await assert.rejects(read(), /update failed/);
  await assert.rejects(read(), /independent/);
  assert.equal(parent.mock.calls.length, 0);

  const invalid = await snapshot.update({
    fileSystem: {kind: 'layer', files: changed},
  });
  const release = vi.spyOn(invalid, 'dispose');
  vi.spyOn(invalid, 'getProject').mockReturnValue(undefined);
  update.mockResolvedValueOnce(invalid);
  await assert.rejects(read(), /requested project/);
  assert.equal(release.mock.calls.length, 1);

  const controller = new AbortController();
  const expired = await owner.read(view, async (base) => {
    await assert.rejects(
      base.readLayer(changed, async () => {
        throw new Error('read failed');
      }),
      /read failed/
    );
    await assert.rejects(
      base.readLayer(
        changed,
        async () => {
          controller.abort(new Error('cancelled'));
        },
        {signal: controller.signal}
      ),
      /cancelled/
    );
    return base;
  });

  await assert.rejects(
    expired.readLayer(changed, async () => {}),
    /expired/
  );
  assert.equal(update.mock.calls.length, 6);
  for (const result of update.mock.results.slice(-2)) {
    assert.ok((await result.value).isDisposed());
  }

  assert.equal(await read(), changed[fileName]);
  await owner.dispose();
  assert.equal(await independent.read(), changed[fileName]);
  assert.equal(independent.update.mock.calls.length, 1);
});

for (const bound of [0, undefined]) {
  test(`updates supersede active layers without waiting, retention=${bound}`, async (t) => {
    const {owner, session, view, update, snapshot, client} = await open(
      t,
      bound
    );
    const entered = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    const pending = owner.read(view, (base) =>
      base.readLayer(changed, async () => {
        entered.resolve();
        await gate.promise;
      })
    );

    await entered.promise;
    const layer = await update.mock.results[0].value;
    const release = vi.spyOn(layer, 'dispose');
    const parent = vi.spyOn(snapshot, 'dispose');
    const close = vi.spyOn(client, 'close');
    await session.update([{fileName, text: text + '\n'}]);
    const closing = bound === undefined ? owner.dispose() : undefined;
    await setImmediate();
    assert.equal(parent.mock.calls.length, 0);
    assert.equal(release.mock.calls.length, 0);
    assert.equal(close.mock.calls.length, 0);
    gate.resolve();
    await assert.rejects(pending, /superseded/);
    await closing;
    assert.equal(release.mock.calls.length, 1);
    assert.equal(parent.mock.calls.length, 1);
    if (!closing) {
      assert.equal(close.mock.calls.length, 0);
      assert.notEqual(await session.collect(), view);
      await owner.dispose();
    }

    assert.ok(
      release.mock.invocationCallOrder[0] < parent.mock.invocationCallOrder[0]
    );
    assert.ok(
      parent.mock.invocationCallOrder[0] < close.mock.invocationCallOrder[0]
    );
  });
}

function failRelease(snapshot: Snapshot, message: string) {
  const dispose = snapshot.dispose.bind(snapshot);
  return vi.spyOn(snapshot, 'dispose').mockImplementationOnce(async () => {
    await dispose();
    throw new Error(message);
  });
}

test('a failed layer release on update still evicts its parent after a pending read', async (t) => {
  const {owner, session, view, read, update, snapshot} = await open(t, 0);
  await read();
  const release = failRelease(
    await update.mock.results[0].value,
    'layer release'
  );
  const parent = vi.spyOn(snapshot, 'dispose');
  const gate = Promise.withResolvers<void>();
  const pending = owner.read(view, async ({program}) => {
    await gate.promise;
    return (await program.getSourceFile(fileName))?.text;
  });

  try {
    await assert.rejects(
      session.update([{fileName, text: text + '\n'}]),
      /layer release/
    );
    assert.equal(release.mock.calls.length, 1);
    assert.equal(parent.mock.calls.length, 0);
    assert.notEqual(await session.collect(), view);
  } finally {
    gate.resolve();
    assert.equal(await pending, text);
  }

  assert.equal(parent.mock.calls.length, 1);
});

for (const failed of ['layer', 'history']) {
  test(`close drains pending readers and all snapshots after a failed ${failed} release`, async (t) => {
    const failure = new RegExp(failed + ' release');
    const {owner, session, snapshot, client} = await open(
      t,
      undefined,
      failure
    );
    const view = await session.update([{fileName, text: text + '\n'}]);
    const active = current(session);
    const update = vi.spyOn(active, 'update');
    await owner.read(view, (base) => base.readLayer(changed, async () => {}));
    const child = await update.mock.results[0].value;
    const release =
      failed === 'layer'
        ? failRelease(child, 'layer release')
        : vi.spyOn(child, 'dispose');
    const prior =
      failed === 'history'
        ? failRelease(snapshot, 'history release')
        : vi.spyOn(snapshot, 'dispose');
    const parent = vi.spyOn(active, 'dispose');
    const close = vi.spyOn(client, 'close');
    const gate = Promise.withResolvers<void>();
    const pending = owner.read(view, async ({program}) => {
      await gate.promise;
      return (await program.getSourceFile(fileName))?.text;
    });

    const closing = assert.rejects(owner.dispose(), failure);
    try {
      await vi.waitFor(() => assert.equal(release.mock.calls.length, 1));
      if (failed === 'layer') {
        await assert.rejects(release.mock.results[0].value, failure);
      }

      await setImmediate();
      assert.equal(parent.mock.calls.length, 0);
      assert.equal(close.mock.calls.length, 0);
    } finally {
      gate.resolve();
      assert.equal(await pending, text + '\n');
      await closing;
    }

    assert.equal(release.mock.calls.length, 1);
    assert.equal(prior.mock.calls.length, 1);
    assert.equal(parent.mock.calls.length, 1);
    assert.equal(close.mock.calls.length, 1);
    assert.ok(
      release.mock.invocationCallOrder[0] < parent.mock.invocationCallOrder[0]
    );
    assert.ok(
      parent.mock.invocationCallOrder[0] < close.mock.invocationCallOrder[0]
    );
  });
}
