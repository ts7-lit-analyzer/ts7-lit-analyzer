import type {Checker, Program, Type} from 'typescript/async';
import type {Node} from 'typescript/ast';

import type {
  ProjectIdentity,
  SemanticReference,
  SourceRange,
} from './contracts.js';
import {SemanticHandleStore} from './handles.js';

export interface SnapshotSemanticsOptions {
  program: Program;
  project: ProjectIdentity;
  snapshotId: string;
}

function readSource(owner: Program, path: string) {
  return owner.getSourceFile(path);
}

/** One checker context per final snapshot, shared by collection and queries. */
export class SnapshotSemantics {
  readonly program: Program;
  readonly checker: Checker;
  readonly project: ProjectIdentity;
  readonly snapshotId: string;
  readonly handles: SemanticHandleStore;
  private readonly defaultTypeText = new WeakMap<Type, string>();
  private readonly nodesByRange = new Map<string, Map<string, Node>>();
  private readonly fullyIndexedFiles = new Set<string>();

  private readonly readSource: typeof readSource;
  constructor(
    {program, project, snapshotId}: SnapshotSemanticsOptions,
    reader = readSource
  ) {
    this.readSource = reader;
    this.program = program;
    this.checker = program.getProject().checker;
    this.project = project;
    this.snapshotId = snapshotId;
    this.handles = new SemanticHandleStore(project, snapshotId);
  }

  async getTypeAtPosition(
    fileName: string,
    position: number
  ): Promise<SemanticReference | undefined> {
    const sourceFile = await this.readSource(this.program, fileName);
    const node = sourceFile
      ? findDeepestNodeAtPosition(sourceFile, position)
      : undefined;
    return node && this.expressionReference(node);
  }

  async getTypeAtRange(
    fileName: string,
    range: SourceRange
  ): Promise<SemanticReference | undefined> {
    const node = await this.expressionNode(fileName, range);
    return node && this.expressionReference(node);
  }

  async expressionReference(
    node: Node,
    checkLease?: () => void
  ): Promise<SemanticReference | undefined> {
    const type = await this.checker.getTypeAtLocation(node);
    checkLease?.();
    return type && !type.isErrorType()
      ? this.handles.storeSnapshotType(type)
      : undefined;
  }

  async expressionNode(
    fileName: string,
    range: SourceRange
  ): Promise<Node | undefined> {
    const key = `${range.start}:${range.end}`;
    const registered = this.nodesByRange.get(fileName)?.get(key);
    if (registered || this.fullyIndexedFiles.has(fileName)) return registered;
    const sourceFile = await this.readSource(this.program, fileName);
    return sourceFile ? this.nodeAtRange(sourceFile, range) : undefined;
  }

  registerNodeAtRange(fileName: string, range: SourceRange, node: Node): void {
    let nodes = this.nodesByRange.get(fileName);
    if (!nodes) {
      nodes = new Map();
      this.nodesByRange.set(fileName, nodes);
    }
    nodes.set(`${range.start}:${range.end}`, node);
  }

  private nodeAtRange(sourceFile: Node, range: SourceRange): Node | undefined {
    const fileName = sourceFile.getSourceFile().fileName;
    const key = `${range.start}:${range.end}`;
    let nodes = this.nodesByRange.get(fileName);
    const registered = nodes?.get(key);
    if (registered) {
      return registered;
    }

    if (!this.fullyIndexedFiles.has(fileName)) {
      nodes ??= new Map();
      function visit(node: Node): void {
        // Child visits replace same-range parents so lookups retain the deepest node.
        nodes!.set(`${node.getStart()}:${node.end}`, node);
        node.forEachChild(visit);
      }
      visit(sourceFile);
      this.nodesByRange.set(fileName, nodes);
      this.fullyIndexedFiles.add(fileName);
    }
    return nodes?.get(key);
  }

  async isAssignable(
    source: SemanticReference,
    target: SemanticReference
  ): Promise<boolean> {
    const sourceType = await this.handles.resolveOperationHandle(
      source,
      'type'
    );
    const targetType = await this.handles.resolveOperationHandle(
      target,
      'type'
    );
    return this.checker.isTypeAssignableTo(sourceType, targetType);
  }

  async resolveType(reference: SemanticReference): Promise<Type> {
    return this.handles.resolveOperationHandle(reference, 'type');
  }

  async getTypeText(reference: SemanticReference): Promise<string> {
    const type = await this.handles.resolveOperationHandle(reference, 'type');
    const cached = this.defaultTypeText.get(type);
    if (cached !== undefined) return cached;

    const text = await this.checker.typeToString(type);
    this.defaultTypeText.set(type, text);
    return text;
  }
}

/** A position selects the deepest node, unlike an exact expression range. */
export function findDeepestNodeAtPosition(
  node: Node,
  position: number
): Node | undefined {
  if (position < node.getStart() || position >= node.end) return undefined;
  let result = node;
  node.forEachChild((child) => {
    const nested = findDeepestNodeAtPosition(child, position);
    if (nested) result = nested;
  });
  return result;
}
