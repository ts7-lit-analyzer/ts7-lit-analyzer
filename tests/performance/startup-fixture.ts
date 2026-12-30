import assert from 'node:assert/strict';
import {mkdirSync, symlinkSync, writeFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import {largeProject} from './large.js';

export const selections = [1, 100, 300];
export const failures = [0, 99, 299];
export const fileName = (i: number) =>
  'consumer-' + String(i).padStart(3, '0') + '.ts';
export function inputs(count: number) {
  assert.ok(selections.includes(count));
  return Array.from({length: count}, (_, i) => fileName(i));
}

// Both compilers start at consumer 0. The historical CLI builds its program
// from explicit paths, so the dashboard also imports the other consumers.
export function startupFixture(dir: string) {
  const {options} = largeProject();
  const write = (name: string, text: string) =>
    writeFileSync(join(dir, name), text);
  mkdirSync(join(dir, 'node_modules/perf-fields'), {recursive: true});
  for (const name of ['lit', '@material']) {
    symlinkSync(
      join(options.currentDirectory, 'node_modules', name),
      join(dir, 'node_modules', name),
      'dir'
    );
  }
  write('package.json', JSON.stringify({type: 'module'}));
  write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: 'ESNext',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        types: [],
      },
      include: ['*.ts'],
    })
  );
  write(
    'node_modules/perf-fields/package.json',
    JSON.stringify({
      name: 'perf-fields',
      version: '1.0.0',
      type: 'module',
      types: './field.d.ts',
      main: './field.js',
      exports: {'.': {types: './field.d.ts', default: './field.js'}},
    })
  );
  write(
    'node_modules/perf-fields/field.d.ts',
    [
      "import {LitElement} from 'lit';",
      'export declare class Field extends LitElement { label: string; }',
      "declare global { interface HTMLElementTagNameMap { 'perf-field': Field; } }",
    ].join('\n')
  );
  write(
    'node_modules/perf-fields/field.js',
    [
      "import {LitElement} from 'lit';",
      'export class Field extends LitElement { static properties = {label:{type:String}}; }',
      "customElements.define('perf-field', Field);",
    ].join('\n')
  );
  const names = inputs(selections.at(-1)!);
  for (const source of options.files) {
    const file = basename(source.fileName);
    const imports =
      file === 'dashboard.ts'
        ? names
            .slice(1)
            .map((name) => "import './" + name.slice(0, -3) + ".js';")
        : [];
    write(file, [source.text, ...imports].join('\n'));
  }
  for (const [i, name] of names.entries()) {
    const value = failures.includes(i) ? "'bad'" : '42';
    write(
      name,
      [
        "import {html} from 'lit';",
        "import 'perf-fields';",
        "import './card-499.js';",
        i === 0 ? "import './dashboard.js';" : '',
        'html`<perf-field label="ready"></perf-field>',
        '  <perf-card-499 .count=${' + value + '}></perf-card-499>`;',
      ].join('\n')
    );
  }
}

export const startupCases = selections.flatMap((count) =>
  [false, true].map((fast) => ({
    label: count + (fast ? '-fast' : '-full'),
    count,
    fast,
  }))
);
export type StartupCase = (typeof startupCases)[number];

export interface StartupInputs {
  preflight: string[];
  admission: string[][];
  analysis: string[][];
}

export function verifyStartupInputs(
  {count, fast}: StartupCase,
  trace: StartupInputs
) {
  const files = inputs(count);
  const first = files.slice(0, 1);
  assert.deepEqual(trace.preflight, files, 'Ordered preflight');
  assert.deepEqual(
    trace.admission,
    fast ? [files, first] : [files],
    'Scope admission'
  );
  assert.deepEqual(trace.analysis, [fast ? first : files], 'Analysis batches');
}

export function verifyStartupOutput(
  {count, fast}: StartupCase,
  stdout: string,
  historical = false
) {
  const files = String(count) + (count === 1 ? ' file' : ' files');
  const expected =
    fast || count === 1
      ? ['consumer-000.ts']
      : count === 100
        ? ['consumer-000.ts', 'consumer-099.ts']
        : ['consumer-000.ts', 'consumer-099.ts', 'consumer-299.ts'];
  const n = expected.length;
  const suffix = n === 1 ? '' : 's';
  const message = `Type '"bad"' is not assignable to 'number'`;
  if (historical) {
    assert.equal(
      stdout.trim().split(/\s+/).join(' '),
      [
        'Analyzing ' + files + '...',
        ...expected.map((file) => './' + file + ' 6:18 error ' + message),
        `✖ ${n} problem${suffix} in ${n} file${suffix} (${n} error${suffix}, 0 warnings)`,
      ].join(' ')
    );
    return;
  }
  const selected =
    fast && count > 1 ? '1 of ' + files + ' (stopped early)' : files;
  assert.deepEqual(stdout.trimEnd().split(/\r?\n/), [
    ...expected.map(
      (file) =>
        file +
        ':6:19–6:24  error  ' +
        message +
        '.  (no-incompatible-type-binding)'
    ),
    '',
    `Checked ${selected}. ${n} error${suffix}.`,
  ]);
}
