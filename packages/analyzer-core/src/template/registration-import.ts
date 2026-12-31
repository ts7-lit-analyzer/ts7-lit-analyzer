import {createHash, randomUUID} from 'node:crypto';
import {dirname, relative, sep} from 'node:path';
import {
  isDecorator,
  isClassDeclaration,
  isCallExpression,
  isSourceFile,
  isExpressionStatement,
  isImportDeclaration,
  isStringLiteral,
  type SourceFile,
} from 'typescript/ast';
import {
  readProgramSource,
  type DependencyCatalog,
  type DependencyChoice,
} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {SourceRange} from '../contracts.js';
import {nodeAt} from './semantics/nodes.js';
import {validTag} from './semantics/declarations.js';
import {reachability} from './semantics/reachability.js';
import type {Targets} from './semantics/targets.js';

export interface RegistrationImport {
  identity: string;
  inferred?: boolean;
  edit?: {range: SourceRange; newText: string};
}

// A new program after typing can still share the same verified package inputs.
const identities = new WeakMap<object, string>();
function identity(key: object) {
  let id = identities.get(key);
  if (!id) {
    id = randomUUID();
    identities.set(key, id);
  }
  return id;
}

export function importCandidate(
  targets: Targets,
  catalog: DependencyCatalog,
  tag: string
) {
  if (!validTag(tag) || targets.conflict(tag)) return;
  const providers = catalog.tags.get(tag);
  const component = targets.component(tag);
  if (providers?.length) {
    if (
      component &&
      !providers.some((p) =>
        component.declarationEvidence.fileName.startsWith(p.root + '/')
      )
    )
      return;
    const inferred = providers.every(
      (p) => p.kind === 'map' || p.kind === 'name'
    );
    if (inferred && !providers.some((p) => p.kind === 'map')) return;
    if (providers.some((p) => p.kind === 'conditional')) return;
    return {identity: identity(providers), inferred};
  }
  if (!component) return;
  const registrations = component.registrations.filter(
    (r) => r.tagName === tag && r.scope === 'global'
  );
  if (!registrations.length) return;
  return {
    identity: createHash('sha256')
      .update(
        JSON.stringify([component.declarationEvidence.fileName, registrations])
      )
      .digest('hex'),
  };
}

export function insertion(file: SourceFile, specifier: string, before: number) {
  if (!specifier || /[\p{Cc}'"\\\u2028\u2029]/u.test(specifier)) return;
  const {text, statements} = file;
  let quote = "'";
  let after = 0;
  let prologue = true;
  for (const statement of statements) {
    if (isImportDeclaration(statement)) {
      prologue = false;
      quote = text[statement.moduleSpecifier.getStart()]!;
      if (quote !== "'" && quote !== '"') return;
    } else if (
      !prologue ||
      !isExpressionStatement(statement) ||
      !isStringLiteral(statement.expression)
    ) {
      break;
    }
    after = statement.end;
  }
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  let offset = after;
  if (after) {
    const tail = text.slice(after);
    const line = /^[ \t]*(?:\/\/[^\r\n]*)?\r?\n/.exec(tail);
    if (line && !/@ts-|ignore|disable-next-line/i.test(line[0]))
      offset += line[0].length;
    else if (!line && text[after - 1] === ';' && /^[ \t]+[^\s/]/.test(tail))
      offset += tail.match(/^[ \t]+/)![0].length;
    else return;
  } else {
    const first = statements[0];
    if (!first) return;
    const header = text.slice(0, first.getStart());
    if (/@ts-|ignore|disable-next-line/i.test(header)) return;
    offset = header.lastIndexOf('\n') + 1;
    if (!offset && text.startsWith('\ufeff')) offset++;
    if (header.slice(offset).trim()) return;
  }
  if (offset >= before) return;
  return {
    range: {start: offset, end: offset},
    newText: 'import ' + quote + specifier + quote + ';' + newline,
  };
}

async function localRoute(
  targets: Targets,
  tag: string,
  file: SourceFile,
  catalog: DependencyCatalog
) {
  const {checks} = targets.context;
  const component = targets.component(tag);
  if (!component || component.declarationEvidence.fileName === file.fileName)
    return;
  let registration: (typeof component.registrations)[number] | undefined;
  for (const site of component.registrations) {
    if (site.tagName !== tag) continue;
    if (site.scope !== 'global') return;
    const source = await readProgramSource(checks.program, site.fileName);
    if (!source || source.isDeclarationFile) continue;
    const node = nodeAt(source, site.range);
    if (!node) return;
    if (isCallExpression(node)) {
      if (
        !isExpressionStatement(node.parent) ||
        !isSourceFile(node.parent.parent) ||
        node.questionDotToken
      )
        return;
    } else if (isDecorator(node)) {
      if (!isClassDeclaration(node.parent) || !isSourceFile(node.parent.parent))
        return;
    } else continue;
    if (
      registration &&
      (registration.fileName !== site.fileName ||
        registration.range.start !== site.range.start ||
        registration.range.end !== site.range.end)
    )
      return;
    registration = site;
  }
  const target = registration?.fileName;
  if (
    !target ||
    target === file.fileName ||
    /\.d\.[cm]?ts$/.test(target) ||
    !/[.](?:m?[tj]s)$/.test(target)
  )
    return;
  const path = relative(dirname(file.fileName), target)
    .split(sep)
    .join('/')
    .replace(/ts$/, 'js');
  const specifier = path.startsWith('../') ? path : './' + path;
  if (
    !(await checks.localImport(
      specifier,
      target,
      component.declarationEvidence.fileName,
      catalog
    ))
  )
    return;
  const source = await readProgramSource(checks.program, target);
  if (!source) return;
  const reverse = await reachability(checks, source, catalog);
  if (reverse.visited.has(file.fileName) || reverse.incomplete) return;
  return {specifier, target};
}

export async function registrationImport(
  targets: Targets,
  tag: string,
  catalog: DependencyCatalog,
  candidate: RegistrationImport
): Promise<DependencyChoice | undefined> {
  const {checks} = targets.context;
  const providers = catalog.tags.get(tag);
  const file = await checks.source();
  if (!file) return;
  if (!providers) {
    const local = await localRoute(targets, tag, file, catalog);
    if (!local) return;
    const graph = await reachability(checks, file, catalog);
    if (
      graph.incomplete ||
      graph.visited.has(local.target) ||
      !checks.validRegistration(catalog)
    )
      return;
    return {
      specifier: local.specifier,
      evidence: 'registration' as const,
      revision: candidate.identity,
      source: local.specifier,
    };
  }
  const source = [...new Set(providers.map((p) => p.provider))]
    .sort()
    .join(', ');
  const route = await checks.dependencyRoute(tag);
  if (!route) return {source, reason: 'unverified'};
  const {visited, incomplete} = await reachability(
    checks,
    file,
    catalog,
    route.evidence === 'map' ? undefined : providers[0]
  );
  const entry = catalog.entries.get(route.specifier);
  const present =
    (entry && visited.has(entry.runtime)) ||
    providers.some((p) => visited.has(p.site));
  if (!entry || incomplete || present || !checks.validRegistration(catalog))
    return {
      source,
      reason: present ? 'reachable' : 'incomplete',
    };
  return {source, ...route};
}
