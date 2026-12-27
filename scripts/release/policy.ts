import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, lstatSync} from 'node:fs';
import {join} from 'node:path';

export const packages = [
  'cem-analyzer',
  'analyzer-core',
  'analyzer-cli',
] as const;
export type Product = (typeof packages)[number];
export type Request = {version: string; product: string; preflight: string};
export type Candidate = Request & {
  schema: 1;
  channel: 'alpha';
  hashes: Record<string, string>;
  notes: string;
  checksums: string;
};
export type Receipt = {
  candidate: string;
  name: string;
  run: string;
  state: 'pending' | 'uploading' | 'staged' | 'live';
  stageId?: string;
};
export type RecordOfApproval = {
  candidate: Candidate;
  stage: string;
  draft: number;
  receipts: Receipt[];
};
export type Review = {
  comment?: string;
  environments: {name: string; id: number}[];
  state: string;
  user: {id: number};
};

const sha = /^[a-f0-9]{40}$/;
const hash = /^[a-f0-9]{64}$/;
const stageId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function identity(run: string) {
  assert.match(run, /^[1-9]\d*\.[1-9]\d*$/);
  const [id, attempt] = run.split('.').map(Number);
  assert.ok(Number.isSafeInteger(id) && Number.isSafeInteger(attempt));
  return {id, attempt};
}

export function validate(request: Request) {
  assert.match(
    request.version,
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)-alpha\.(?:0|[1-9]\d*)$/
  );
  assert.match(request.product, sha);
  identity(request.preflight);
}

export function key(request: Request) {
  validate(request);
  return [request.version, request.product, request.preflight].join(' ');
}

type Environment = {
  name: string;
  id: number;
  can_admins_bypass: boolean;
  protection_rules: {
    type: string;
    reviewers?: {type: string; reviewer: {id: number}}[];
  }[];
};

export function protection(environment: Environment) {
  assert.equal(environment.name, 'release');
  assert.ok(Number.isSafeInteger(environment.id) && environment.id > 0);
  assert.equal(environment.can_admins_bypass, false);
  const rules = environment.protection_rules.filter(
    (rule) => rule.type === 'required_reviewers'
  );
  assert.equal(rules.length, 1);
  const reviewers = rules[0].reviewers?.map(({type, reviewer}) => {
    assert.equal(type, 'User', 'Use only individual release reviewers');
    assert.ok(Number.isSafeInteger(reviewer.id) && reviewer.id > 0);
    return reviewer.id;
  });
  assert.ok(reviewers?.length, 'Configure individual release reviewers');
  return {id: environment.id, reviewers};
}

export function reconciliation(
  reviews: Review[],
  gate: ReturnType<typeof protection>,
  attempt: string
): Partial<Record<Product, string>> {
  const prefix = 'reconcile ' + attempt + ' ';
  const matching = reviews.filter(
    (review) =>
      review.state === 'approved' &&
      gate.reviewers.includes(review.user.id) &&
      review.environments.some(
        (item) => item.name === 'release' && item.id === gate.id
      ) &&
      review.comment?.trim().startsWith(prefix)
  );

  assert.ok(matching.length <= 1, 'Ambiguous reconciliation for ' + attempt);
  if (!matching.length) {
    return {};
  }

  const decisions = JSON.parse(
    matching[0].comment!.trim().slice(prefix.length)
  );
  assert.ok(
    decisions && typeof decisions === 'object' && !Array.isArray(decisions)
  );

  for (const product of Object.keys(decisions)) {
    assert.ok(packages.includes(product as Product));
    if (decisions[product] !== 'pending') {
      assert.match(decisions[product], stageId);
    }
  }

  return decisions;
}

export function digest(data: Buffer | string) {
  return createHash('sha256').update(data).digest('hex');
}

export function tarball(request: Request, product: Product) {
  assert.ok(packages.includes(product));
  return 'npm/ts7-lit-analyzer-' + product + '-' + request.version + '.tgz';
}

export function vsix(request: Request) {
  return 'ts7-lit-extension-' + request.version + '.vsix';
}

export function files(request: Request) {
  validate(request);
  return [
    ...packages.map((product) => tarball(request, product)),
    vsix(request),
  ];
}

export function checksums(candidate: Candidate) {
  return files(candidate)
    .map(
      (file) => candidate.hashes[file] + '  ' + file.split('/').at(-1) + '\n'
    )
    .join('');
}

export function verifyCandidate(candidate: Candidate, request: Request) {
  assert.equal(key(candidate), key(request));
  assert.equal(candidate.schema, 1);
  assert.equal(candidate.channel, 'alpha');
  for (const value of [
    candidate.notes,
    candidate.checksums,
    ...Object.values(candidate.hashes),
  ]) {
    assert.match(value, hash);
  }
  assert.deepEqual(Object.keys(candidate.hashes).sort(), files(request).sort());
  assert.equal(candidate.checksums, digest(checksums(candidate)));
}

export function verifyFiles(directory: string, candidate: Candidate) {
  verifyCandidate(candidate, candidate);
  const hashes = JSON.parse(
    readFileSync(join(directory, 'hashes.json'), 'utf8')
  );
  assert.deepEqual(candidate.hashes, hashes);
  assert.deepEqual(
    readdirSync(join(directory, 'npm')).sort(),
    packages.map((product) => tarball(candidate, product).slice(4)).sort()
  );
  for (const [name, expected] of Object.entries({
    ...hashes,
    'notes.md': candidate.notes,
    SHA256SUMS: candidate.checksums,
  })) {
    const path = join(directory, name);
    assert.ok(lstatSync(path).isFile());
    assert.equal(digest(readFileSync(path)), expected, name);
  }
}

export function assertSameRun(source: string, later: string) {
  const first = identity(source);
  const next = identity(later);
  assert.equal(first.id, next.id);
  assert.ok(first.attempt <= next.attempt, 'Invalid attempt order');
}

export function receipt(
  candidate: Candidate,
  product: Product,
  run: string,
  state: Receipt['state'],
  id?: string
): Receipt {
  assert.ok(packages.includes(product));
  assertSameRun(candidate.preflight, run);
  assert.ok(['pending', 'uploading', 'staged', 'live'].includes(state));
  if (state === 'staged') {
    assert.match(id!, stageId);
  } else {
    assert.equal(id, undefined);
  }
  return {
    candidate: digest(JSON.stringify(candidate)),
    name: '@ts7-lit-analyzer/' + product,
    run,
    state,
    ...(id ? {stageId: id} : {}),
  };
}

export function stageResult(output: string, name: string, version: string) {
  const start = output.search(/^\{/m);
  assert.ok(start >= 0);
  const result = JSON.parse(output.slice(start));
  assert.deepEqual(Object.keys(result), [name]);
  const entry = result[name];
  assert.equal(entry.name, name);
  assert.equal(entry.version, version);
  assert.equal(entry.id, name + '@' + version);
  assert.match(entry.stageId, stageId);
  return entry.stageId as string;
}

export function verifyApproval(
  record: RecordOfApproval,
  request: Request,
  stage: string
) {
  verifyCandidate(record.candidate, request);
  assert.equal(record.stage, stage);
  assertSameRun(request.preflight, stage);
  assert.ok(Number.isSafeInteger(record.draft) && record.draft > 0);
  assert.equal(record.receipts.length, packages.length);
  for (const [index, product] of packages.entries()) {
    const item = record.receipts[index];
    assert.ok(item.state === 'staged' || item.state === 'live');
    assert.deepEqual(
      item,
      receipt(record.candidate, product, stage, item.state, item.stageId)
    );
  }
}

export function attachments(record: RecordOfApproval) {
  const {candidate} = record;
  return {
    [vsix(candidate)]: candidate.hashes[vsix(candidate)],
    SHA256SUMS: candidate.checksums,
    'candidate.json': digest(JSON.stringify(record)),
  };
}

export function recovery(
  previous: Receipt | undefined,
  live: boolean,
  decision?: string
) {
  if (live) {
    return 'live';
  }
  assert.notEqual(previous?.state, 'live', 'Live version disappeared');
  if (previous?.state === 'staged') {
    assert.equal(decision, undefined);
    return previous.stageId!;
  }
  if (previous?.state === 'uploading') {
    assert.ok(
      decision,
      'Unknown outcome. Reconcile this upload interactively before resuming.'
    );
    if (decision !== 'pending') {
      assert.match(decision, stageId);
    }
    return decision;
  }
  assert.equal(decision, undefined);
  return 'pending';
}

export async function published(
  request: Request,
  product: Product,
  expected?: string,
  requireAlpha = false,
  read = fetch
) {
  const name = '@ts7-lit-analyzer/' + product;
  const url = 'https://registry.npmjs.org/';
  const response = await read(url + name.replace('/', '%2f'), {
    redirect: 'error',
  });
  if (response.status === 404) {
    return false;
  }
  assert.ok(response.ok);
  const manifest = await response.json();
  assert.equal(manifest.name, name);
  const version = manifest.versions[request.version];
  if (!version) {
    return false;
  }
  assert.equal(version.name, name);
  assert.equal(version.version, request.version);
  if (requireAlpha) {
    assert.equal(manifest['dist-tags'].alpha, request.version);
  }
  if (expected) {
    const archive =
      url + name + '/-/' + product + '-' + request.version + '.tgz';
    assert.equal(version.dist.tarball, archive);
    const bytes = await read(archive, {redirect: 'error'});
    assert.ok(bytes.ok);
    assert.equal(
      digest(Buffer.from(await bytes.arrayBuffer())),
      expected,
      'Different npm bytes for ' + name
    );
  }
  return true;
}
