import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  coverage,
  expected,
  location,
  profile,
  selection,
} from '../../../tests/scenarios/rule-inventory.ts';

const repository = fileURLToPath(new URL('../../../', import.meta.url));
const legacy = createRequire(
  join(repository, 'tests/fixtures/legacy/package.json')
);
const ts = legacy('typescript');
assert.equal(ts.version, '5.2.2');
assert.equal(legacy('lit-analyzer/package.json').version, '2.0.3');
const legacyBin = legacy.resolve('lit-analyzer/cli.js');
assert.equal(createRequire(legacyBin)('typescript').version, ts.version);
legacy('lit-analyzer/lib/analyze/ts-module.js').setTypescriptModule(ts);
const {compileTypescript, readLitAnalyzerConfigFromTsConfig} = legacy(
  'lit-analyzer/lib/cli/compile.js'
);
const {DefaultLitAnalyzerContext} = legacy(
  'lit-analyzer/lib/analyze/default-lit-analyzer-context.js'
);
const {LitAnalyzer} = legacy('lit-analyzer/lib/analyze/lit-analyzer.js');
const {makeConfig} = legacy('lit-analyzer/lib/analyze/lit-analyzer-config.js');

const registration = {
  fileName: 'registration.ts',
  text: [
    "import {html} from 'lit';",
    'export class Badge extends HTMLElement {}',
    'customElements.define("x-badge", Badge);',
    'declare global { interface HTMLElementTagNameMap { "x-badge": Badge } }',
    'html`<input .value=${42}>`;',
  ].join('\n'),
};

const currentOnly = new Set([
  'declarations.ts:4',
  'declarations.ts:5',
  'declarations.ts:10',
  'templates.ts:10',
  'templates.ts:13',
  'templates.ts:19',
  'templates.ts:23',
  'templates.ts:25',
  'templates.ts:26',
]);

const locationOrRuleChanges = new Map([
  ['declarations.ts:17', {line: 16, column: 7, target: 'Counter'}],
  [
    'declarations.ts:19',
    {
      line: 18,
      column: 7,
      target: 'List',
      source: 'no-missing-element-type-definition',
      severity: 'warning',
    },
  ],
  ['templates.ts:15', {source: 'no-incompatible-type-binding'}],
  ['templates.ts:24', {column: 21, target: 'slot'}],
]);

function compareSites(a, b) {
  return (
    a.fileName.localeCompare(b.fileName, 'en') ||
    a.line - b.line ||
    a.column - b.column
  );
}

function currentSite({fileName, range, source, severity, message}) {
  const {text} = selection.find((file) => file.fileName === fileName);
  const preceding = text.slice(0, range.start).split('\r\n');
  return {
    fileName,
    line: preceding.length,
    column: preceding.at(-1).length + 1,
    target: text.slice(range.start, range.end),
    source,
    severity,
    message,
  };
}

function analyzeLegacy(workspace, names) {
  const settings = readLitAnalyzerConfigFromTsConfig();
  assert.equal(settings.strict, profile.strict);
  assert.deepEqual(settings.rules, profile.rules);
  const {program, files} = compileTypescript(
    names.map((name) => join(workspace, name))
  );
  for (const local of [files, program.getSourceFiles()]) {
    assert.deepEqual(
      local
        .map(({fileName}) => fileName)
        .filter((name) => dirname(name) === workspace)
        .map((name) => basename(name))
        .sort(),
      names.toSorted()
    );
  }
  const context = new DefaultLitAnalyzerContext({
    ts,
    getProgram: () => program,
  });
  context.updateConfig(makeConfig(settings));
  const analyzer = new LitAnalyzer(context);
  return files
    .flatMap((file) =>
      analyzer.getDiagnosticsInFile(file).map((issue) => {
        const {start, end} = issue.location;
        const {line, character} = file.getLineAndCharacterOfPosition(start);
        return {
          fileName: basename(file.fileName),
          line: line + 1,
          column: character + 1,
          target: file.text.slice(start, end),
          source: issue.source,
          severity: issue.severity,
          message: issue.message,
        };
      })
    )
    .sort(compareSites);
}

function legacyCliSites(output, names) {
  const sites = [];
  let fileName;
  for (const line of output.split(/[\r\n]+/)) {
    const heading = line.trim().replace(/^\.\//, '');
    if (names.includes(heading)) {
      fileName = heading;
      continue;
    }
    const match = /^\s*(\d+):(\d+)\s+(error|warning)\s+(.*)$/.exec(line);
    if (!match) continue;
    assert.ok(fileName, line + '\n' + output);
    sites.push({
      fileName,
      line: Number(match[1]),
      column: Number(match[2]) + 1,
      severity: match[3],
      message: match[4],
    });
  }
  return sites.sort(compareSites);
}

function checkCli(bin, flags, workspace, names) {
  const result = spawnSync(process.execPath, [bin, ...names, ...flags], {
    cwd: workspace,
    encoding: 'utf8',
    timeout: 45000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout;
}

const files = [...selection, registration];
const configuredFiles = files.map(({fileName}) => fileName);
const current = expected.map(currentSite);
const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'lit-parity-')));
const previousDirectory = process.cwd();
try {
  for (const {fileName, text} of files)
    writeFileSync(join(workspace, fileName), text);
  writeFileSync(join(workspace, 'package.json'), '{"type":"module"}');
  writeFileSync(
    join(workspace, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        module: 'NodeNext',
        strict: true,
        plugins: ['ts-lit-plugin', 'ts7-lit-analyzer'].map((name) => ({
          name,
          ...profile,
        })),
      },
      include: ['*.ts'],
    })
  );
  symlinkSync(
    join(repository, 'tests/fixtures/reference/node_modules'),
    join(workspace, 'node_modules'),
    'dir'
  );

  process.chdir(workspace);
  for (const count of [3, 4]) {
    const names = configuredFiles.slice(0, count);
    const sites = [...current];
    if (count === 4) {
      sites.push({
        fileName: registration.fileName,
        line: 5,
        column: 14,
        target: 'value',
        source: 'no-incompatible-type-binding',
        severity: 'error',
        message: "Type '42' is not assignable to 'string'.",
      });
    }
    sites.sort(compareSites);
    const currentOutput = checkCli(
      join(repository, 'packages/analyzer-cli/dist/bin.js'),
      ['--format', 'list', '--no-color', '--show-incomplete'],
      workspace,
      names
    );
    const currentLines = sites.map((site) => {
      const {fileName, line, column, target, severity, message, source} = site;
      return `${fileName}:${line}:${column}–${line}:${column + target.length}  ${severity}  ${message}  (${source})`;
    });
    assert.deepEqual(currentOutput.trimEnd().split(/\r?\n/), [
      ...currentLines,
      '',
      'Incomplete coverage — 1 issue',
      '',
      `${location(coverage)}  issue  ${coverage.message}  (${coverage.code})`,
      '',
      `Checked ${count} files. ${count + 13} errors. 9 warnings.`,
    ]);

    const legacyOutput = checkCli(
      legacyBin,
      ['--format', 'list', '--noColor'],
      workspace,
      names
    );
    const historical = analyzeLegacy(workspace, names);
    const nullable = historical.find(
      (site) => site.fileName === 'templates.ts' && site.line === 9
    );
    assert.equal(
      nullable?.message,
      "This attribute binds the type 'string | null' which can end up binding the string 'null'."
    );
    assert.deepEqual(
      legacyCliSites(legacyOutput, names),
      historical.map(({source: _source, target: _target, ...site}) => site),
      legacyOutput
    );
    assert.match(
      legacyOutput,
      new RegExp(
        `\\b${count + 13} problems in ${count} files \\(\\b${count + 6} errors, 7 warnings\\)`
      )
    );
    const expectedHistorical = sites
      .filter(({fileName, line}) => !currentOnly.has(`${fileName}:${line}`))
      .map(({message: _message, ...site}) => {
        const key = `${site.fileName}:${site.line}`;
        if (count === 3 && key === 'imports.ts:2') {
          return {...site, source: 'no-unknown-tag-name'};
        }
        return {...site, ...locationOrRuleChanges.get(key)};
      })
      .sort(compareSites);
    assert.deepEqual(
      historical.map(({message: _message, ...site}) => site),
      expectedHistorical
    );
    for (const {fileName, text} of files) {
      assert.equal(readFileSync(join(workspace, fileName), 'utf8'), text);
    }
    console.log(
      JSON.stringify(
        {
          configuredFiles,
          selected: names,
          historical,
          current: sites,
          coverage,
        },
        null,
        2
      )
    );
  }
} finally {
  process.chdir(previousDirectory);
  rmSync(workspace, {recursive: true, force: true});
}
