import type {SourceParser} from '../project-context.js';
import type {
  DependencyTags,
  DependencyCatalog,
} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {settleAll} from '../settle-all.js';
import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {resolve} from 'node:path';
import type {Type} from 'typescript/async';
import type {SnapshotAccess} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import type {
  DiscoveryOperationOptions,
  SemanticReference,
  SourceRange,
} from '@ts7-lit-analyzer/cem-analyzer';

export {settleAll} from '../settle-all.js';

export type ExpressionTypes = Map<string, Promise<Type | undefined>>;

/** One file in one captured program. Native types never enter document history. */
export class BindingContext {
  readonly parse: SourceParser | undefined;
  private readonly access: SnapshotAccess;
  private readonly fileName: string;
  private readonly options: DiscoveryOperationOptions | undefined;
  private readonly expressions: ExpressionTypes;
  private file?: ReturnType<SnapshotAccess['program']['getSourceFile']>;
  private readonly nodes = new Map<
    string,
    ReturnType<SnapshotAccess['expressionNode']>
  >();

  constructor(
    access: SnapshotAccess,
    directory: string,
    fileName: string,
    options?: DiscoveryOperationOptions,
    expressions?: ExpressionTypes,
    parse?: SourceParser,
    dependencies?: DependencyTags
  ) {
    this.parse = parse;
    this.index = dependencies;
    this.access = access;
    this.fileName = resolve(directory, fileName);
    this.options = options;
    this.expressions = expressions ?? new Map();
  }

  /** Static HTML can resolve values before enrichment. Retain only those
   * lookups for the same file's rule pass under the current lease. */
  preparedExpressions(): ExpressionTypes | undefined {
    return this.expressions.size ? this.expressions : undefined;
  }

  private readonly index: DependencyTags | undefined;
  private catalog?: Promise<DependencyCatalog>;
  dependencyLimits: DependencyCatalog['limits'] | undefined;
  dependencyGuard: (() => boolean) | undefined;
  async dependencies() {
    if (!this.index) return;
    const catalog = await (this.catalog ??= this.index.forFile(
      this.program,
      this.fileName,
      this.options?.signal
    ));
    this.assertCurrent();
    const index = this.index;
    this.dependencyLimits = catalog.limits;
    this.dependencyGuard = () => index.valid(catalog);
    return catalog;
  }
  async dependencyRoute(tag: string) {
    const catalog = await this.dependencies();
    if (!catalog || !this.index) return;
    const route = await this.index.resolve(
      this.program,
      this.fileName,
      catalog,
      tag
    );
    this.assertCurrent();
    return route;
  }

  validRegistration(catalog: DependencyCatalog) {
    this.assertCurrent();
    return this.index?.validRoute(catalog);
  }

  async localImport(
    specifier: string,
    target: string,
    declaration: string,
    catalog: DependencyCatalog
  ) {
    const result = await this.index?.localImport(
      this.program,
      this.fileName,
      specifier,
      target,
      declaration,
      catalog
    );
    this.assertCurrent();
    return result;
  }

  get program() {
    this.assertCurrent();
    return this.access.program;
  }

  resolvedPackageNames(fileName: string) {
    this.assertCurrent();
    return this.access.resolvedPackageNames(fileName);
  }

  get hasInstalledFactories() {
    this.assertCurrent();
    return this.access.hasInstalledFactories;
  }

  installedFactory(
    entry: string,
    specifier: string,
    name: string
  ): ReturnType<SnapshotAccess['installedFactory']> {
    this.assertCurrent();
    return this.access.installedFactory(entry, specifier, name);
  }

  source() {
    this.assertCurrent();
    return (this.file ??= readProgramSource(this.program, this.fileName));
  }

  get checker() {
    this.assertCurrent();
    return this.access.checker;
  }

  assertCurrent(): void {
    this.options?.signal?.throwIfAborted();
    this.access.assertCurrent();
  }

  expression(range: SourceRange): Promise<Type | undefined> {
    this.assertCurrent();
    const key = `${range.start}:${range.end}`;
    let pending = this.expressions.get(key);
    if (!pending) {
      pending = this.lookup(range);
      this.expressions.set(key, pending);
    }

    return pending;
  }

  expressionNode(range: SourceRange) {
    this.assertCurrent();
    const key = `${range.start}:${range.end}`;
    let pending = this.nodes.get(key);
    if (!pending) {
      pending = this.access.expressionNode(this.fileName, range);
      this.nodes.set(key, pending);
    }
    return pending;
  }

  private async lookup(range: SourceRange): Promise<Type | undefined> {
    const node = await this.expressionNode(range);
    if (!node) return undefined;
    const type = await this.checker.getTypeAtLocation(node);
    return type && !type.isErrorType() ? type : undefined;
  }

  async dispatchType(
    fileName: string,
    range: SourceRange
  ): Promise<Type | undefined> {
    this.assertCurrent();
    const node = await this.access.expressionNode(fileName, range);
    if (!node) {
      return undefined;
    }

    return this.checker.getTypeAtLocation(node);
  }

  async member(reference: SemanticReference): Promise<Type> {
    this.assertCurrent();
    return this.access.resolveType(reference);
  }

  async describe(source: Type, target: Type): Promise<[string, string]> {
    const checker = this.checker;
    const [from, to] = await settleAll([
      checker.typeToString(source),
      checker.typeToString(target),
    ]);
    return [from, to];
  }
}
