import {literalKey} from './bundled-class.js';
import {callsOf, preservesLocalBase, stableFactory} from './local-mixin.js';
import {
  concreteDecorators,
  importedDecorators,
  type ImportedSubclass,
} from './imported-subclasses.js';
import type {Checker, Program} from 'typescript/async';
import {
  isIdentifier,
  isTypeReferenceNode,
  isPropertyDeclaration,
  isPrivateIdentifier,
  isMethodDeclaration,
  isGetAccessorDeclaration,
  isSetAccessorDeclaration,
  isConstructorDeclaration,
  isTypeQueryNode,
  isFunctionDeclaration,
  isVariableStatement,
  isExportDeclaration,
  isNamedExports,
  SyntaxKind,
  type IntersectionTypeNode,
  type Node,
} from 'typescript/ast';
import {getImplementationFileName} from '../graph/module-graph.js';
import {
  declarationEvidence,
  getInstanceType,
  isStatic,
  type ClassLikeDeclaration,
  type MutableFragment,
} from '../strategies/abstract.js';
import {
  heritage,
  factorySurface,
  forwardsSurface,
  publicField,
  surface,
  returnedClass,
  factoryBody,
  type Contribution,
} from './returned-class.js';
import type {mixinExports} from './mixin.js';
import {relativeModules, type ModuleSyntax} from './syntax.js';

function localFactory(info: ModuleSyntax, name: string) {
  const values: Node[] = [];
  const bindings: string[] = [];
  const locals = new Map<string, Node>();
  for (const statement of info.file.statements) {
    if (
      isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      !statement.moduleSpecifier &&
      statement.exportClause &&
      isNamedExports(statement.exportClause)
    ) {
      for (const entry of statement.exportClause.elements) {
        if (!entry.isTypeOnly && entry.name.text === name) {
          bindings.push((entry.propertyName ?? entry.name).text);
        }
      }
    }
    const items = isFunctionDeclaration(statement)
      ? [statement]
      : isVariableStatement(statement)
        ? statement.declarationList.declarations
        : [];
    for (const item of items) {
      if (item.name && isIdentifier(item.name)) {
        locals.set(item.name.text, item);
        if (
          item.name.text === name &&
          statement
            .getModifiers()
            ?.some((m) => m.kind === SyntaxKind.ExportKeyword) &&
          !statement
            .getModifiers()
            ?.some((m) => m.kind === SyntaxKind.DefaultKeyword)
        ) {
          bindings.push(name);
        }
      }
    }
  }
  for (const key of bindings) {
    const value = locals.get(key);
    if (value && !info.unsafe.has(key)) {
      values.push(value);
    }
  }
  if (bindings.length === 1 && values.length === 1 && !info.unsafe.has(name)) {
    return factoryBody(values[0]);
  }
  return undefined;
}

interface Plan {
  writer: string;
  file: string;
  calls: number[];
  fields: Map<string, Contribution['field']>;
}

/** Pair each receiver's emitted constructor with the exported factory before
 * exposing its local calls to the existing isolated decorator analysis. */
export async function installedFields(
  checker: Checker,
  program: Program,
  intersection: IntersectionTypeNode,
  cls: ClassLikeDeclaration,
  klass: ClassLikeDeclaration,
  checkerSources: Set<string>,
  declaration: ModuleSyntax,
  runtime: ModuleSyntax,
  signatureFor: ReturnType<typeof mixinExports>,
  load: (from: string) => Promise<{path?: string; info?: ModuleSyntax}>
) {
  const chain = callsOf(heritage(cls));
  const parent = intersection.types.find(isTypeQueryNode);
  if (
    !chain ||
    !parent ||
    !isIdentifier(parent.exprName) ||
    runtime.unsafe.has(chain.base.text)
  ) {
    return;
  }
  const expected = declaration.imports.get(parent.exprName.text);
  const actual = runtime.imports.get(chain.base.text);
  if (
    !expected ||
    !actual ||
    actual.typeOnly ||
    (expected.from !== actual.from &&
      (!expected.from.startsWith('.') ||
        !actual.from.startsWith('.') ||
        (chain.calls.length === 1 &&
          relativeModules(runtime).has(expected.from)))) ||
    expected.name !== actual.name
  ) {
    return;
  }
  const added = intersection.types.filter((t) => t !== parent);
  if (added.length !== chain.calls.length) {
    return;
  }

  if (
    chain.calls.length > 1 &&
    chain.calls.every(
      (call) =>
        isIdentifier(call.expression) &&
        !runtime.imports.has(call.expression.text)
    )
  ) {
    if (
      declaration.unsafe.has(parent.exprName.text) ||
      expected.from !== actual.from
    )
      return;
    const helpers = [];
    for (const call of chain.calls) {
      if (
        !isIdentifier(call.expression) ||
        runtime.unsafe.has(call.expression.text)
      )
        return;
      helpers.push(call.expression);
    }
    const additions = [];
    for (const type of added) {
      if (!isTypeReferenceNode(type) || type.typeArguments?.length !== 1)
        return;
      additions.push(type.typeArguments[0]);
    }
    checkerSources.add(declaration.file.fileName);
    const own = new Set<string>();
    for (const member of klass.members) {
      if (isConstructorDeclaration(member)) continue;
      if (
        isPropertyDeclaration(member) ||
        isMethodDeclaration(member) ||
        isGetAccessorDeclaration(member) ||
        isSetAccessorDeclaration(member)
      ) {
        if (isStatic(member) || isPrivateIdentifier(member.name)) continue;
        const name = literalKey(member.name);
        if (name === undefined) return;
        own.add(name);
      } else return;
    }
    if (
      !(await preservesLocalBase(
        checker,
        intersection,
        additions,
        helpers,
        chain.base.text,
        own
      ))
    )
      return;
    const ownDecorators = await concreteDecorators(
      await getInstanceType(checker, klass),
      klass
    );
    if (!ownDecorators) return;
    return {base: chain.base.text, plans: [], ownDecorators};
  }

  const base = await checker.getTypeFromTypeNode(parent);
  const subclasses: ImportedSubclass[] = [];
  // A flattened route needs the complete subclass proof even at depth one.
  const directHelper =
    chain.calls.length === 1 && expected.from === actual.from;
  const plans: Plan[] = [];
  let direct = true;
  for (const call of chain.calls) {
    if (
      !isIdentifier(call.expression) ||
      runtime.unsafe.has(call.expression.text)
    ) {
      return;
    }
    const helper = runtime.imports.get(call.expression.text);
    if (!helper || helper.typeOnly || !helper.from.startsWith('.')) {
      return;
    }

    const signature = await signatureFor(
      declaration.file.fileName,
      helper.from,
      helper.name,
      true
    );
    if (!signature) {
      return;
    }

    const file = signature.getSourceFile().fileName;
    const checked = directHelper
      ? await factorySurface(checker, signature, base)
      : undefined;
    if (directHelper && !checked) return;
    const impl = await load(helper.from);
    if (
      !impl.info ||
      !impl.path ||
      impl.path !== getImplementationFileName(file)
    ) {
      // Single-factory overrides have independent ownership evidence.
      if (directHelper) return {base: chain.base.text, plans: []};
      if (
        impl.path !== getImplementationFileName(file) ||
        expected.from !== actual.from
      )
        return;
      subclasses.push({signature});
      continue;
    }
    const fn = localFactory(impl.info, helper.name);
    const body = fn && returnedClass(fn, true);
    if (!body) {
      return;
    }
    if (!directHelper) {
      if (!stableFactory(runtime.file, call.expression.text)) return;
      subclasses.push({signature, owner: body.owner, decorated: body.names});
      if (!body.calls.length) {
        if (body.forwarded) return;
        continue;
      }
    }
    if (expected.from !== actual.from) return;
    const instance =
      checked ?? (await factorySurface(checker, signature, base));
    if (!instance) return;
    if (body.forwarded) {
      direct = false;
      const helper = body.forwarded.expression;
      if (!isIdentifier(helper)) return;
      const imported = impl.info.imports.get(helper.text);
      if (
        !imported ||
        imported.typeOnly ||
        impl.info.unsafe.has(helper.text) ||
        !(await forwardsSurface(
          checker,
          base,
          instance,
          await signatureFor(file, imported.from, imported.name, true)
        ))
      ) {
        return;
      }
    }
    const fields = new Map<string, Contribution['field']>();
    for (const name of body.names) {
      const field = await publicField(instance, name, file);
      if (!field) {
        continue;
      }

      let matches = 0;
      for (const part of added) {
        const input = await surface(checker, part);
        const candidate = input && (await publicField(input, name, file));
        if (candidate?.id === field.id && candidate.start === field.start) {
          matches++;
        }
      }
      if (matches === 1) {
        fields.set(name, field);
      }
    }
    if (!fields.size) {
      return;
    }
    plans.push({
      writer: declarationEvidence(body.owner, true).id,
      fields,
      file: impl.path,
      calls: body.calls.map((c) => c.getStart()),
    });
  }
  if (subclasses.length > plans.length) {
    const missing = subclasses.some((n) => !n.owner);
    if (
      (!missing && (plans.length || !expected.from.startsWith('.'))) ||
      declaration.unsafe.has(parent.exprName.text) ||
      !stableFactory(runtime.file, chain.base.text)
    )
      return;
    const proof = await importedDecorators(
      checker,
      program,
      klass,
      cls,
      base,
      chain.base.text,
      intersection,
      subclasses
    );
    if (!proof) return;
    return {base: chain.base.text, plans: [], ...proof};
  }
  return {base: chain.base.text, plans, direct};
}

export class InstalledFields {
  readonly calls = new Map<string, Set<number>>();
  private readonly receivers = new Map<string, Plan[]>();

  add(id: string, plans: Plan[]) {
    this.receivers.set(id, plans);
    for (const plan of plans) {
      const calls = this.calls.get(plan.file) ?? new Set();
      for (const start of plan.calls) {
        calls.add(start);
      }
      this.calls.set(plan.file, calls);
    }
  }

  contributions(
    id: string,
    facts: Map<string, MutableFragment>,
    rejected: Set<string>,
    incomplete: Set<string>
  ) {
    const result: Contribution[] = [];
    for (const {writer, fields} of this.receivers.get(id) ?? []) {
      if (rejected.has(writer) || incomplete.has(writer)) {
        continue;
      }
      const writes = facts.get(writer)?.configurationWrites;
      if (!writes) continue;
      // Strategies emit decorator writes in application order.
      const effective = new Map<string, Contribution['configuration']>();
      for (const write of writes) {
        if (write.kind === 'member') {
          effective.set(write.configuration.memberName, write.configuration);
        }
      }
      for (const config of effective.values()) {
        const field = fields.get(config.memberName);
        if (field && config.origin === 'compiled-decorator') {
          result.push({field, configuration: {...config, owner: writer}});
        }
      }
    }
    return result;
  }
}
