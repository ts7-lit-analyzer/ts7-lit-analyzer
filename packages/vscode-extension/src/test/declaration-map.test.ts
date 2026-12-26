import {suite, test} from 'vitest';
import assert from 'node:assert/strict';
import {
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
  mkdir,
} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {NavigationFiles} from '../host/navigation-files.js';

suite('Declaration maps', () => {
  test('read budget rejects escaping links, non-files, excessive file count and bytes', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'map-budget-')));
    try {
      const dir = join(root, 'kit');
      await mkdir(dir);
      const file = join(dir, 'a.d.ts');
      await writeFile(join(dir, 'package.json'), '{}');
      await writeFile(file, '');
      await writeFile(join(root, 'outside.ts'), 'throw new Error()');
      await symlink('../outside.ts', join(dir, 'escape.ts'));
      const files = new NavigationFiles();
      const declaration = files.declaration(file)!;
      const input = (name: string) => files.input(join(dir, name), declaration);
      for (const name of ['../outside.ts', 'escape.ts', '.'])
        assert.throws(() => input(name));
      const huge = 'a'.repeat(2 * 1024 * 1024);
      await writeFile(join(dir, 'a.map'), huge);
      await assert.rejects(files.read(input('a.map'), true));
      await writeFile(join(dir, 'b.ts'), huge + '!');
      await assert.rejects(files.read(input('b.ts')));
      const many = new NavigationFiles();
      const other = many.declaration(file)!;
      assert.throws(() => many.input(join(dir, 'a.map'), declaration));
      await assert.rejects(many.read(input('a.map'), true), /Unauthorized/);

      for (let index = 0; index <= 32; index++) {
        const name = String(index);
        await writeFile(join(dir, name), index < 4 ? huge : 'x');
        const read = many.read(many.input(join(dir, name), other));
        if (index < 4) assert.equal(await read, huge);
        else if (index < 32) await assert.rejects(read, /Invalid file/);
        else await assert.rejects(read, /Too many/);
      }
    } finally {
      await rm(root, {recursive: true, force: true});
    }
  });
});
