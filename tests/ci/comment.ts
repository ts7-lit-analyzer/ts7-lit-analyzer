import assert from 'node:assert/strict';
import {appendFileSync} from 'node:fs';
import {pairs} from './assessment.js';
import {operations, type Operation} from './operations.js';
import {
  assessGroups,
  comparisonPlans,
  LegacyEvidence,
  type Comparison,
} from './performance.js';

type Source = Parameters<typeof comparisonPlans>[0] & {repository: string};

function percentage(value: number | null, highlight: number | boolean) {
  if (value === null) return '—';
  assert.ok(Number.isFinite(value));
  const formatted = (value > 0 ? '+' : '') + value.toFixed(1) + '%';
  return highlight ? '**' + formatted + '**' : formatted;
}

function counts(label: string, items: Operation[]) {
  const values = ['stable', 'improved', 'regression', 'inconclusive'].map(
    (status) => items.filter((item) => item.status === status).length || '—'
  );
  return '| ' + [label, ...values].join(' | ') + ' |';
}

function values(
  base: number | undefined,
  head: number | undefined,
  memory = false
) {
  if (base === undefined || head === undefined) return '—';
  assert.ok(Number.isFinite(base) && Number.isFinite(head));
  const microseconds = !memory && Math.max(base, head) < 1;
  const scale = memory ? 1 / 1024 ** 2 : microseconds ? 1000 : 1;
  const unit = memory ? 'MiB' : microseconds ? 'µs' : 'ms';
  const display = (value: number) => Number((value * scale).toPrecision(4));
  return display(base) + ' → ' + display(head) + ' ' + unit;
}

function row(item: Operation) {
  const {scenario, name, base, head, tail, delta, reason, significant} = item;
  return (
    '| ' +
    [
      scenario,
      '`' + name + '`',
      values(base, head, !tail),
      percentage(delta, significant),
      values(tail?.base, tail?.head),
      percentage(tail?.delta ?? null, tail?.significant ?? false),
      tail?.support ?? '—',
      reason,
    ].join(' | ') +
    ' |'
  );
}

export function renderComment(source: Source, items: Comparison[]) {
  const {repository, run, attempt, base, head} = source;
  assert.match(repository, /^[\w.-]+\/[\w.-]+$/);
  for (const id of [run, attempt]) assert.match(id, /^[1-9]\d*$/);
  for (const sha of [base, head]) assert.match(sha, /^[a-f0-9]{40}$/);
  assert.ok(items.length);
  const url = 'https://github.com/' + repository + '/actions/runs/' + run;
  const all = items.flatMap(operations);
  for (const item of all) {
    assert.match(item.scenario, /^[a-z][a-z0-9-]*$/);
    assert.match(item.name, /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,119}$/);
  }
  const timings = all.filter((o) => o.tail);
  const memory = all.filter((o) => !o.tail);
  const lines = [
    '### Performance comparison',
    '',
    '`' +
      base.slice(0, 7) +
      '` → `' +
      head.slice(0, 7) +
      '` · ' +
      timings.length +
      ' operations · ' +
      memory.length +
      ' memory metrics · ' +
      pairs +
      ' pairs per series',
    '',
    '| Category | Stable | Improved | Regressed | Inconclusive |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  for (const category of ['Core', 'CLI', 'VS Code']) {
    const group = timings.filter((o) => o.category === category);
    if (group.length) lines.push(counts(category, group));
  }
  lines.push(counts('**All operations**', timings));
  if (memory.length) lines.push(counts('Memory', memory));
  lines.push('');
  let remaining = 44000;
  let omitted = 0;
  function section(title: string, entries: Operation[]) {
    if (!entries.length) return;
    const rows = [];
    for (const entry of entries) {
      const line = row(entry);
      const size = Buffer.byteLength(line) + 1;
      if (size > remaining) {
        omitted++;
        continue;
      }
      rows.push(line);
      remaining -= size;
    }
    if (rows.length)
      lines.push(
        '**' + title + ' (' + entries.length + ')**',
        '',
        '| Scenario | Operation | Median (base → PR) | Δ median | p95 (base → PR) | Δ p95 | p95 support | Evidence |',
        '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
        ...rows,
        ''
      );
  }
  section(
    'Confirmed regressions',
    all.filter((o) => o.status === 'regression')
  );
  section(
    'Inconclusive · repeated slowdowns',
    all.filter((o) => o.repeated)
  );
  section(
    'Confirmed improvements',
    all.filter((o) => o.status === 'improved')
  );
  const uncertain = all.filter(
    (o) => o.status === 'inconclusive' && !o.repeated
  );
  const diagnostic = all.filter((o) => o.status === 'stable' && o.reason);
  const extra = uncertain.length + diagnostic.length;
  lines.push(
    '<details>',
    '<summary>Legend' +
      (extra ? ' and other observations (' + extra + ')' : '') +
      '</summary>',
    '',
    '**Category** counts each timing operation once per scenario. Memory metrics are separate. A dash means zero in the summary or unavailable in a row.',
    '',
    '**Stable** stays within tolerance. **Improved** and **Regressed** require agreement in two independent series. **Inconclusive** means evidence was noisy, insufficient or conflicting.',
    '',
    'Rows combine all available pairs for display. Medians use session medians. Δ median uses paired percentages. Memory uses MiB. Bold changes cross both noise filters.',
    '',
    'Pooled p95 is diagnostic only. Support counts pairs moving in the displayed direction. Sessions with fewer than 20 samples lack support. See artifacts for individual series.',
    ''
  );
  section('Other inconclusive results', uncertain);
  section('Diagnostic observations', diagnostic);
  lines.push('</details>', '');
  if (omitted) lines.push(omitted + ' rows omitted. See the full report.', '');
  lines.push(
    '[Full report](' +
      url +
      '/attempts/' +
      attempt +
      ') · [Artifacts](' +
      url +
      '#artifacts)'
  );
  const body = lines.join('\n');
  assert.ok(Buffer.byteLength(body) < 50000);
  return body;
}

export function verifiedComment(
  source: Source,
  dir: string,
  plans: ReturnType<typeof comparisonPlans>
) {
  try {
    return renderComment(source, assessGroups(dir, plans).comparisons);
  } catch (error) {
    if (error instanceof LegacyEvidence) return undefined;
    throw error;
  }
}

function main() {
  const source = JSON.parse(process.env.COMPARISON_SOURCE!) as Source;
  const {pr, run, attempt, base, head} = source;
  const plans = comparisonPlans({pr, run, attempt, base, head});
  const body = verifiedComment(source, process.argv[2], plans);
  if (!body) {
    console.log('Legacy timing policy. Skipping comment publication.');
    return;
  }
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      'body=' + Buffer.from(body).toString('base64') + '\n'
    );
  } else console.log(body);
}

if (import.meta.main) main();
