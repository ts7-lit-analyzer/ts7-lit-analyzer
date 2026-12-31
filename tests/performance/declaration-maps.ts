import assert from 'node:assert/strict';
import {join, resolve} from 'node:path';
import {driverImports, isolated, json, launch, timing} from './hosts.js';
import {summarize, type Sample} from './statistics.js';
import {controls} from './scenarios/controls.js';
import type {Scenario} from './types.js';
import {verifyProviders} from './provider-evidence.js';

type MapReport = {
  samples: Sample;
  providers?: unknown;
  cold: Record<string, number>;
  first: Record<string, number>;
  warm: Record<string, number>;
  projects: unknown;
  pid: number;
};

/** Use the nested work names understood by both measurement and replay. */
export function navigationWork({
  cold,
  first,
  warm,
}: Pick<MapReport, 'cold' | 'first' | 'warm'>) {
  function checkpoint(snapshot: Record<string, number>) {
    const {canonicalReads: reads, canonicalBytes: bytes, ...work} = snapshot;
    assert.ok(
      Number.isSafeInteger(reads) && reads >= 0,
      'Invalid canonical reads'
    );
    assert.ok(
      Number.isSafeInteger(bytes) && bytes >= 0,
      'Invalid canonical bytes'
    );
    return {...work, canonical: {reads, bytes}};
  }

  return {
    cold: checkpoint(cold),
    first: checkpoint(first),
    warm: checkpoint(warm),
  };
}

function navigation(mapped: boolean, baseline = false) {
  const args = [
    ...driverImports(),
    'tests/performance/editor/declaration-maps.ts',
  ];
  if (mapped) args.push('--mapped');
  if (baseline) args.push('--baseline');

  function trial(observe: boolean) {
    return isolated((dir) => {
      const report = join(dir, 'report.json');
      launch(args, resolve(import.meta.dirname, '../..'), {
        ...process.env,
        MAP_REPORT: report,
        TS_API_TIMING_DIR: observe ? dir : '',
      });
      const {samples, cold, first, warm, projects, pid, providers} =
        json<MapReport>(report);
      return {
        providers,
        samples,
        cold,
        first,
        warm,
        projects,
        client: observe ? timing(dir, pid, 'socket') : undefined,
      };
    });
  }

  return {
    label: mapped ? 'mapped' : 'declaration',
    sample: () => trial(false).samples,
    observe() {
      const {cold, first, warm, projects, client, providers} = trial(true);
      return {
        ...navigationWork({cold, first, warm}),
        projects,
        client,
        providers,
      };
    },
  };
}

export function verifyVisits(samples: Sample[]) {
  assert.ok(samples.length);
  for (const sample of samples) {
    for (const variant of ['mapped', 'declaration']) {
      for (const phase of ['firstVisit', 'repeatVisit']) {
        const time = (name: string) => {
          const key = [variant, phase, name].join('.');
          const values = sample[key];
          assert.ok(
            values?.length === 1 &&
              Number.isFinite(values[0]) &&
              values[0] >= 0,
            key
          );
          return values[0];
        };
        const total = time('untilIdle');
        assert.ok(time('hostDelay') <= total);
        assert.ok(time('back') <= time('backToTags'));
        assert.ok(time('openDefinition') + time('backToTags') <= total);
      }
    }
  }
}

export const editorNavigation: Scenario = {
  name: 'editor-navigation',
  product: 'editor',
  workload:
    'Definition lookup, first and repeated target activation, Back and completion with and without declaration maps',
  ...controls([navigation(false), navigation(true)]),
  verify(samples, observations) {
    verifyVisits(samples);
    for (const name of ['mapped', 'declaration'])
      verifyProviders((observations[name] as {providers: unknown}).providers, {
        firstF12: 2,
        warmF12: 40,
        firstVisitF12: 1,
        repeatVisitF12: 1,
        'firstVisit.backToTags': 1,
        'repeatVisit.backToTags': 1,
      });
    return summarize(samples);
  },
};

if (import.meta.main) {
  for (const mapped of [false, true]) {
    const control = navigation(mapped, process.argv.includes('--baseline'));
    const samples = Array.from({length: 3}, control.sample);
    console.log(
      JSON.stringify({
        mapped,
        summary: summarize(samples),
        observations: control.observe(),
      })
    );
  }
}
