import {
  packageWork,
  type DiscoveryCheckpoint,
} from './editor/discovery-counters.js';
import assert from 'node:assert/strict';
import {summarize, type Sample} from './statistics.js';

type Counter =
  | 'resolutionChecks'
  | 'indexPasses'
  | 'indexFiles'
  | 'frameworkScans'
  | 'frameworkFiles'
  | 'provenanceScans'
  | 'provenanceFiles'
  | 'classCollections'
  | 'recollections'
  | 'parses';
export type Checkpoint = Record<Counter, number> & {
  byPackage: DiscoveryCheckpoint['byPackage'];
  referenceResolutions: number;
  retainedQueries: number;
  localUpdates: number;
  snapshotRequests: number;
  metadataChecks: number;
  publications: number;
  projectEdges: number;
  reusedProjectEdges: number;
  records: Record<string, {reused: boolean; enriched: boolean}>;
  client: {sourceFilesFetched: number};
  sources: Record<string, {files: number}>;
};
type Cold = Pick<
  Checkpoint,
  | Exclude<Counter, 'recollections'>
  | 'metadataChecks'
  | 'projectEdges'
  | 'byPackage'
>;
export type TypingWork = {cold: Cold; beforeFinalRequest: number} & Record<
  string,
  unknown
>;

const names = [
  'tag',
  'conditionalTag',
  'event',
  'property',
  'attribute',
  'toggle',
];
const semanticEdits = ['inferred', 'api', 'incomplete'];
const counts: Counter[] = [
  'resolutionChecks',
  'indexPasses',
  'indexFiles',
  'frameworkScans',
  'frameworkFiles',
  'provenanceScans',
  'provenanceFiles',
  'classCollections',
  'recollections',
  'parses',
];

function verifyCount(value: number, label: string) {
  assert.ok(
    Number.isSafeInteger(value) && value >= 0,
    'Missing or invalid ' + label
  );
}

function verifyPackages(block: Cold, key: string) {
  for (const owner of ['existing', 'added', 'other'] as const) {
    const group: ReturnType<typeof packageWork> = block.byPackage?.[owner];
    assert.ok(group, key + ' missing package ' + owner);
    for (const field of Object.keys(packageWork())) {
      assert.ok(Object.hasOwn(group, field), key + ' missing ' + field);
      verifyCount(
        group[field as keyof typeof group],
        key + ' ' + owner + ' ' + field
      );
    }
  }
  const {existing, added, other} = block.byPackage;
  for (const group of [existing, added, other])
    assert.ok(
      group.previouslyParsed + group.duplicateParses <= group.parses,
      key + ' inconsistent parse attribution'
    );
  for (const field of [
    'indexFiles',
    'metadataChecks',
    'parses',
    'classCollections',
    'frameworkFiles',
    'provenanceFiles',
  ] as const) {
    assert.equal(
      existing[field] + added[field] + other[field],
      block[field],
      key + ' inconsistent ' + field
    );
  }
}

/** Verify the measurement shape and work separately from relative speed. */
export function checkTyping(
  samples: Sample[],
  work: TypingWork,
  repeats: number
) {
  assert.ok(repeats > 0 && repeats % 2 === 0);
  assert.ok(samples.length);
  const summary = summarize(samples);
  function verifySamples(key: string, count: number) {
    const timings = samples.flatMap((sample) => sample[key]);
    assert.ok(
      timings.every((value) => Number.isFinite(value) && value >= 0),
      key + ' missing or invalid times'
    );
    for (const sample of samples)
      assert.equal(sample[key].length, count, key + ' sample count');
    const stats = summary[key];
    // Single operations have one observation per fresh profile.
    stats.p95Ms ??= timings.sort((a, b) => a - b)[
      Math.ceil(0.95 * timings.length) - 1
    ];
  }

  verifySamples('cold', 1);
  verifySamples('coldTags', 1);
  verifySamples('coldFirstResponse', 1);
  verifySamples('closeAfterImport', 1);
  verifySamples('importOnly', 1);
  verifySamples('closeSettled', 1);
  verifySamples('closingName', 1);
  for (const sample of samples)
    assert.ok(
      sample.coldFirstResponse[0] <= sample.coldTags[0],
      'Full list before first response'
    );
  verifySamples('firstCompletion', 1);
  verifySamples('unchanged', names.length * repeats);
  verifySamples('keypress', 7);
  verifySamples('deletion', 1);
  verifySamples('bindingKey', 33);
  verifySamples('bindingDeletion', 1);
  verifySamples('rapid', repeats);
  verifySamples('newReceiver', 1);
  verifySamples('automatic', 4);
  for (const key of [...names, 'method', ...semanticEdits]) {
    verifySamples(key, repeats);
  }

  assert.ok(work?.cold, 'Missing discovery control');
  for (const counter of counts)
    if (counter !== 'recollections')
      verifyCount(work.cold[counter], 'cold ' + counter);
  verifyPackages(work.cold, 'cold');
  verifyCount(work.cold.metadataChecks, 'cold metadataChecks');
  verifyCount(work.cold.projectEdges, 'cold projectEdges');
  verifyCount(work.beforeFinalRequest, 'beforeFinalRequest');

  const checkpoints = [...names, 'method', ...semanticEdits].flatMap((key) =>
    Array.from({length: repeats}, (_, index) => key + index)
  );
  for (const key of [
    ...checkpoints,
    'rapid',
    'deletion',
    'bindingDeletion',
    'newReceiver',
    'automatic',
    'closeAfterImport',
    'importOnly',
    'closeSettled',
    'closingName',
  ]) {
    const block = work[key] as Checkpoint | undefined;
    assert.ok(block, 'Missing typing checkpoint ' + key);
    for (const counter of [
      ...counts,
      'referenceResolutions',
      'retainedQueries',
      'localUpdates',
      'snapshotRequests',
      'metadataChecks',
      'publications',
      'projectEdges',
      'reusedProjectEdges',
    ] as const) {
      verifyCount(block[counter], key + ' ' + counter);
    }
    verifyPackages(block, key);
    verifyCount(block.client?.sourceFilesFetched, key + ' source transfers');
    for (const source of Object.values(block.sources))
      verifyCount(source.files, key + ' files');
    assert.ok(
      block.reusedProjectEdges <= block.projectEdges,
      key + ' invalid edge count'
    );
    if (key === 'bindingDeletion')
      assert.ok(
        work.beforeFinalRequest <= block.snapshotRequests,
        'Inconsistent snapshot observations'
      );
    for (const tag of key === 'newReceiver' || key === 'bindingDeletion'
      ? ['x-button', 'x-card-10']
      : ['x-button']) {
      const record: Checkpoint['records'][string] = block.records[tag];
      assert.equal(
        typeof record?.enriched,
        'boolean',
        key + ' missing receiver'
      );
      assert.equal(
        typeof record?.reused,
        'boolean',
        key + ' missing reuse observation'
      );
    }
  }
  return summary;
}

// Candidate-only. Paired measurements must still accept a correct rebuilding base.
export function checkImportWork(work: TypingWork) {
  verifyPackages(work.cold, 'cold');
  const cold = work.cold.byPackage.existing;
  for (const key of [
    'artifactChecks',
    'documentationMisses',
    'indexFiles',
    'parses',
    'frameworkFiles',
    'provenanceFiles',
    'classCollections',
    'sourceLookups',
  ] as const)
    assert.ok(cold[key] > 0, 'Inactive package counter ' + key);
  const tags = Object.keys(work).filter((key) => /^tag[0-9]+$/.test(key));
  assert.ok(tags.length, 'Missing tag edits');
  for (const key of [
    ...tags,
    'rapid',
    'importOnly',
    'closeAfterImport',
    'closeSettled',
    'closeAfterImportDefinition',
    'closeSettledDefinition',
    'backToImportedTag',
  ]) {
    const block = work[key] as Checkpoint;
    assert.ok(block, 'Missing ' + key);
    verifyPackages(block, key);
    const definition = key.endsWith('Definition');
    const typing = key === 'rapid' || tags.includes(key);
    const back = key === 'backToImportedTag';
    if (!definition && !back) {
      for (const tag of typing ? ['x-button'] : ['x-button', 'x-card-10']) {
        assert.ok(block.records[tag]?.reused, key + ' replaced ' + tag);
        assert.ok(block.records[tag].enriched, key + ' lost members of ' + tag);
      }
    }
    if (definition || typing || key === 'closeSettled') {
      assert.equal(block.indexFiles, 0, key + ' rebuilt registrations');
      assert.equal(block.parses, 0, key + ' reparsed JavaScript');
      assert.equal(block.recollections, 0, key + ' recollected classes');
    }
    if (definition)
      assert.equal(block.snapshotRequests, 0, key + ' requested a snapshot');
    const prior = block.byPackage.existing;
    // Opening the declaration changes the set of open files. Observe that
    // refresh separately from a provider-only query in the same snapshot.
    if (back) {
      assert.equal(prior.parses, 0, 'Back reparsed the existing package');
      assert.equal(block.indexFiles, 0, 'Back reindexed registrations');
      assert.equal(
        block.byPackage.added.duplicateParses,
        0,
        'Back parsed a file twice'
      );
      const settled = work.settledBack as Checkpoint;
      verifyPackages(settled, 'settledBack');
      for (const field of [
        'snapshotRequests',
        'indexFiles',
        'parses',
        'recollections',
      ] as const)
        assert.equal(
          settled[field],
          block[field],
          'Settled completion increased ' + field
        );
      assert.equal(
        prior.classCollections,
        0,
        'Back recollected the existing package'
      );
      continue;
    }
    for (const field of [
      'indexFiles',
      'parses',
      'frameworkFiles',
      'provenanceFiles',
      'artifactChecks',
      'metadataChecks',
      'documentationMisses',
      'classCollections',
    ] as const) {
      assert.equal(prior[field], 0, key + ' repeated ' + field);
    }
    const requests = key === 'rapid' ? tags.length : 1;
    assert.ok(
      prior.sourceLookups <= 8 * requests,
      key + ' queried unrelated sources'
    );
    if (key === 'closeAfterImport' || key === 'importOnly')
      assert.equal(
        block.byPackage.added.duplicateParses,
        0,
        key + ' parsed a file twice in one transition'
      );
  }
}
