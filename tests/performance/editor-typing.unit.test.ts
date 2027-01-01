import {packageWork} from './editor/discovery-counters.js';
import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  checkImportWork,
  checkTyping,
  type Checkpoint,
  type TypingWork,
} from './editor-typing.js';
import type {Sample} from './statistics.js';

type TestWork = TypingWork &
  Record<
    `${'tag' | 'conditionalTag' | 'event' | 'property' | 'attribute' | 'toggle' | 'method' | 'inferred' | 'api' | 'incomplete'}${number}`,
    Checkpoint
  > & {
    rapid: Checkpoint;
    deletion: Checkpoint;
    bindingDeletion: Checkpoint;
    newReceiver: Checkpoint;
    automatic: Checkpoint;
    closeAfterImport: Checkpoint;
    closingName: Checkpoint;
    closeSettled: Checkpoint;
    importOnly: Checkpoint;
  };

function control() {
  const repeats = 10;
  const times = (n: number): number[] => Array<number>(n).fill(1);
  const sample: Sample = {
    cold: times(1),
    coldTags: times(1),
    coldFirstResponse: times(1),
    closeAfterImport: times(1),
    closingName: times(1),
    closeSettled: times(1),
    importOnly: times(1),
    firstCompletion: times(1),
    unchanged: times(6 * repeats),
    keypress: times(7),
    deletion: times(1),
    bindingKey: times(33),
    bindingDeletion: times(1),
    newReceiver: times(1),
    automatic: times(4),
    rapid: times(repeats),
  };
  function edits(size: number): Checkpoint {
    return {
      resolutionChecks: 0,
      byPackage: {
        existing: packageWork(),
        added: packageWork(),
        other: {...packageWork(), metadataChecks: 2 * size},
      },
      metadataChecks: 2 * size,
      frameworkScans: 0,
      frameworkFiles: 0,
      provenanceFiles: 0,
      referenceResolutions: 0,
      provenanceScans: 0,
      indexPasses: 0,
      indexFiles: 0,
      classCollections: 0,
      recollections: 0,
      parses: 0,
      retainedQueries: 0,
      localUpdates: size,
      snapshotRequests: size,
      publications: 1,
      projectEdges: 7,
      reusedProjectEdges: 7,
      records: {'x-button': {enriched: true, reused: true}},
      client: {sourceFilesFetched: size},
      sources: {},
    };
  }
  const work: TestWork = {
    cold: {
      byPackage: {
        ...edits(0).byPackage,
        existing: {
          ...packageWork(),
          metadataChecks: 12,
          indexFiles: 8,
          frameworkFiles: 8,
          provenanceFiles: 8,
          classCollections: 3,
          parses: 2,
        },
      },
      projectEdges: 7,
      resolutionChecks: 7,
      metadataChecks: 12,
      indexPasses: 1,
      indexFiles: 8,
      frameworkScans: 1,
      frameworkFiles: 8,
      provenanceFiles: 8,
      provenanceScans: 1,
      classCollections: 3,
      parses: 2,
    },
    beforeFinalRequest: 0,
    rapid: edits(repeats),
    deletion: edits(1),
    bindingDeletion: edits(1),
    newReceiver: edits(1),
    automatic: edits(8),
    closeAfterImport: edits(2),
    closingName: edits(2),
    closeSettled: edits(2),
    importOnly: edits(2),
  };
  for (const name of [
    'tag',
    'conditionalTag',
    'event',
    'property',
    'attribute',
    'toggle',
  ] as const) {
    sample[name] = times(repeats);
    for (let i = 0; i < repeats; i++) work[`${name}${i}`] = edits(1);
  }
  for (const name of ['method', 'inferred', 'api', 'incomplete'] as const) {
    sample[name] = times(repeats);
    for (let i = 0; i < repeats; i++) {
      const current = edits(1);
      if (name !== 'method') {
        current.frameworkFiles = current.byPackage.other.frameworkFiles = 1;
        current.frameworkScans = 1;
        current.provenanceFiles = current.byPackage.other.provenanceFiles = 1;
        current.provenanceScans = 1;
        current.classCollections = current.byPackage.other.classCollections = 1;
      }
      work[`${name}${i}`] = current;
    }
  }
  work.rapid = edits(repeats);
  work.deletion = edits(1);
  work.bindingDeletion = edits(1);
  work.beforeFinalRequest = 1;
  work.bindingDeletion.snapshotRequests = 2;
  work.bindingDeletion.records['x-card-10'] = {enriched: false, reused: true};
  work.newReceiver = edits(1);
  work.automatic = edits(8);
  work.newReceiver.classCollections =
    work.newReceiver.byPackage.existing.classCollections = 1;
  work.newReceiver.records['x-card-10'] = {enriched: true, reused: false};
  return {sample, work, run: () => checkTyping([sample], work, repeats)};
}

test('slow valid typing measurements retain their medians and tails', () => {
  const {sample, run} = control();
  for (const timings of Object.values(sample)) {
    timings.fill(5000);
  }
  sample.unchanged.fill(8000, 0, 5);
  const summary = run();
  assert.equal(summary.firstCompletion.p95Ms, 5000);
  assert.equal(summary.tag.medianMs, 5000);
  assert.equal(summary.unchanged.medianMs, 5000);
  assert.equal(summary.unchanged.p95Ms, 8000);
});

test('missing or invalid samples still fail for every typing operation', () => {
  for (const key of Object.keys(control().sample)) {
    const {sample, run} = control();
    sample[key].push(1);
    assert.throws(run, new RegExp(key + ' sample count'));
    delete sample[key];
    assert.throws(run, new RegExp(key + ' missing or invalid times'));
  }
  for (const time of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const {sample, run} = control();
    sample.unchanged[0] = time;
    assert.throws(run, assert.AssertionError);
  }
});

test('each profile measures the first response and each import and closing path independently', () => {
  const {sample, work, run} = control();
  sample.coldFirstResponse = [2];
  assert.throws(run, /Full list before first response/);
  sample.coldTags = [3];
  run();
  for (const key of [
    'importOnly',
    'closeAfterImport',
    'closeSettled',
    'closingName',
  ]) {
    const other = structuredClone(sample);
    const missing = structuredClone(sample);
    missing[key] = [];
    other[key] = [1, 2];
    assert.throws(
      () => checkTyping([missing, other], work, 10),
      assert.AssertionError
    );
    const incomplete = {...work};
    Reflect.deleteProperty(incomplete, key);
    assert.throws(
      () => checkTyping([sample], incomplete, 10),
      new RegExp('Missing typing checkpoint ' + key)
    );
  }
});

test('typing accepts variable work on either revision, including zero and repeated scans', () => {
  const {work, run} = control();
  work.cold.metadataChecks = work.cold.byPackage.existing.metadataChecks = 0;
  work.deletion.localUpdates = 2;
  work.deletion.sources.declaration = {files: 40};
  work.bindingDeletion.frameworkScans = 2;
  work.bindingDeletion.metadataChecks =
    work.bindingDeletion.byPackage.other.metadataChecks = 4;
  work.bindingDeletion.localUpdates = 2;
  work.bindingDeletion.snapshotRequests = 3;
  work.automatic.localUpdates = 31;
  work.tag0.records['x-button'].reused = false;
  work.api1.resolutionChecks = 987;
  work.beforeFinalRequest = 0;
  run();
});

test('missing and inconsistent typing observations still fail', () => {
  for (const change of [
    (work: TestWork) => {
      delete (work.cold as Partial<typeof work.cold>).metadataChecks;
    },
    (work: TestWork) => {
      delete work.conditionalTag1;
    },
    (work: TestWork) => {
      delete work.toggle1;
    },
    (work: TestWork) => {
      delete (work.event9 as Partial<Checkpoint>).provenanceScans;
    },
    (work: TestWork) => {
      work.deletion.localUpdates = -1;
    },
    (work: TestWork) => {
      work.automatic.frameworkScans = NaN;
    },
    (work: TestWork) => {
      work.rapid.metadataChecks = 1.5;
    },
    (work: TestWork) => {
      work.beforeFinalRequest = 3;
    },
    (work: TestWork) => {
      work.method0.reusedProjectEdges++;
    },
    (work: TestWork) => {
      delete work.newReceiver.records['x-card-10'];
    },
  ]) {
    const {work, run} = control();
    change(work);
    assert.throws(run, assert.AssertionError);
  }
});

test('typing rejects incomplete attribution even when aggregate counts are valid', () => {
  const valid = control();
  valid.work.cold.byPackage.existing.indexFiles++;
  assert.throws(valid.run, /inconsistent indexFiles/);
  for (const key of Object.keys(packageWork())) {
    const {work, run} = control();
    Reflect.deleteProperty(work.importOnly.byPackage.existing, key);
    assert.throws(run, assert.AssertionError);
  }
});

test('the independent import budget rejects hidden work without rejecting a comparable base', () => {
  const {work, run} = control();
  for (const key of [
    'importOnly',
    'closeAfterImport',
    'closeSettled',
    'closeAfterImportDefinition',
    'closeSettledDefinition',
    'backToImportedTag',
    'settledBack',
  ]) {
    const block = structuredClone(work.importOnly);
    block.records['x-card-10'] = {enriched: true, reused: true};
    if (key.endsWith('Definition')) {
      block.snapshotRequests = 0;
      Reflect.deleteProperty(block, 'records');
    }
    work[key] = block;
  }
  Object.assign(work.cold.byPackage.existing, {
    artifactChecks: 1,
    documentationMisses: 1,
    sourceLookups: 1,
  });
  checkImportWork(work);
  for (const [phase, field, reason] of [
    ['tag1', 'indexFiles', /tag1 rebuilt registrations/],
    ['rapid', 'indexFiles', /rapid rebuilt registrations/],
    ['closeSettled', 'parses', /closeSettled reparsed JavaScript/],
    ['closeAfterImportDefinition', 'snapshotRequests', /requested a snapshot/],
    ['closeSettledDefinition', 'recollections', /recollected classes/],
  ] as const) {
    const faulty = structuredClone(work);
    const block = faulty[phase] as Checkpoint;
    block[field]++;
    if (field === 'indexFiles' || field === 'parses')
      block.byPackage.added[field]++;
    assert.throws(() => checkImportWork(faulty), reason);
  }
  const duplicate = structuredClone(work);
  duplicate.importOnly.parses = 2;
  duplicate.importOnly.byPackage.added.parses = 2;
  duplicate.importOnly.byPackage.added.duplicateParses = 1;
  assert.throws(() => checkImportWork(duplicate), /parsed a file twice/);
  const navigation = structuredClone(work);
  const back = navigation.backToImportedTag as Checkpoint;
  back.byPackage.existing.indexFiles = back.indexFiles = 1;
  assert.throws(() => checkImportWork(navigation), /Back reindexed/);
  const settled = structuredClone(work);
  const retry = settled.settledBack as Checkpoint;
  retry.parses = retry.byPackage.added.parses = 1;
  assert.throws(
    () => checkImportWork(settled),
    /Settled completion increased parses/
  );
  const excess = structuredClone(work);
  excess.rapid.byPackage.existing.sourceLookups = 100000;
  assert.throws(() => checkImportWork(excess), /rapid queried unrelated/);
  const lost = structuredClone(work);
  lost.importOnly.records['x-card-10'].enriched = false;
  assert.throws(() => checkImportWork(lost), /lost members/);
  work.cold.byPackage.existing.artifactChecks = 0;
  assert.throws(() => checkImportWork(work), /Inactive package counter/);
  work.cold.byPackage.existing.artifactChecks = 1;
  work.importOnly.byPackage.existing.parses = 81;
  work.importOnly.parses = 81;
  run();
  assert.throws(() => checkImportWork(work), /repeated parses/);
});
