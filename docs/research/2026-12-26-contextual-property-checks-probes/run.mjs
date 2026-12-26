import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';

const require = createRequire(resolve('package.json'));
const {API, ModuleKind, ModuleResolutionKind} = require('typescript/async');
const {
  getTokenAtPosition,
  isBinaryExpression,
  isSetAccessorDeclaration,
  ScriptTarget,
} = require('typescript/ast');
const memory = process.env.LIT_PERF_RESOURCES
  ? await import('../../../tests/performance/resources.ts')
  : undefined;
const size = Number(process.argv[2] ?? 150);
const cards = Number(process.argv[3] ?? 0);
const contextual = !process.argv.includes('--ordinary');
const single = process.argv.includes('--single');
const configured = process.argv.includes('--configured');
assert.ok(Number.isSafeInteger(size) && size > 0);
assert.ok(Number.isSafeInteger(cards) && cards >= 0);
const observe = process.argv.includes('--observe');
const cwd = resolve('tests/fixtures/reference');
const owner = resolve(cwd, 'src/header.ts');
const first = resolve(cwd, 'src/page.ts');
const second = resolve(cwd, 'src/second.ts');
const api = new API({cwd, runExternalCode: false, collectTiming: observe});
const counts = {created: 0, disposed: 0, live: 0, maxLive: 0};
const samples = [];
const member = 'leftIcons';

function declaration(choice) {
  return [
    'type Icon = ' + choice + ';',
    'class Header extends HTMLElement {',
    '  get leftIcons(): number { return 0; }',
    '  set leftIcons(value: Icon[]) {}',
    '}',
    'declare global { interface HTMLElementTagNameMap { "x-header": Header } }',
    'customElements.define("x-header", Header);',
    'export {};',
  ].join('\n');
}

// The fixture supplies exact, independently known ranges. It does not parse Lit.
function page(length, typo = false) {
  const sites = [];
  let text =
    'import {html} from "lit";\nimport "./header.js";\nexport const view = html`\n';
  for (let i = 0; i < length; i++) {
    text += '👍<x-header .';
    const nameStart = text.length;
    text += member + '=${';
    const value =
      typo && i === length - 1 ? 'typo' : i % 3 === 1 ? 'search' : 'back';
    const expression = "['" + value + "']" + (i % 3 === 2 ? ' as const' : '');
    const start = text.length;
    text += expression;
    sites.push({nameStart, start, end: text.length, value});
    text += '}></x-header>\r\n';
  }
  return {text: text + '`;', sites};
}

function projectFile(input) {
  let text = '';
  let cursor = 0;
  const sites = [];
  for (const site of input.sites) {
    assert.ok(site.start >= cursor);
    assert.equal(
      input.text.slice(site.nameStart, site.nameStart + member.length),
      member
    );
    text += input.text.slice(cursor, site.start);
    const start = text.length;
    text += '((null! as globalThis.HTMLElementTagNameMap["x-header"]).';
    const name = text.length;
    text += member + ' = (';
    const rhs = text.length;
    text += input.text.slice(site.start, site.end);
    text += '))';
    sites.push({site, start, name, rhs, end: text.length});
    cursor = site.end;
  }
  return {text: text + input.text.slice(cursor), sites};
}

function nodeIn(source, start, end) {
  let node = getTokenAtPosition(source, start);
  while (node && node.end < end) {
    node = node.parent;
  }
  assert.equal(node.getStart(), start);
  assert.equal(node.end, end);
  return node;
}

async function ordinary(project, name, input) {
  const {program, checker} = project;
  const file = await program.getSourceFile(name);
  const component = await program.getSourceFile(owner);
  assert.equal(file.text, input.text);
  const setter = getTokenAtPosition(
    component,
    component.text.indexOf('set ' + member) + 4
  ).parent;
  assert.ok(isSetAccessorDeclaration(setter));
  const sources = input.sites.map(({start, end}) => nodeIn(file, start, end));
  const [target, ...values] = await checker.getTypeAtLocation([
    setter.parameters[0],
    ...sources,
  ]);
  const accepted = await Promise.all(
    values.map((v) => checker.isTypeAssignableTo(v, target))
  );
  return input.sites.filter((_, i) => !accepted[i]);
}

async function checkLayer(project, name, input, layer) {
  const {program, checker} = project;
  const file = await program.getSourceFile(name);
  assert.equal(file.text, layer.text);
  const nodes = layer.sites.map(({site, start, name, rhs, end}) => {
    const token = getTokenAtPosition(file, name);
    const assignment = token.parent.parent;
    assert.ok(isBinaryExpression(assignment));
    assert.equal(token.getStart(), name);
    assert.equal(assignment.getStart(), start + 1);
    assert.equal(assignment.end, end - 1);
    assert.equal(token.getText(), member);
    assert.equal(assignment.right.getStart() + 1, rhs);
    assert.equal(
      file.text.slice(rhs, assignment.right.end - 1),
      input.text.slice(site.start, site.end)
    );
    return assignment;
  });

  const symbols = await checker.getSymbolAtLocation(
    nodes.map((n) => n.left.name)
  );
  for (const symbol of new Set(symbols)) {
    const setter = symbol.declarations.filter(isSetAccessorDeclaration.Handle);
    assert.equal(setter.length, 1);
    const node = await setter[0].resolve();
    assert.equal(node.getSourceFile().fileName, owner);
    assert.equal(
      node.name.getStart(),
      node.getSourceFile().text.indexOf('set ' + member) + 4
    );
  }

  const types = await checker.getTypeAtLocation(
    nodes.flatMap((n) => [n.left, n.right])
  );
  const accepted = await Promise.all(
    nodes.map((_, i) =>
      checker.isTypeAssignableTo(types[i * 2 + 1], types[i * 2])
    )
  );
  const diagnostics = await program.getSemanticDiagnostics(name);
  const failed = new Set();
  for (const diagnostic of diagnostics) {
    const hits = layer.sites.filter(
      (s) => diagnostic.pos >= s.start && diagnostic.end <= s.end
    );
    assert.equal(hits.length, 1);
    failed.add(hits[0].site.nameStart);
  }
  const rejected = layer.sites
    .filter((_, i) => !accepted[i])
    .map(({site}) => site.nameStart);
  assert.deepEqual([...failed], rejected);
  return rejected;
}

const files = {
  [owner]: declaration("'back' | 'search'"),
  [first]: page(size).text,
  [second]: page(1).text,
};

for (let i = 0; i < cards; i++) {
  files[resolve(cwd, 'src/demo-' + i + '.ts')] = [
    "import {html, LitElement} from 'lit';",
    'export class Demo' +
      i +
      ' extends LitElement { render() {return html`<em>demo</em>`;} }',
    "customElements.define('demo-" + i + "', Demo" + i + ');',
  ].join('\n');
}

if (cards) {
  files[resolve(cwd, 'src/library.ts')] = "import '@material/web/all.js';";
}

const opts = {
  target: ScriptTarget.ESNext,
  module: ModuleKind.NodeNext,
  moduleResolution: ModuleResolutionKind.NodeNext,
  types: [],
  strict: true,
  skipLibCheck: true,
  noEmit: true,
};

const config = resolve(cwd, 'context-lifetime.json');
function createBase() {
  if (!configured) {
    return api.createSnapshot({
      fileSystem: {kind: 'layer', files},
      createPrograms: [{rootFiles: Object.keys(files), compilerOptions: opts}],
    });
  }

  const contents = JSON.stringify({
    compilerOptions: {
      ...opts,
      target: 'ESNext',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
    },
    files: Object.keys(files),
  });
  return api.createSnapshot({
    fileSystem: {kind: 'layer', files: {...files, [config]: contents}},
    openProjects: [config],
    ensurePrograms: true,
  });
}

let base;
let id;
let cached;

async function retire() {
  if (!cached) {
    return;
  }
  await cached.snapshot.dispose();
  assert.ok(cached.snapshot.isDisposed());
  counts.disposed++;
  counts.live--;
  cached = undefined;
}

async function change(file, text) {
  await retire();
  const next = await base.update({
    fileSystem: {kind: 'layer', files: {[file]: text}},
    ensurePrograms: [id],
  });
  assert.notEqual(next, base);
  await base.dispose();
  base = next;
}

async function verify(batch, info) {
  const project = base.getProject(id);
  const candidates = new Map();
  for (const [name, input] of batch) {
    const sites = await ordinary(project, name, input);
    if (sites.length) {
      candidates.set(name, {text: input.text, sites});
    }
  }

  if (!contextual || !candidates.size) {
    return new Map(
      [...candidates].map(([name, {sites}]) => [
        name,
        sites.map((s) => s.nameStart),
      ])
    );
  }

  function requestedAnswers() {
    return new Map(
      [...candidates.keys()].map((name) => [name, cached.answers.get(name)])
    );
  }

  if (
    cached &&
    [...candidates].every(([name, input]) =>
      isDeepStrictEqual(cached.inputs.get(name), input)
    )
  ) {
    assert.equal(cached.base, base);
    return requestedAnswers();
  }

  // An immutable layer can only grow by replacement. Always branch from the base.
  const inputs = new Map([...(cached?.inputs ?? []), ...candidates]);
  await retire();
  const projected = new Map(
    [...inputs].map(([name, input]) => [name, projectFile(input)])
  );
  const overlays = Object.fromEntries(
    [...projected].map(([name, p]) => [name, p.text])
  );
  const start = observe ? performance.now() : 0;
  const snapshot = await base.update({
    fileSystem: {kind: 'layer', files: overlays},
    ensurePrograms: [id],
  });
  if (observe) {
    info.update = performance.now() - start;
    info.projectedFiles = projected.size;
  }

  assert.notEqual(snapshot, base);
  counts.created++;
  counts.live++;
  counts.maxLive = Math.max(counts.maxLive, counts.live);
  assert.equal(counts.live, 1);
  const next = snapshot.getProject(id);
  const answers = new Map();
  cached = {base, snapshot, inputs, answers};
  assert.equal(next.id, project.id);
  for (const [name, input] of inputs) {
    answers.set(name, await checkLayer(next, name, input, projected.get(name)));
    assert.equal((await project.program.getSourceFile(name)).text, input.text);
  }
  return requestedAnswers();
}

async function measure(label, batch, edit, allowed = ['back', 'search']) {
  if (observe) {
    await api.resetTimingInfo();
  }
  const counters = observe ? (await api.getTimingInfo()).totals : undefined;
  const details = {};
  const before = counts.created;
  const start = performance.now();
  if (edit) {
    await change(...edit);
  }

  const ready = performance.now();
  const answers = await verify(batch, details);
  const end = performance.now();
  for (const name of answers.keys()) {
    assert.ok(batch.some(([fileName]) => fileName === name));
  }

  const info = {
    label,
    ...details,
    created: counts.created - before,
    live: counts.live,
    total: end - start,
    check: end - ready,
  };
  if (observe) {
    const after = (await api.getTimingInfo()).totals;
    for (const key of [
      'requestCount',
      'bytesSent',
      'bytesReceived',
      'sourceFilesFetched',
    ]) {
      info[key] = after[key] - counters[key];
    }
  }

  for (const [name, input] of batch) {
    const expected = input.sites.filter((s) =>
      allowed.length === 0 ? false : !contextual || !allowed.includes(s.value)
    );
    assert.deepEqual(
      answers.get(name) ?? [],
      expected.map((s) => s.nameStart),
      label
    );
  }

  samples.push(info);
  await memory?.settled(label);
}

try {
  base = await createBase();
  const project = configured
    ? base.getConfiguredProject(config)
    : base.operation.createdPrograms[0].getProject();
  id = project.id;
  const a = page(size);
  const b = page(1);
  const typo = page(size, true);
  const inputs = [[first, a]];
  const both = single ? inputs : [...inputs, [second, b]];
  const membership = (await project.program.getSourceFileNames()).length;
  assert.ok(membership >= cards + 3);
  assert.equal((await ordinary(project, first, a)).length, size);
  await memory?.settled('baseline');
  await measure('initial', inputs);
  for (let i = 0; i < 6; i++) {
    await measure('repeat', inputs);
  }
  await measure('expand', both);
  await measure('reuse-subset', inputs);
  for (let i = 0; i < 4; i++) {
    await measure(
      'typo',
      single
        ? [[first, typo]]
        : [
            [first, typo],
            [second, b],
          ],
      [first, typo.text]
    );
    await measure('restore', both, [first, a.text]);
  }
  await measure('narrow', both, [owner, declaration("'search'")], ['search']);
  await measure(
    'unrelated',
    both,
    [owner, declaration("'search'") + '\nexport const unrelated = 1;'],
    ['search']
  );
  await measure(
    'no-failures',
    both,
    [
      owner,
      declaration('string').replace('value: Icon[]', 'value: readonly Icon[]'),
    ],
    []
  );
  await measure('together', both, [owner, files[owner]]);
  assert.ok(!base.isDisposed());
  await retire();
  assert.equal(counts.live, 0);
  assert.equal(counts.created, counts.disposed);
  assert.equal(counts.created, contextual ? (single ? 12 : 13) : 0);
  await base.dispose();
  assert.ok(base.isDisposed());
  await memory?.settled('released');
  console.log(
    JSON.stringify({
      size,
      cards,
      membership,
      contextual,
      configured,
      single,
      counts,
      samples,
    })
  );
} finally {
  await retire();
  if (base && !base.isDisposed()) {
    await base.dispose();
  }
  await api.close();
  await memory?.disposed();
}
