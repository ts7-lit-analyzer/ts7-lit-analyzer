import assert from 'node:assert/strict';
import {
  assess,
  confirm,
  timingSignals,
} from '../performance/reporting/classification.js';
import {
  assessResources,
  memorySignal,
} from '../performance/reporting/resources.js';
import {describeTail} from '../performance/reporting/formatted.js';
import {median, p95, summarize} from '../performance/statistics.js';
import type {Decision, Series, Verdict} from '../performance/types.js';
import type {Comparison} from './performance.js';

export type Operation = {
  scenario: string;
  name: string;
  category: string;
  status: Verdict;
  reason: string;
  repeated: boolean;
  base: number;
  head: number;
  delta: number | null;
  significant: boolean;
  tail?: {
    base: number | undefined;
    head: number | undefined;
    delta: number | null;
    support: string;
    significant: boolean;
  };
};

function explanation(status: Verdict, series: Decision[]) {
  if (status === 'stable') return '';
  if (status !== 'inconclusive') return 'Confirmed in both series';
  if (series.some((s) => s.reason === 'High median dispersion'))
    return 'High dispersion';
  if (series.some((s) => s.reason === 'Insufficient median pair agreement'))
    return 'Low pair agreement';
  if (series.some((s) => s.reason.includes('positive baseline')))
    return 'Too few pairs or zero baseline';
  if (series.some((s) => s.status === 'inconclusive'))
    return 'Insufficient or noisy data';
  if (series.length === 1) return 'Awaiting confirmation';
  if (series.some((s) => s.status === 'stable'))
    return 'Only one series crossed both filters';
  return 'Opposite directions';
}

// Combine raw observations only for presentation. Each verdict uses the original series.
function combine({attempts}: Comparison, side: 'base' | 'head'): Series {
  const parts = attempts.map((a) => a[side]!);
  const samples = parts.flatMap((s) => s.samples);
  const summary = samples.length ? summarize(samples) : {};
  for (const [key, value] of Object.entries(summary)) {
    // Some editor operations retain a pooled percentile across single-sample profiles.
    if (value.p95Ms === undefined && parts[0].summary[key].p95Ms !== undefined)
      value.p95Ms = p95(samples.flatMap((s) => s[key]));
  }
  return {
    samples,
    summary,
    observations: {},
    resources: parts.flatMap((s) => s.resources ?? []),
  };
}

export function operations(item: Comparison): Operation[] {
  const {scenario, attempts} = item;
  const base = combine(item, 'base');
  const head = combine(item, 'head');
  const rows: Operation[] = [];
  if (attempts[0].metrics) {
    const combined = assess(scenario.product, base, head);
    assert.deepEqual(Object.keys(attempts[0].metrics), Object.keys(combined));
    for (const [name, metric] of Object.entries(combined)) {
      const series = attempts.map((a) => a.metrics![name]);
      const status = confirm(series.map((s) => s.status));
      const signals = series.map(timingSignals);
      const repeated =
        status === 'inconclusive' &&
        series.length === 2 &&
        signals.every((s) => s.center > 0);
      const {center, tail} = timingSignals(metric);
      const reasons = [explanation(status, series)];
      if (signals.some((s) => s.tail && s.tail !== tail)) {
        reasons.push('p95 differs by series');
      } else if (tail && status === 'stable') reasons.push('p95 only');
      if (
        status === 'stable' &&
        metric.deltaPercent !== null &&
        metric.deltaPercent >= 30 &&
        metric.deltaMs > 0 &&
        metric.deltaMs < metric.minimumMs
      ) {
        const slower = head.samples.filter(
          (s, i) => median(s[name]) > median(base.samples[i][name])
        ).length;
        if (slower >= base.samples.length * 0.75)
          reasons.push(
            'Below time filter, +' +
              Number((metric.deltaMs * 1000).toPrecision(3)) +
              ' µs, ' +
              slower +
              '/' +
              base.samples.length +
              ' slower'
          );
      }
      rows.push({
        scenario: scenario.name,
        name,
        category: {core: 'Core', cli: 'CLI', editor: 'VS Code'}[
          scenario.product
        ],
        status,
        repeated,
        reason: reasons.filter(Boolean).join(' · '),
        base: base.summary[name].medianMs,
        head: head.summary[name].medianMs,
        delta: metric.deltaPercent,
        significant: !!center,
        tail: {
          base: base.summary[name].p95Ms,
          head: head.summary[name].p95Ms,
          delta: metric.tailPercent,
          support: describeTail(
            base,
            head,
            name,
            Math.sign(metric.tailMs ?? 0)
          ),
          significant: !!tail,
        },
      });
    }
  }
  if (attempts[0].resources) {
    const metrics = assessResources(
      scenario,
      base,
      head,
      base.resources!.length
    );
    for (const [name, m] of Object.entries(metrics)) {
      const series = attempts.map((a) => a.resources![name]);
      const status = confirm(series.map((s) => s.status));
      rows.push({
        scenario: scenario.name,
        name,
        category: 'Memory',
        status,
        repeated: false,
        reason: explanation(status, series),
        base: m.base.median,
        head: m.head.median,
        delta: m.deltaPercent,
        significant: memorySignal(m.deltaBytes, m.deltaPercent, m.minimumBytes),
      });
    }
  }
  return rows;
}
