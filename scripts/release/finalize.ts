import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {promoteLatest, type TagProgress} from '#release-npm';
import {
  attachments,
  protection,
  assertSameRun,
  digest,
  verifyApproval,
  type RecordOfApproval,
} from '#release-policy';
import {
  findRelease,
  type Release,
  api,
  checkSource,
  current,
  directory,
  env,
  gh,
  tagExists,
  local,
  output,
  repository,
  request,
  summary,
} from '#release-evidence';

function verifyRelease(record: RecordOfApproval, release: Release) {
  assert.equal(release.id, record.draft);
  assert.equal(release.tag_name, 'v' + record.candidate.version);
  assert.equal(release.prerelease, true);
  assert.equal(release.target_commitish, record.candidate.product);
  assert.equal(
    digest(release.body.replaceAll('\r\n', '\n').trimEnd() + '\n'),
    record.candidate.notes
  );
}

export function verifyAssets(
  record: RecordOfApproval,
  release: Release,
  download: (id: number) => Buffer
) {
  verifyRelease(record, release);
  const expected = attachments(record);
  assert.deepEqual(
    release.assets.map((item) => item.name).sort(),
    Object.keys(expected).sort()
  );

  for (const asset of release.assets) {
    assert.equal(asset.state, 'uploaded');
    assert.equal(digest(download(asset.id)), expected[asset.name], asset.name);
  }
}

function inspect(record: RecordOfApproval, release: Release) {
  verifyAssets(record, release, (id) =>
    gh(
      'repos/' + repository + '/releases/assets/' + id,
      '-H',
      'Accept: application/octet-stream'
    )
  );
}

function approvedRecord() {
  checkSource();
  const file = join(env.RUNNER_TEMP!, 'approved', 'candidate.json');
  const bytes = readFileSync(file);
  assert.equal(digest(bytes), env.APPROVAL_DIGEST);
  const record: RecordOfApproval = JSON.parse(bytes.toString());
  verifyApproval(record, request, env.STAGE!);
  assertSameRun(record.stage, current);
  assert.equal(digest(JSON.stringify(record.candidate)), env.CANDIDATE_DIGEST);
  return record;
}

export function pendingAssets(record: RecordOfApproval, release: Release) {
  verifyRelease(record, release);
  assert.ok(release.draft && !release.immutable, 'Expected a mutable draft');
  const missing = new Set(Object.keys(attachments(record)));
  const starters = new Map<string, number>();
  for (const asset of release.assets) {
    assert.ok(
      missing.delete(asset.name),
      'Unexpected or duplicate draft asset'
    );

    if (asset.state === 'uploaded') {
      continue;
    }

    assert.equal(asset.state, 'starter');
    assert.equal(asset.size, 0);
    assert.ok(Number.isSafeInteger(asset.id) && asset.id > 0);
    starters.set(asset.name, asset.id);
  }

  return {missing, starters};
}

function draft() {
  const record = approvedRecord();
  assert.deepEqual(record.candidate, local());
  tagExists();
  const release = findRelease();
  assert.ok(release, 'Missing approved draft');
  const {missing, starters} = pendingAssets(record, release);

  for (const [name, id] of starters) {
    const latest = pendingAssets(record, api('releases/' + release.id));
    assert.equal(
      latest.starters.get(name),
      id,
      'Draft asset changed during recovery'
    );

    api('releases/assets/' + id, '-X', 'DELETE');
    missing.add(name);
  }

  for (const name of missing) {
    gh(
      'https://uploads.github.com/repos/' +
        repository +
        '/releases/' +
        release.id +
        '/assets?name=' +
        encodeURIComponent(name),
      '-X',
      'POST',
      '-H',
      'Content-Type: application/octet-stream',
      '--input',
      join(directory, name)
    );
  }

  inspect(record, api('releases/' + release.id));
  summary(
    'Verify the draft and approve on npm with 2FA, then approve publication in GitHub.\n\n    ' +
      JSON.stringify(record)
  );
}

export async function finalize(record: RecordOfApproval) {
  protection(api('environments/release'));
  const release = findRelease();
  assert.ok(release && release.id === record.draft, 'Missing approved draft');

  function verifyCurrentRelease() {
    checkSource();
    const latest: Release = api('releases/' + record.draft);
    assert.equal(latest.draft, release.draft);
    assert.equal(latest.immutable, !release.draft);
    inspect(record, latest);
    const exists = tagExists();
    assert.ok(release.draft || exists);
  }

  const progress: TagProgress = new Map();
  let published = false;
  try {
    verifyCurrentRelease();
    await promoteLatest(record.candidate, release.draft, progress);
    if (release.draft) {
      verifyCurrentRelease();
      const result: Release = api(
        'releases/' + record.draft,
        '-X',
        'PATCH',
        '-F',
        'draft=false',
        '-f',
        'name=v' + record.candidate.version,
        '-F',
        'prerelease=true',
        '-f',
        'target_commitish=' + record.candidate.product
      );
      assert.ok(!result.draft && result.immutable && tagExists());
      inspect(record, result);
    }

    published = true;
  } finally {
    reportOutcome(record, progress, published);
  }
}

function reportOutcome(
  record: RecordOfApproval,
  progress: TagProgress,
  published: boolean
) {
  const {version, product, preflight} = record.candidate;
  const recovery =
    'Check both tags with `npm dist-tag ls <package>` and inspect the GitHub release. Resolve conflicts, then choose **Re-run failed jobs** in this run.';
  const result = {
    request: {version, product, preflight},
    current,
    stage: record.stage,
    release: record.draft,
    progress: Object.fromEntries(progress),
    ...(published
      ? {outcome: 'published', tags: {alpha: version, latest: version}}
      : {outcome: 'failed', recovery}),
  };
  writeFileSync(join(env.RUNNER_TEMP!, 'outcome.json'), JSON.stringify(result));
  output('report', 'ready');
  summary(
    [
      `### Release v${version} · ${result.outcome}`,
      `Commit \`${product}\` · attempt \`${current}\``,
      '#### npm tags `alpha` and `latest`',
      ...Array.from(progress, ([name, state]) => `- \`${name}\` — ${state}`),
      '',
      published ? 'Verified the immutable GitHub prerelease.' : recovery,
    ].join('\n')
  );
}

if (import.meta.main) {
  const operation = process.argv[2];
  if (operation === 'draft') {
    draft();
  } else {
    assert.equal(operation, 'publish');
    await finalize(approvedRecord());
  }
}
