import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {appendFileSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  assertSameRun,
  digest,
  identity,
  key,
  packages,
  receipt,
  verifyCandidate,
  verifyFiles,
  type Candidate,
  type Product,
  type Receipt,
  type Request,
} from '#release-policy';

export const env = process.env;
export const directory = join(env.RUNNER_TEMP ?? '.', 'candidate');
export const current = env.GITHUB_RUN_ID + '.' + env.GITHUB_RUN_ATTEMPT;
export const request: Request = {
  version: JSON.parse(
    readFileSync('packages/analyzer-cli/package.json', 'utf8')
  ).version,
  product: env.GITHUB_SHA!,
  preflight: env.PREFLIGHT || current,
};
export const repository = 'ts7-lit-analyzer/ts7-lit-analyzer';

export function output(name: string, value: string) {
  appendFileSync(env.GITHUB_OUTPUT!, name + '=' + value + '\n');
}

export function summary(line: string) {
  appendFileSync(env.GITHUB_STEP_SUMMARY!, line + '\n\n');
}

export function gh(...args: string[]) {
  return execFileSync('gh', ['api', ...args], {
    maxBuffer: 128 * 1024 * 1024,
    timeout: 120000,
  });
}

export function api(path: string, ...args: string[]) {
  const response = gh('repos/' + repository + '/' + path, ...args);
  return response.length ? JSON.parse(response.toString()) : undefined;
}

export function git(...args: string[]) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  }).trim();
}

export function checkSource() {
  key(request);
  assertSameRun(request.preflight, current);
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(env.GITHUB_REF, 'refs/heads/main');
  assert.equal(env.GITHUB_WORKFLOW_SHA, request.product);
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch');
  checkBranch(request.product);
}

export function checkBranch(product: string, run = git) {
  assert.equal(run('rev-parse', 'HEAD'), product);
  run(
    'fetch',
    '--no-tags',
    'https://github.com/' + repository + '.git',
    'refs/heads/main'
  );
  run('merge-base', '--is-ancestor', product, 'FETCH_HEAD');
  assert.equal(
    run('rev-parse', 'FETCH_HEAD:.github/workflows'),
    run('rev-parse', 'HEAD:.github/workflows'),
    'Workflow files changed on main. Restore them before retrying.'
  );
}

export function verifyTag(lines: string, product: string) {
  const refs = lines.trim().split('\n').filter(Boolean);
  if (!refs.length) {
    return false;
  }
  const target = refs.find((line) => line.endsWith('^{}')) ?? refs[0];
  assert.equal(target.split('\t')[0], product, 'Tag points to another commit');
  return true;
}

export function tagExists() {
  const tag = 'v' + request.version;
  const ref = 'refs/tags/' + tag;
  return verifyTag(
    git(
      'ls-remote',
      'https://github.com/' + repository + '.git',
      ref,
      ref + '^{}'
    ),
    request.product
  );
}

export function save(file: string, value: unknown) {
  writeFileSync(join(directory, file), JSON.stringify(value));
}

export function load(file: string) {
  return JSON.parse(readFileSync(join(directory, file), 'utf8'));
}

export function local() {
  const candidate: Candidate = load('preflight.json');
  verifyCandidate(candidate, request);
  if (env.PREFLIGHT) {
    assert.equal(digest(JSON.stringify(candidate)), env.CANDIDATE_DIGEST);
  }
  verifyFiles(directory, candidate);
  return candidate;
}

export function unique<T extends {name: string; expired: boolean}>(
  items: T[],
  name: string
) {
  const matches = items.filter((item) => item.name === name);
  assert.equal(matches.length, 1, 'Expected one artifact ' + name);
  assert.equal(matches[0].expired, false, 'Artifact expired: ' + name);
  return matches[0];
}

type Artifact = {id: number; name: string; expired: boolean; digest: string};
function artifacts(run: number): Artifact[] {
  const result: Artifact[] = [];
  for (let page = 1; ; page++) {
    const response = api(
      'actions/runs/' + run + '/artifacts?per_page=100&page=' + page
    );
    result.push(...response.artifacts);
    if (result.length >= response.total_count) {
      return result;
    }
    assert.ok(response.artifacts.length);
  }
}

function readReceipt(artifact: Artifact): Receipt {
  const bytes = gh(
    'repos/' + repository + '/actions/artifacts/' + artifact.id + '/zip'
  );
  assert.equal(artifact.digest, 'sha256:' + digest(bytes));
  const path = join(env.RUNNER_TEMP!, artifact.id + '.zip');
  writeFileSync(path, bytes);
  const entries = execFileSync('unzip', ['-Z1', path], {encoding: 'utf8'})
    .trimEnd()
    .split('\n');
  assert.deepEqual(entries, ['receipt.json']);
  return JSON.parse(
    execFileSync('unzip', ['-p', path, 'receipt.json'], {encoding: 'utf8'})
  );
}

export function previous(candidate: Candidate) {
  const state: Partial<Record<Product, Receipt>> = {};
  const {id, attempt} = identity(current);
  const first = identity(candidate.preflight).attempt;
  if (first === attempt) {
    return state;
  }
  const list = artifacts(id);
  for (let index = first; index < attempt; index++) {
    const number = id + '.' + index;
    const jobs: {name: string; steps: {name: string; conclusion: string}[]}[] =
      api(
        'actions/runs/' + id + '/attempts/' + index + '/jobs?per_page=100'
      ).jobs;
    const staging = jobs.filter((job) => job.name === 'stage');
    if (!staging.length) {
      continue;
    }
    assert.equal(staging.length, 1, 'Cannot verify staging progress');

    for (const product of packages) {
      for (const transition of [
        'pending',
        'uploading',
        'staged',
        'live',
      ] as const) {
        const name = product + '-' + transition + '-' + number;
        if (!list.some((item) => item.name === name)) {
          continue;
        }
        const item = readReceipt(unique(list, name));
        assert.deepEqual(
          item,
          receipt(candidate, product, number, transition, item.stageId)
        );
        state[product] = item;
      }

      const step = staging[0].steps.find(
        (item) => item.name === 'Stage ' + product
      );
      if (step && step.conclusion !== 'skipped') {
        const last = state[product];
        if (step.conclusion === 'success') {
          assert.ok(
            last?.run === number &&
              (last.state === 'staged' || last.state === 'live'),
            'Missing completed receipt. Abort this candidate.'
          );
        } else if (!last || last.state === 'pending') {
          // An interrupted composite step cannot prove that a missing uploading
          // artifact was never written. Reconcile before another request.
          state[product] = receipt(candidate, product, number, 'uploading');
        }
      }
    }
  }
  return state;
}

type Asset = {id: number; name: string; state: string; size: number};
export type Release = {
  id: number;
  name: string;
  tag_name: string;
  body: string;
  target_commitish: string;
  assets: Asset[];
  draft: boolean;
  prerelease: boolean;
  immutable: boolean;
};
export function findRelease() {
  const tag = 'v' + request.version;
  const matches: Release[] = [];
  for (let page = 1; ; page++) {
    const releases: Release[] = api('releases?per_page=100&page=' + page);
    for (const item of releases) {
      if (item.tag_name === tag) {
        matches.push(item);
      } else if (item.draft && /^v\d+\.\d+\.\d+-alpha\./.test(item.tag_name)) {
        assert.fail('Unfinished draft ' + item.tag_name);
      }
    }
    if (releases.length < 100) {
      break;
    }
  }
  assert.ok(matches.length <= 1, 'Ambiguous release');
  return matches[0];
}
