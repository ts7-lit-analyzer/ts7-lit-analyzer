import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  digest,
  protection,
  reconciliation,
  packages,
  published,
  receipt,
  recovery,
  stageResult,
  tarball,
  verifyApproval,
  type Candidate,
  type Product,
  type Receipt,
  type RecordOfApproval,
} from '#release-policy';
import {
  api,
  checkSource,
  current,
  directory,
  env,
  findRelease,
  load,
  local,
  output,
  previous,
  repository,
  request,
  save,
  summary,
  tagExists,
  type Release,
} from '#release-evidence';

function file(name: string) {
  return readFileSync(join(directory, name));
}

async function start() {
  checkSource();
  protection(api('environments/release'));
  for (const product of packages) {
    assert.ok(
      !(await published(request, product)),
      'Version already live. Retry failed jobs in the original run or bump the version.'
    );
  }
}

function seal() {
  checkSource();
  const candidate: Candidate = {
    schema: 1,
    ...request,
    channel: 'alpha',
    hashes: load('hashes.json'),
    checksums: digest(file('SHA256SUMS')),
    notes: digest(file('notes.md')),
  };
  save('preflight.json', candidate);
  output('attempt', current);
  output('version', candidate.version);
  output('digest', digest(JSON.stringify(candidate)));
  summary(
    'Review preflight, then approve staging in GitHub.\n\n    ' +
      JSON.stringify(local())
  );
}

export function reservation(candidate: Candidate, release?: Release) {
  const title =
    'v' +
    candidate.version +
    ' · ' +
    candidate.preflight +
    ' · ' +
    digest(JSON.stringify(candidate));
  if (release) {
    assert.ok(release.draft && release.prerelease, 'Release already exists');
    assert.equal(release.target_commitish, candidate.product);
    assert.equal(release.name, title, 'Draft reserved by another candidate');
    assert.equal(
      release.assets.length,
      0,
      'Use the original draft job to resume'
    );
  }
  return title;
}

async function reserve() {
  checkSource();
  const candidate = local();
  const gate = protection(api('environments/release'));
  tagExists();
  const draft = findRelease();
  const title = reservation(candidate, draft);
  const receipts = previous(candidate);
  assert.ok(
    draft || !Object.keys(receipts).length,
    'Reservation removed. Do not retry an abandoned release.'
  );

  const plan: Partial<Record<Product, string>> = {};
  let decisions: Partial<Record<Product, string>> | undefined;
  for (const product of packages) {
    const live = await published(
      candidate,
      product,
      candidate.hashes[tarball(candidate, product)]
    );

    assert.ok(
      !live || (draft && receipts[product]),
      'Cannot adopt a live version from another candidate'
    );

    const previousReceipt = receipts[product];
    if (previousReceipt?.state === 'uploading' && !live) {
      decisions ??= reconciliation(
        api('actions/runs/' + env.GITHUB_RUN_ID + '/approvals'),
        gate,
        current
      );

      if (!decisions[product]) {
        const guide = `https://github.com/${repository}/blob/${request.product}/docs/release.md#recover-an-interrupted-npm-upload`;
        summary(
          `Unknown npm upload for ${product} in ${previousReceipt.run}. [Check the registry](${guide}) before retrying.`
        );
      }
    }

    plan[product] = recovery(previousReceipt, live, decisions?.[product]);
  }

  const reserved: Release =
    draft ??
    api(
      'releases',
      '-X',
      'POST',
      '-f',
      'tag_name=v' + candidate.version,
      '-f',
      'name=' + title,
      '-f',
      'target_commitish=' + candidate.product,
      '-F',
      'draft=true',
      '-F',
      'prerelease=true',
      '-F',
      'body=@' + join(directory, 'notes.md')
    );
  reservation(candidate, reserved);
  save('reservation.json', reserved.id);
  save('plan.json', plan);
  summary(
    'Reserved the draft. Staging plan and receipts\n\n    ' +
      JSON.stringify({candidate, receipts, plan})
  );
}

function record(item: Receipt) {
  save('receipt.json', item);
  save(item.name.split('/')[1] + '.json', item);
  summary('    ' + JSON.stringify(item));
  output('state', item.state);
}

async function prepare(product: Product) {
  const candidate = local();
  checkSource();
  const draft = findRelease();
  assert.ok(
    draft && draft.id === load('reservation.json'),
    'Missing reservation'
  );
  reservation(candidate, draft);
  for (const earlier of packages.slice(0, packages.indexOf(product))) {
    assert.ok(['staged', 'live'].includes(load(earlier + '.json').state));
  }
  const decision = load('plan.json')[product];
  const live = await published(
    request,
    product,
    candidate.hashes[tarball(request, product)]
  );
  if (live) {
    record(receipt(candidate, product, current, 'live'));
  } else {
    assert.notEqual(decision, 'live');
    record(
      decision === 'pending'
        ? receipt(candidate, product, current, 'pending')
        : receipt(candidate, product, current, 'staged', decision)
    );
  }
}

function upload(product: Product, send: boolean) {
  const candidate = local();
  const previous: Receipt = load('receipt.json');
  assert.deepEqual(
    previous,
    receipt(candidate, product, current, send ? 'uploading' : 'pending')
  );
  if (!send) {
    record(receipt(candidate, product, current, 'uploading'));
    return;
  }

  checkSource();
  const archive = join(directory, tarball(candidate, product));
  if (candidate.version !== '1.0.0-alpha.0') {
    assert.ok(!env.NODE_AUTH_TOKEN, 'Only OIDC is allowed after bootstrap');
  }
  if (!env.NODE_AUTH_TOKEN) {
    assert.ok(env.ACTIONS_ID_TOKEN_REQUEST_URL);
    delete env.NODE_AUTH_TOKEN;
  }
  const config = join(env.RUNNER_TEMP!, 'stage.npmrc');
  writeFileSync(
    config,
    env.NODE_AUTH_TOKEN
      ? '//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}\n'
      : '',
    {mode: 0o600}
  );
  const result = execFileSync(
    'pnpm',
    [
      'stage',
      'publish',
      archive,
      '--npmrc-auth-file',
      config,
      '--registry',
      'https://registry.npmjs.org/',
      '--access',
      'public',
      '--tag',
      'alpha',
      '--provenance',
      '--ignore-scripts',
      '--no-git-checks',
      '--json',
    ],
    {encoding: 'utf8', timeout: 120000}
  );
  record(
    receipt(
      candidate,
      product,
      current,
      'staged',
      stageResult(result, previous.name, candidate.version)
    )
  );
}

function complete() {
  const candidate = local();
  const approved: RecordOfApproval = {
    candidate,
    stage: current,
    draft: load('reservation.json'),
    receipts: packages.map((product) => load(product + '.json')),
  };
  verifyApproval(approved, request, current);
  save('candidate.json', approved);
  output('attempt', current);
  output('digest', digest(JSON.stringify(approved)));
  summary(
    'Staging complete. Verify the draft before approving packages on npm.'
  );
}

if (import.meta.main) {
  const [action, name] = process.argv.slice(2);
  if (action === 'start') {
    await start();
  } else if (action === 'seal') {
    seal();
  } else if (action === 'reserve') {
    await reserve();
  } else if (action === 'complete') {
    complete();
  } else {
    const product = packages.find((item) => item === name);
    assert.ok(product);
    if (action === 'prepare') {
      await prepare(product);
    } else {
      assert.ok(action === 'intent' || action === 'send');
      upload(product, action === 'send');
    }
  }
}
