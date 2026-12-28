import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {checkSource, env, tagExists} from '#release-evidence';
import {
  digest,
  packages,
  tarball,
  validateAlpha,
  type Candidate,
  type Product,
  type Request,
} from '#release-policy';

const registry = 'https://registry.npmjs.org/';

export function stagePackage(archive: string, version: string) {
  if (version !== '1.0.0-alpha.0') {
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
  return execFileSync(
    'pnpm',
    [
      'stage',
      'publish',
      archive,
      '--npmrc-auth-file',
      config,
      '--registry',
      registry,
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
}

export async function published(
  request: Request,
  product: Product,
  expected?: string,
  read = fetch
) {
  const name = '@ts7-lit-analyzer/' + product;
  const response = await read(registry + name.replace('/', '%2f'), {
    redirect: 'error',
  });
  if (response.status === 404) {
    return undefined;
  }
  assert.ok(response.ok);
  const manifest = await response.json();
  assert.equal(manifest.name, name);
  const version = manifest.versions[request.version];
  if (!version) {
    return undefined;
  }
  assert.equal(version.name, name);
  assert.equal(version.version, request.version);
  if (expected) {
    const archive =
      registry + name + '/-/' + product + '-' + request.version + '.tgz';
    assert.equal(version.dist.tarball, archive);
    const bytes = await read(archive, {redirect: 'error'});
    assert.ok(bytes.ok);
    assert.equal(
      digest(Buffer.from(await bytes.arrayBuffer())),
      expected,
      'Different npm bytes for ' + name
    );
  }
  return {alpha: manifest['dist-tags']?.alpha as string | undefined};
}

function setLatest(name: string, version: string) {
  assert.ok(
    env.ACTIONS_ID_TOKEN_REQUEST_URL && env.ACTIONS_ID_TOKEN_REQUEST_TOKEN
  );
  execFileSync(
    'npm',
    [
      'dist-tag',
      'add',
      name + '@' + version,
      'latest',
      '--registry=' + registry,
    ],
    {
      cwd: env.RUNNER_TEMP,
      env: {
        PATH: env.PATH,
        HOME: env.RUNNER_TEMP,
        CI: env.CI,
        GITHUB_ACTIONS: env.GITHUB_ACTIONS,
        ACTIONS_ID_TOKEN_REQUEST_URL: env.ACTIONS_ID_TOKEN_REQUEST_URL,
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
      },
      stdio: 'inherit',
      timeout: 120000,
    }
  );
}

export type TagProgress = Map<
  string,
  | 'not attempted'
  | 'unconfirmed'
  | 'confirmed'
  | 'confirmed earlier, final check failed'
>;

export async function promoteLatest(
  candidate: Candidate,
  draft: boolean,
  progress: TagProgress,
  read = fetch,
  update = setLatest
) {
  const {version} = candidate;
  validateAlpha(version);
  const names = packages.map((product) => '@ts7-lit-analyzer/' + product);
  for (const name of names) {
    progress.set(name, 'not attempted');
  }

  for (const product of packages) {
    const expected = candidate.hashes[tarball(candidate, product)];
    assert.ok(expected, 'Missing approved digest for ' + product);
    const live = await published(candidate, product, expected, read);
    assert.ok(live, 'Missing published version for ' + product);
    assert.equal(live.alpha, version, 'Unexpected alpha for ' + product);
  }

  async function readLatest(name: string) {
    const url =
      registry + '-/package/' + name.replace('/', '%2f') + '/dist-tags';
    const response = await read(url, {redirect: 'error'});
    assert.ok(response.ok, 'Cannot read npm tags for ' + name);
    const result = await response.json();
    assert.equal(result.alpha, version, 'Unexpected alpha for ' + name);
    if (result.latest === version) {
      progress.set(name, 'confirmed');
    }
    return result.latest as string | undefined;
  }

  // The package metadata can lag behind the dedicated dist-tag endpoint.
  const pending = new Map<string, string | undefined>();
  for (const name of names) {
    const latest = await readLatest(name);
    if (latest === version) {
      continue;
    }
    assert.ok(draft, 'Cannot retag a published release');
    if (latest !== undefined) {
      validateAlpha(latest);
      assert.ok(
        latest.localeCompare(version, 'en', {numeric: true}) < 0,
        'Refusing to downgrade latest for ' + name
      );
    }
    pending.set(name, latest);
  }

  if (!pending.size) {
    return;
  }

  async function confirm(name: string, delays: number[] = []) {
    let latest = await readLatest(name);
    for (const ms of delays) {
      // Wait only while npm still returns the value seen before the write.
      if (latest !== pending.get(name)) break;
      await new Promise<void>((resolve) => setTimeout(resolve, ms));
      latest = await readLatest(name);
    }
    assert.equal(latest, version, 'Unconfirmed latest for ' + name);
  }

  for (const [name, previous] of pending) {
    checkSource();
    tagExists();
    const latest = await readLatest(name);
    if (latest !== version) {
      assert.equal(
        latest,
        previous,
        'Latest changed during promotion for ' + name
      );
      progress.set(name, 'unconfirmed');
      update(name, version);
      await confirm(name, [1000, 2000, 4000, 8000, 16000]);
    }
  }

  for (const name of names) {
    try {
      await confirm(name);
    } catch (error) {
      progress.set(name, 'confirmed earlier, final check failed');
      throw error;
    }
  }
}
