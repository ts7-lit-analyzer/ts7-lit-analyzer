import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {packages} from '#release-policy';

const mode = process.argv[2];
assert.ok(mode === 'dev' || mode === 'distribution');

function checkEntry(folder: string, file: string) {
  const path = join('packages', folder, 'dist', file);
  const code = readFileSync(path, 'utf8');
  if (mode === 'dev') {
    assert.ok(
      code.trimEnd().endsWith('//# sourceMappingURL=' + file + '.map'),
      path
    );
    const map = JSON.parse(readFileSync(path + '.map', 'utf8'));
    const source = file === 'bin.js' ? 'bin.ts' : 'index.ts';
    assert.ok(map.sources.includes('../src/' + source), path);
    assert.ok(map.mappings.length > 0, path);
  } else {
    assert.doesNotMatch(code, /^\/\/# sourceMappingURL=/m, path);
  }
}

for (const folder of packages) {
  checkEntry(folder, folder === 'analyzer-cli' ? 'bin.js' : 'index.js');
  checkEntry(folder, 'index.d.ts');
}
checkEntry('vscode-extension', 'index.js');
