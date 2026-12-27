import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {parse} from 'yaml';
import {
  assertSameRun,
  reconciliation,
  checksums,
  digest,
  files,
  key,
  packages,
  published,
  protection,
  receipt,
  recovery,
  stageResult,
  tarball,
  verifyApproval,
  verifyCandidate,
  verifyFiles,
  vsix,
  type Candidate,
} from '../../scripts/release/policy.js';
import {reservation} from '../../scripts/release/stage.js';
import {
  checkBranch,
  unique,
  verifyTag,
} from '../../scripts/release/evidence.js';
import {pendingAssets, verifyAssets} from '../../scripts/release/finalize.js';
import {inspectReadme} from '../../scripts/release/pack.js';
import {checkVersion, notes} from '../../scripts/release/version.js';

const version = '1.0.0-alpha.0';
const product = 'a'.repeat(40);
const workflow = 'b'.repeat(40);
const request = {version, product, preflight: '101.2'};
const stage = '101.3';
const stageId = '123e4567-e89b-12d3-a456-426614174000';
const candidate: Candidate = {
  ...request,
  channel: 'alpha',
  schema: 1,
  hashes: Object.fromEntries(
    files(request).map((file) => [file, digest(file)])
  ),
  notes: digest('notes\n'),
  checksums: '',
};
candidate.checksums = digest(checksums(candidate));
const record = {
  candidate,
  stage,
  draft: 1,
  receipts: packages.map((name) =>
    receipt(candidate, name, stage, 'staged', stageId)
  ),
};
test('fixed versions accept explicit SemVer and reject flags, leading zeroes and build metadata', () => {
  for (const value of [version, '1.2.3', '2.1.0-rc.3']) {
    checkVersion(value);
  }
  for (const value of [
    '--dry-run',
    '1.0',
    '01.1.2',
    '1.2.3-x.00',
    '1.0.0+build',
    'v1.0.0',
  ]) {
    expect(() => checkVersion(value)).toThrow();
  }
  expect(() => key({...request, version: '1.0.0'})).toThrow();
  expect(() => key({...request, product: 'refs/heads/main'})).toThrow();
  expect(() => key({...request, preflight: '101'})).toThrow();
  const group = parse(readFileSync('pnpm-workspace.yaml', 'utf8')).versioning;
  expect(group.fixed).toEqual([
    [
      ...packages.map((name) => '@ts7-lit-analyzer/' + name),
      'ts7-lit-extension',
    ],
  ]);
});

test('PRs check fixed versions and the release preflight validates current notes', () => {
  const checks = parse(readFileSync('.github/workflows/checks.yml', 'utf8'));
  const commands = checks.jobs.static.steps
    .map((step: {run?: string}) => step.run)
    .join('\n');
  expect(commands).toContain('pnpm change check');
  expect(commands).not.toContain('release:version');

  const release = parse(readFileSync('.github/workflows/release.yml', 'utf8'));
  expect(JSON.stringify(release.jobs.preflight)).toContain(
    'pnpm release:version --check'
  );
});

test('release notes require a linked, dated, substantive current section', () => {
  const source =
    'Keep a Changelog\n## [Unreleased]\n\n## [' +
    version +
    '] - 2026-02-28\n\n### Added\n\n- **Breaking:** Removed the legacy entry point.\n\n[Unreleased]: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/compare/v' +
    version +
    '...HEAD\n[' +
    version +
    ']: https://github.com/ts7-lit-analyzer/ts7-lit-analyzer/releases/tag/v' +
    version;
  expect(notes(source, version)).toContain('**Breaking:**');
  for (const broken of [
    source.replace('02-28', '02-30'),
    source.replace('Added', 'Changes'),
    source.replace('Removed', 'TODO'),
    source.replace('**Breaking:**', 'Breaking:'),
    source.replace(/^- .+$/m, ''),
    source.replace('/tag/', '/wrong/'),
    source.replace('Unreleased', 'Draft'),
  ]) {
    expect(() => notes(broken, version)).toThrow();
  }
});

test('registry documentation excludes local setup and repository-relative links', () => {
  const page = '# Example\npnpm add @ts7-lit-analyzer/cem-analyzer@alpha\n';
  inspectReadme(page + '[guide](https://github.com/example/project)');
  for (const suffix of [
    '## Adding a rule',
    '[file](../../README.md)',
    '[link]: ../src',
    'pnpm build',
  ]) {
    expect(() => inspectReadme(page + suffix)).toThrow();
  }
});

test('ordinary merges keep the original release SHA while workflow changes block writes', () => {
  function compare(head: string, workflows: string) {
    checkBranch(product, (...args) => {
      switch (args.join(' ')) {
        case 'rev-parse HEAD':
          return head;
        case 'fetch --no-tags https://github.com/ts7-lit-analyzer/ts7-lit-analyzer.git refs/heads/main':
        case 'merge-base --is-ancestor ' + product + ' FETCH_HEAD':
          return '';
        case 'rev-parse HEAD:.github/workflows':
          return 'original';
        case 'rev-parse FETCH_HEAD:.github/workflows':
          return workflows;
        default:
          throw new Error('Unexpected Git operation ' + args.join(' '));
      }
    });
  }

  compare(product, 'original');
  expect(() => compare(workflow, 'original')).toThrow();
  expect(() => compare(product, 'changed')).toThrow(/Workflow files changed/);
});

const review = {
  user: {id: 5},
  environments: [{name: 'release', id: 10}],
  state: 'approved',
};
const environment = {
  id: 10,
  name: 'release',
  can_admins_bypass: false,
  protection_rules: [
    {
      type: 'required_reviewers',
      reviewers: [{type: 'User', reviewer: {id: 5}}],
    },
  ],
};
const gate = protection(environment);

test('routine approvals require protected jobs and no reviewer comment', () => {
  expect(
    reconciliation([review, {...review, comment: ''}], gate, stage)
  ).toEqual({});
  expect(recovery(undefined, false)).toBe('pending');
  verifyApproval(record, request, stage);
  expect(() => protection({...environment, can_admins_bypass: true})).toThrow();
  expect(() => protection({...environment, protection_rules: []})).toThrow();
  const rule = environment.protection_rules[0];
  const reviewers = [...rule.reviewers, {type: 'Team', reviewer: {id: 6}}];
  expect(() =>
    protection({...environment, protection_rules: [{...rule, reviewers}]})
  ).toThrow();
});

test('only an approved release reviewer can reconcile the current staging retry', () => {
  const comment = 'reconcile 101.3 {"analyzer-core":"' + stageId + '"}';
  const reconcile = {...review, comment};
  const upload = receipt(candidate, 'analyzer-core', stage, 'uploading');
  for (const change of [
    {user: {id: 6}},
    {environments: [{name: 'release', id: 11}]},
    {environments: [{name: 'other', id: 10}]},
    {state: 'rejected'},
    {comment: comment.replace('101.3', '101.2')},
    {comment: comment.replace('101.3', '102.3')},
    {comment: 'Approved'},
  ]) {
    const decisions = reconciliation(
      [review, {...reconcile, ...change}],
      gate,
      stage
    );
    expect(() => recovery(upload, false, decisions['analyzer-core'])).toThrow(
      'Unknown outcome'
    );
  }

  for (const decision of [stageId, 'pending']) {
    const decisions = reconciliation(
      [review, {...review, comment: comment.replace(stageId, decision)}],
      gate,
      stage
    );
    expect(recovery(upload, false, decisions['analyzer-core'])).toBe(decision);
  }

  expect(() => reconciliation([reconcile, reconcile], gate, stage)).toThrow(
    'Ambiguous'
  );
  for (const input of [
    '{"other":"pending"}',
    '{"analyzer-core":null}',
    '{"analyzer-core":"wrong"}',
    '[]',
    '{',
  ]) {
    expect(() =>
      reconciliation(
        [{...review, comment: 'reconcile 101.3 ' + input}],
        gate,
        stage
      )
    ).toThrow();
  }
});

test('receipt artifacts must be unique and available', () => {
  const item = {name: 'approved', expired: false};
  for (const list of [[], [item, item], [{...item, expired: true}]]) {
    expect(() => unique(list, item.name)).toThrow();
  }
});

test('release mode checks exactly three packages, VSIX, checksums and notes', ({
  onTestFinished,
}) => {
  const root = mkdtempSync(join(tmpdir(), 'candidate-'));
  onTestFinished(() => rmSync(root, {recursive: true, force: true}));
  mkdirSync(join(root, 'npm'));
  function write(name: string, value: string) {
    writeFileSync(join(root, name), value);
  }
  write('hashes.json', JSON.stringify(candidate.hashes));
  write('notes.md', 'notes\n');
  write('SHA256SUMS', checksums(candidate));
  for (const name of files(candidate)) {
    write(name, name);
  }
  verifyFiles(root, candidate);
  for (const file of files(candidate)) {
    write(file, 'replaced');
    expect(() => verifyFiles(root, candidate)).toThrow();
    write(file, file);
  }
  write('npm/unexpected.tgz', 'unknown');
  expect(() => verifyFiles(root, candidate)).toThrow();
  expect(() => verifyCandidate({...candidate, hashes: {}}, request)).toThrow();
  expect(() =>
    verifyCandidate(
      {...candidate, hashes: {...candidate.hashes, '../x': digest('')}},
      request
    )
  ).toThrow();
});

test('unknown upload stays blocked until interactive reconciliation or an exact live match', () => {
  const uploading = receipt(candidate, packages[0], stage, 'uploading');
  expect(recovery(undefined, false)).toBe('pending');
  expect(recovery({...uploading, state: 'pending'}, false)).toBe('pending');
  expect(() => recovery(uploading, false)).toThrow(/Unknown/);
  expect(recovery(uploading, false, 'pending')).toBe('pending');
  expect(recovery(uploading, false, stageId)).toBe(stageId);
  expect(recovery(uploading, true)).toBe('live');
  expect(recovery(record.receipts[0], false)).toBe(stageId);
  expect(() => recovery({...uploading, state: 'live'}, false)).toThrow();
  const {name} = uploading;
  const entry = {id: name + '@' + version, name, version, stageId};
  expect(
    stageResult('Staged\n' + JSON.stringify({[name]: entry}), name, version)
  ).toBe(stageId);
  for (const response of [
    'OK',
    '{}',
    JSON.stringify({[name]: {...entry, stageId: 'unknown'}}),
    JSON.stringify({[name]: entry, other: entry}),
  ]) {
    expect(() => stageResult(response, name, version)).toThrow();
  }
  verifyApproval(record, request, stage);
  expect(() =>
    verifyApproval(
      {...record, receipts: record.receipts.slice(1)},
      request,
      stage
    )
  ).toThrow();
});

test('a later failed attempt cannot invalidate the successful prerequisite or supply evidence from another run', () => {
  verifyApproval(record, request, stage);
  assertSameRun(stage, '101.4');
  expect(() => assertSameRun(stage, '102.4')).toThrow();
  expect(() => assertSameRun(stage, request.preflight)).toThrow();
  expect(() => verifyApproval(record, request, '101.4')).toThrow();
  expect(() =>
    verifyCandidate(candidate, {...request, product: workflow})
  ).toThrow();
  expect(() =>
    verifyCandidate(candidate, {...request, preflight: '101.1'})
  ).toThrow();
});

test('a draft reserves the channel for one preflight and its original bytes', () => {
  const name = reservation(candidate);
  const draft = {
    name,
    id: 1,
    tag_name: 'v' + version,
    body: 'notes',
    target_commitish: product,
    prerelease: true,
    draft: true,
    immutable: false,
    assets: [],
  };
  expect(reservation(candidate, draft)).toBe(name);
  for (const change of [{preflight: '102.2'}, {notes: digest('edited')}]) {
    expect(() => reservation({...candidate, ...change}, draft)).toThrow();
  }
  expect(() => reservation(candidate, {...draft, draft: false})).toThrow();
  expect(() =>
    reservation(candidate, {...draft, target_commitish: workflow})
  ).toThrow();
  expect(() =>
    reservation(candidate, {
      ...draft,
      assets: [{id: 1, name: 'candidate.json', state: 'uploaded', size: 20}],
    })
  ).toThrow();
});

test('draft retries recover only empty starter assets belonging to this reservation', () => {
  const starter = {name: vsix(request), id: 8, size: 0, state: 'starter'};
  const uploaded = {name: 'SHA256SUMS', id: 9, size: 100, state: 'uploaded'};
  const draft = {
    id: record.draft,
    name: reservation(candidate),
    tag_name: 'v' + version,
    target_commitish: product,
    prerelease: true,
    immutable: false,
    draft: true,
    body: 'notes',
    assets: [starter, uploaded],
  };
  const plan = pendingAssets(record, draft);
  expect([...plan.starters]).toEqual([[starter.name, starter.id]]);
  expect([...plan.missing]).toEqual(['candidate.json']);
  const completed = {...starter, state: 'uploaded'};
  expect(
    pendingAssets(record, {...draft, assets: [completed]}).starters.size
  ).toBe(0);
  for (const change of [
    {draft: false},
    {immutable: true},
    {id: 2},
    {target_commitish: workflow},
    {body: 'changed'},
    {assets: [starter, completed]},
    {assets: [{...starter, name: 'other'}]},
    {assets: [{...starter, size: 1}]},
    {assets: [{...starter, state: 'unknown'}]},
  ]) {
    expect(() => pendingAssets(record, {...draft, ...change})).toThrow();
  }
});

test('only the original reviewed record authorizes draft assets, even under coordinated replacement', () => {
  const contents = [
    vsix(request),
    checksums(candidate),
    JSON.stringify(record),
  ];
  const release = {
    id: 1,
    name: 'v' + version,
    tag_name: 'v' + version,
    target_commitish: product,
    prerelease: true,
    immutable: false,
    draft: true,
    body: 'notes\n',
    assets: [vsix(request), 'SHA256SUMS', 'candidate.json'].map((name, id) => ({
      name,
      id,
      state: 'uploaded',
      size: contents[id].length,
    })),
  };
  expect(pendingAssets(record, release)).toEqual({
    missing: new Set(),
    starters: new Map(),
  });
  verifyAssets(record, release, (id) => Buffer.from(contents[id]));
  expect(() =>
    verifyAssets(record, release, (id) => Buffer.from(contents[id] + 'changed'))
  ).toThrow();
  expect(() =>
    verifyAssets(record, {...release, assets: []}, () => Buffer.alloc(0))
  ).toThrow();
  expect(verifyTag('', product)).toBe(false);
  expect(
    verifyTag(
      workflow + '\trefs/tags/v1\n' + product + '\trefs/tags/v1^{}',
      product
    )
  ).toBe(true);
  expect(() => verifyTag(workflow + '\trefs/tags/v1', product)).toThrow();
});

test('live registry bytes must match even when version and alpha metadata match', async () => {
  const folder = packages[0];
  const name = '@ts7-lit-analyzer/' + folder;
  const archive =
    'https://registry.npmjs.org/' +
    name +
    '/-/' +
    folder +
    '-' +
    version +
    '.tgz';
  const expected = candidate.hashes[tarball(candidate, folder)];
  function registry(body: string, tag = version): typeof fetch {
    return async (url) =>
      String(url) === archive
        ? new Response(body)
        : Response.json({
            name,
            'dist-tags': {alpha: tag},
            versions: {[version]: {name, version, dist: {tarball: archive}}},
          });
  }
  await expect(
    published(
      request,
      folder,
      expected,
      true,
      registry(tarball(request, folder))
    )
  ).resolves.toBe(true);
  await expect(
    published(request, folder, expected, true, registry('corrupt'))
  ).rejects.toThrow(/Different npm/);
  await expect(
    published(
      request,
      folder,
      expected,
      true,
      registry(tarball(request, folder), 'other')
    )
  ).rejects.toThrow();
});

test('one dispatch pins the revision and passes artifacts through two approvals', () => {
  const workflow = parse(readFileSync('.github/workflows/release.yml', 'utf8'));
  expect(workflow.on).toEqual({workflow_dispatch: null});
  expect(workflow.concurrency).toEqual({
    group: 'release-alpha',
    'cancel-in-progress': false,
  });
  expect(workflow.permissions).toEqual({contents: 'read'});
  const {preflight, stage, draft, finalize} = workflow.jobs;
  expect(Object.keys(workflow.jobs)).toEqual([
    'preflight',
    'stage',
    'draft',
    'finalize',
  ]);
  expect(preflight.if).toBe("github.ref == 'refs/heads/main'");
  expect(preflight.permissions).toEqual({contents: 'read', actions: 'read'});
  expect(preflight.environment).toBeUndefined();
  expect(JSON.stringify(preflight)).not.toMatch(
    /secrets\.|id-token|stage-package|npm publish/
  );
  const commands = preflight.steps
    .map((step: {run?: string}) => step.run)
    .join('\n');
  expect(commands).not.toMatch(
    /tests\/performance\/|pnpm (?:run )?(?:test:)?perf\b|report\.(?:json|md)/
  );
  expect(commands).toContain('pnpm release:pack');
  expect(commands).toContain('sha256sum --check');
  expect(commands).toContain('pnpm run fixtures:setup');
  expect(commands).toContain('_test:(editor|workspace)');
  expect(commands).not.toContain('--prepare');
  expect(JSON.stringify([stage, draft, finalize])).not.toMatch(
    /pnpm (test|build|install)|release:pack/
  );
  expect(stage.needs).toBe('preflight');
  expect(
    stage.steps.findIndex((step: {run?: string}) =>
      step.run?.endsWith('stage.ts reserve')
    )
  ).toBeGreaterThan(0);
  expect(
    stage.steps.findIndex((step: {run?: string}) =>
      step.run?.endsWith('stage.ts reserve')
    )
  ).toBeLessThan(
    stage.steps.findIndex((step: {uses?: string}) =>
      step.uses?.endsWith('stage-package')
    )
  );
  expect(stage.environment).toBe('release');
  expect(stage.permissions).toEqual({
    contents: 'write',
    actions: 'read',
    'id-token': 'write',
  });
  expect(draft.needs).toEqual(['preflight', 'stage']);
  expect(finalize.environment).toBe('release');
  expect(finalize.needs).toEqual(['preflight', 'stage', 'draft']);
  for (const job of [draft, finalize]) {
    expect(job.permissions).toEqual({contents: 'write', actions: 'read'});
    expect(job.env.STAGE).toContain('needs.stage.outputs.stage');
    expect(job.env.APPROVAL_DIGEST).toContain('needs.stage.outputs.digest');
  }
  for (const job of [preflight, stage, draft, finalize]) {
    expect(job.steps[0].with.ref).toBe('${{ github.sha }}');
    expect(job.steps[0].with['persist-credentials']).toBe(false);
    for (const step of job.steps) {
      if (step.uses?.startsWith('actions/download-artifact')) {
        expect(step.with['run-id']).toBe('${{ github.run_id }}');
        expect(step.with.name).toMatch(/needs\.(preflight|stage)\.outputs/);
        expect(step.with['digest-mismatch']).toBe('error');
      }
    }
  }
  const stages = stage.steps.filter(
    (step: {uses?: string}) => step.uses === './.github/actions/stage-package'
  );
  expect(stages.map((step: {name: string}) => step.name)).toEqual(
    packages.map((name) => 'Stage ' + name)
  );
  for (const [index, product] of packages.entries()) {
    expect(stages[index].with.product).toBe(product);
    expect(stages[index].with.bootstrap).toContain(
      "needs.preflight.outputs.version == '1.0.0-alpha.0' && secrets.NPM_TOKEN"
    );
  }
  const composite = parse(
    readFileSync('.github/actions/stage-package/action.yml', 'utf8')
  );
  const steps = composite.runs.steps;
  expect(steps[3].with.name).toContain('-uploading-');
  expect(steps[4].run).toContain(' send ');
  for (const step of [
    ...steps,
    ...stage.steps,
    ...preflight.steps,
    ...draft.steps,
    ...finalize.steps,
  ]) {
    if (step.uses?.startsWith('actions/upload-artifact')) {
      expect(step.with).toMatchObject({
        overwrite: false,
        'retention-days': 90,
        'if-no-files-found': 'error',
      });
    }
    if (step.uses && !step.uses.startsWith('./')) {
      expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
    }
  }
});
