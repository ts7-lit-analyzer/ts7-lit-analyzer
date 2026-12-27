import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {isAbsolute, join, resolve} from 'node:path';
import {notes, products, verifyProducts} from './version.js';

export function digest(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function inspectReadme(text: string) {
  assert.match(text, /^# .+/);
  assert.match(text, /^pnpm add .+@alpha$/m);
  assert.doesNotMatch(
    text,
    /^#+ (?:Adding a rule|For contributors|Development|Build from source)|pnpm (?:link|build|fixtures:)/im
  );
  for (const [, inline, reference] of text.matchAll(
    /\]\(([^)]+)\)|^\[[^\]]+\]: (\S+)/gm
  )) {
    const link = inline ?? reference;
    if (link?.startsWith('#')) {
      continue;
    }
    assert.ok(
      link && new URL(link).protocol === 'https:',
      'Use an absolute HTTPS link: ' + link
    );
  }
}

export function inspectArchive(path: string, folder: string, version: string) {
  const name = '@ts7-lit-analyzer/' + folder;
  const extract = (file: string) =>
    execFileSync('tar', ['-xOf', path, 'package/' + file], {encoding: 'utf8'});
  const pkg = JSON.parse(extract('package.json'));
  assert.equal(pkg.name, name);
  assert.equal(pkg.version, version);
  assert.ok(!pkg.private && pkg.description?.trim());
  assert.equal(pkg.license, 'BSD-3-Clause');
  assert.equal(pkg.repository.directory, 'packages/' + folder);
  assert.equal(
    pkg.repository.url,
    'git+https://github.com/ts7-lit-analyzer/ts7-lit-analyzer.git'
  );
  const index = products.indexOf(folder);
  assert.deepEqual(
    Object.keys(pkg.dependencies).filter((key) =>
      key.startsWith('@ts7-lit-analyzer/')
    ),
    index ? ['@ts7-lit-analyzer/' + products[index - 1]] : []
  );
  if (index) {
    assert.equal(
      pkg.dependencies['@ts7-lit-analyzer/' + products[index - 1]],
      version
    );
  }
  const readme = extract('README.md');
  inspectReadme(readme);
  assert.ok(readme.includes(name + '@alpha'));
  if (folder === 'analyzer-cli') {
    assert.ok(
      readme.includes(
        'pnpm add -D ' + name + '@alpha\npnpm exec ts7-lit-analyzer\n'
      )
    );
  } else if (folder === 'cem-analyzer') {
    assert.match(
      readme,
      /createDiscoverySession[\s\S]+byTagName[\s\S]+issues[\s\S]+dispose/
    );
  } else {
    assert.match(
      readme,
      /analyzeFile[\s\S]+diagnostics[\s\S]+issues[\s\S]+indexFile[\s\S]+dispose/
    );
  }
  return readme;
}

export function pack(destination: string) {
  assert.ok(isAbsolute(destination));
  const version = verifyProducts();
  const packages = join(destination, 'npm');
  mkdirSync(packages, {recursive: true});
  assert.equal(readdirSync(destination).length, 1);
  assert.equal(readdirSync(packages).length, 0);
  const hashes: Record<string, string> = {};
  for (const folder of products.slice(0, 3)) {
    execFileSync('pnpm', ['pack', '--pack-destination', packages], {
      cwd: 'packages/' + folder,
      stdio: 'inherit',
    });
    const file = 'ts7-lit-analyzer-' + folder + '-' + version + '.tgz';
    const archive = join(packages, file);
    inspectArchive(archive, folder, version);
    hashes['npm/' + file] = digest(archive);
  }
  assert.equal(readdirSync(packages).length, 3);
  const vsix = 'ts7-lit-extension-' + version + '.vsix';
  const file = join(destination, vsix);
  execFileSync('pnpm', ['run', 'package:vsix', '--out', file], {
    cwd: 'packages/vscode-extension',
    stdio: 'inherit',
  });
  const extension = JSON.parse(
    execFileSync('unzip', ['-p', file, 'extension/package.json'], {
      encoding: 'utf8',
    })
  );
  assert.equal(extension.version, version);
  assert.equal(extension.name, 'ts7-lit-extension');
  hashes[vsix] = digest(file);
  const body = notes(readFileSync('CHANGELOG.md', 'utf8'), version);
  const guidance = readFileSync('docs/release-install.md', 'utf8');
  writeFileSync(join(destination, 'notes.md'), body + '\n\n' + guidance);
  writeFileSync(
    join(destination, 'SHA256SUMS'),
    Object.entries(hashes)
      .map(([name, value]) => value + '  ' + name.split('/').at(-1) + '\n')
      .join('')
  );
  writeFileSync(join(destination, 'hashes.json'), JSON.stringify(hashes));
}

if (import.meta.main) {
  assert.equal(process.argv.length, 3);
  pack(resolve(process.argv[2]));
}
