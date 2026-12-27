import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  attachments,
  protection,
  assertSameRun,
  digest,
  packages,
  published,
  tarball,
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
  repository,
  request,
  summary,
} from '#release-evidence';

const tag = 'v' + request.version;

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
  writeFileSync(join(directory, 'candidate.json'), JSON.stringify(record));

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

async function finalize() {
  const record = approvedRecord();
  protection(api('environments/release'));
  const release = findRelease();
  assert.ok(release && release.id === record.draft, 'Missing approved draft');
  for (const product of packages) {
    assert.ok(
      await published(
        request,
        product,
        record.candidate.hashes[tarball(request, product)],
        true
      )
    );
  }
  checkSource();
  const latest: Release = api('releases/' + release.id);
  assert.equal(latest.draft, release.draft);
  inspect(record, latest);
  const exists = tagExists();
  if (!release.draft) {
    assert.ok(exists && release.immutable);
  } else {
    const result: Release = api(
      'releases/' + release.id,
      '-X',
      'PATCH',
      '-F',
      'draft=false',
      '-f',
      'name=' + tag,
      '-F',
      'prerelease=true',
      '-f',
      'target_commitish=' + request.product
    );
    assert.ok(!result.draft && result.immutable && tagExists());
    inspect(record, result);
  }
  writeFileSync(
    join(env.RUNNER_TEMP!, 'outcome.json'),
    JSON.stringify({
      request,
      current,
      stage: record.stage,
      release: release.id,
      outcome: 'published',
    })
  );
  summary(
    'Verified immutable prerelease ' + tag + ' at ' + request.product + '.'
  );
}

if (import.meta.main) {
  const operation = process.argv[2];
  if (operation === 'draft') {
    draft();
  } else {
    assert.equal(operation, 'publish');
    await finalize();
  }
}
