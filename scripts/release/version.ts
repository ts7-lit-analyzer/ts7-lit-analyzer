import assert from 'node:assert/strict';
import {parse} from 'yaml';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';

export const products = [
  'cem-analyzer',
  'analyzer-core',
  'analyzer-cli',
  'vscode-extension',
];
const constants = new Map([
  ['cem-analyzer', 'cemAnalyzerTs7PackageVersion'],
  ['analyzer-core', 'analyzerPackageVersion'],
]);

export function checkVersion(version: string) {
  assert.match(
    version,
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:[0-9A-Za-z-]*[a-zA-Z-][0-9A-Za-z-]*|0|[1-9]\d*)(?:\.(?:[0-9A-Za-z-]*[a-zA-Z-][0-9A-Za-z-]*|0|[1-9]\d*))*)?$/,
    'Expected an explicit SemVer without build metadata'
  );
}

function manifest(folder: string) {
  return JSON.parse(readFileSync(folder + '/package.json', 'utf8'));
}

export function verifyProducts() {
  const workspace = parse(readFileSync('pnpm-workspace.yaml', 'utf8'));
  assert.deepEqual(workspace.packages, ['packages/*']);
  assert.deepEqual(workspace.versioning.fixed, [
    products.map((product) => manifest('packages/' + product).name),
  ]);
  assert.equal(manifest('.').private, true);
  const folders = readdirSync('packages', {withFileTypes: true})
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.deepEqual(
    folders.sort(),
    products.toSorted(),
    'Unexpected package set'
  );
  const version: string = manifest('packages/analyzer-core').version;
  checkVersion(version);
  for (const product of products) {
    const pkg = manifest('packages/' + product);
    const editor = product === 'vscode-extension';
    assert.equal(
      pkg.name,
      editor ? 'ts7-lit-extension' : '@ts7-lit-analyzer/' + product
    );
    assert.equal(pkg.private ?? false, editor);
    assert.equal(pkg.version, version, product + ' version drift');
  }
  for (const [product, name] of constants) {
    const source = readFileSync(
      'packages/' + product + '/src/index.ts',
      'utf8'
    );
    assert.ok(
      source.includes('export const ' + name + " = '" + version + "';"),
      name + ' version drift'
    );
  }
  return version;
}

export function notes(markdown: string, version: string) {
  checkVersion(version);
  assert.match(markdown, /Keep a Changelog/);
  const base = 'https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/';
  assert.ok(
    markdown.includes(
      '[Unreleased]: ' + base + 'compare/v' + version + '...HEAD'
    )
  );
  assert.match(markdown, /^## \[Unreleased\]$/m);
  const sections = markdown.split(/^## /m);
  assert.ok(sections[1]?.startsWith('[Unreleased]\n'));
  const section = sections[2];
  assert.ok(section);
  const [title, ...lines] = section.split('\n');
  const date = title.slice(-10);
  assert.equal(title, '[' + version + '] - ' + date);
  assert.equal(new Date(date).toISOString().slice(0, 10), date);
  const links = markdown
    .split('\n')
    .filter((line) => line.startsWith('[' + version + ']: '));
  assert.equal(links.length, 1);
  assert.equal(
    links[0],
    '[' + version + ']: ' + base + 'releases/tag/v' + version
  );
  const body = lines
    .join('\n')
    .split(/^\[.+\]: /m)[0]
    .trim();
  assert.doesNotMatch(body, /\b(TODO|TBD|placeholder)\b/i);
  const groups = body.split(/^### /m);
  assert.equal(groups.shift(), '');
  assert.ok(groups.length);
  for (const group of groups) {
    assert.match(group, /^(Added|Changed|Deprecated|Removed|Fixed|Security)\n/);
    assert.match(group, /^- \S.{8,}/m);
    assert.doesNotMatch(
      group,
      /^- (?:version bump|bump(?:ed)? (?:the )?version|no changes|nothing yet)\b/im
    );
    for (const line of group.split('\n')) {
      if (/^- .*breaking:/i.test(line)) {
        assert.match(line, /^- \*\*Breaking:\*\* \S.+/);
      }
    }
  }
  return body;
}

if (import.meta.main) {
  const current = verifyProducts();
  const [requested, ...extra] = process.argv.slice(2);
  assert.equal(extra.length, 0);
  if (requested === '--check') {
    notes(readFileSync('CHANGELOG.md', 'utf8'), current);
  } else {
    checkVersion(requested);
    if (current !== requested) {
      execFileSync('pnpm', ['version', '-r', '--no-git-checks', requested], {
        stdio: 'inherit',
      });
      for (const [product, name] of constants) {
        const path = 'packages/' + product + '/src/index.ts';
        const source = readFileSync(path, 'utf8');
        const prefix = 'export const ' + name + " = '";
        writeFileSync(
          path,
          source.replace(prefix + current + "';", prefix + requested + "';")
        );
      }
    }
    assert.equal(verifyProducts(), requested);
  }
  console.log('Verified four products at ' + verifyProducts());
}
