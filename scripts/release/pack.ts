import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
  copyFileSync,
  globSync,
  mkdtempDisposableSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, isAbsolute, join, resolve} from 'node:path';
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

function distributionFiles(folder: string, sources: string[]) {
  const files = ['LICENSE', 'README.md', 'package.json'];
  for (const source of sources) {
    if (source.endsWith('.test.ts') || source.endsWith('.d.ts')) {
      continue;
    }
    const stem = 'dist/' + source.slice(0, -3);
    files.push(stem + '.js');
    if (folder !== 'analyzer-cli' || source === 'index.ts') {
      files.push(stem + '.d.ts');
    }
  }
  return files.sort();
}

function packNpm(folder: string, destination: string) {
  const root = resolve('packages', folder);
  using staging = mkdtempDisposableSync(join(tmpdir(), 'lit-pack-'));
  for (const name of ['package.json', 'README.md']) {
    copyFileSync(join(root, name), join(staging.path, name));
  }
  copyFileSync('LICENSE', join(staging.path, 'LICENSE'));
  // Let pnpm resolve workspace:* against the installed packages.
  symlinkSync(
    join(root, 'node_modules'),
    join(staging.path, 'node_modules'),
    'junction'
  );
  for (const file of globSync('dist/**/*.{js,d.ts}', {cwd: root})) {
    const target = join(staging.path, file);
    mkdirSync(dirname(target), {recursive: true});
    const code = readFileSync(join(root, file), 'utf8');
    writeFileSync(
      target,
      code.replace(/\n\/\/# sourceMappingURL=[^\r\n]+\.map\s*$/, '\n')
    );
  }
  execFileSync('pnpm', ['pack', '--pack-destination', destination], {
    cwd: staging.path,
  });
}

export function inspectDistribution(path: string, folder: string) {
  const sources = globSync('**/*.ts', {cwd: join('packages', folder, 'src')});
  const entries = execFileSync('tar', ['-tzf', path], {encoding: 'utf8'})
    .trimEnd()
    .split('\n');
  assert.deepEqual(
    entries.sort(),
    distributionFiles(folder, sources).map((file) => 'package/' + file)
  );
  const output = execFileSync(
    'tar',
    [
      '-xOf',
      path,
      ...entries.filter((entry) => entry.startsWith('package/dist/')),
    ],
    {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    }
  );
  assert.doesNotMatch(
    output,
    /^\/\/[#@]\s*sourceMappingURL=/m,
    'Unexpected source map reference'
  );
}

export function inspectArchive(path: string, folder: string, version: string) {
  inspectDistribution(path, folder);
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

export function packPackages(packages: string, version: string) {
  mkdirSync(packages, {recursive: true});
  assert.equal(readdirSync(packages).length, 0);
  const hashes: Record<string, string> = {};
  for (const folder of products.slice(0, 3)) {
    packNpm(folder, packages);
    const file = 'ts7-lit-analyzer-' + folder + '-' + version + '.tgz';
    const archive = join(packages, file);
    inspectArchive(archive, folder, version);
    hashes['npm/' + file] = digest(archive);
  }
  assert.equal(readdirSync(packages).length, 3);
  return hashes;
}

export function pack(destination: string) {
  assert.ok(isAbsolute(destination));
  const version = verifyProducts();
  const packages = join(destination, 'npm');
  mkdirSync(destination, {recursive: true});
  assert.equal(readdirSync(destination).length, 0);
  const hashes = packPackages(packages, version);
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
