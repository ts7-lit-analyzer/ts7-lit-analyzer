import type {DiscoveryOperationOptions} from '@ts7-lit-analyzer/cem-analyzer';
import {
  readProgramSource,
  type SnapshotAccess,
} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {SymbolFlags, type Type} from 'typescript/async';
import {
  getTokenAtPosition,
  isBinaryExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  SyntaxKind,
  type Node,
  type SourceFile,
} from 'typescript/ast';
import type {AnalyzerDiagnostic, SourceRange} from '../../contracts.js';
import {settleAll} from '../binding-context.js';
import {
  checkedSource,
  contextualTarget,
  declaredWrite,
  enclosingTag,
  exact,
  fixedHtml,
  freshLiteral,
} from './contextual-target.js';
import type {Part} from './parts.js';
import type {Targets} from './targets.js';

interface Site {
  diagnostic: AnalyzerDiagnostic;
  range: SourceRange;
  name: string;
  receiver: string;
  owner: DeclarationSite;
  member: DeclarationSite;
}

interface DeclarationSite extends SourceRange {
  fileName: string;
  text: string;
}

interface Assignment extends SourceRange {
  site: Site;
  property: number;
  right: number;
}

interface Projection {
  text: string;
  assignments: Assignment[];
}

function span(node: Node) {
  return {start: node.getStart(), end: node.end};
}

function project(source: string, sites: Site[]): Projection {
  sites.sort((a, b) => a.range.start - b.range.start);
  const assignments: Assignment[] = [];
  let text = '';
  let cursor = 0;
  let previousEnd = 0;
  for (const [index, site] of sites.entries()) {
    const {range, name, receiver} = site;
    const overlaps =
      range.start < previousEnd || sites[index + 1]?.range.start < range.end;
    previousEnd = Math.max(previousEnd, range.end);
    if (!overlaps) {
      text += source.slice(cursor, range.start);
      const start = text.length;
      text += '((null! as ' + receiver + ').';
      const property = text.length;
      text += name + ' = (';
      const right = text.length;
      text += source.slice(range.start, range.end) + '))';
      assignments.push({site, start, property, right, end: text.length});
      cursor = range.end;
    }
  }

  return {text: text + source.slice(cursor), assignments};
}

function mapped(offset: number, projection?: Projection) {
  const preceding = projection?.assignments.findLast(
    ({site}) => site.range.end <= offset
  );
  return preceding ? preceding.end + offset - preceding.site.range.end : offset;
}

function declarationSite(node: Node): DeclarationSite {
  const {fileName, text} = node.getSourceFile();
  return {fileName, text, ...span(node)};
}

function matches(
  node: Node,
  range: DeclarationSite,
  files: ReadonlyMap<string, Projection>
) {
  const file = node.getSourceFile();
  const projection = files.get(range.fileName);
  return (
    file.fileName === range.fileName &&
    file.text === (projection?.text ?? range.text) &&
    node.getStart() === mapped(range.start, projection) &&
    node.end === mapped(range.end, projection)
  );
}

function assignmentAt(
  file: SourceFile,
  {site, start, end, property, right}: Assignment
) {
  const token = getTokenAtPosition(file, property);
  const left = token.parent;
  const assignment = left.parent;
  if (
    !isPropertyAccessExpression(left) ||
    left.name !== token ||
    token.getStart() !== property ||
    token.getText() !== site.name ||
    !isBinaryExpression(assignment) ||
    assignment.left !== left ||
    assignment.operatorToken.kind !== SyntaxKind.EqualsToken ||
    assignment.getStart() !== start + 1 ||
    assignment.end !== end - 1 ||
    !isParenthesizedExpression(assignment.right) ||
    assignment.right.expression.getStart() !== right ||
    assignment.right.expression.end !==
      right + site.range.end - site.range.start
  ) {
    return;
  }

  return {site, left, right: assignment.right};
}

async function checkFile(
  {checker, program}: Pick<SnapshotAccess, 'checker' | 'program'>,
  fileName: string,
  projection: Projection,
  files: ReadonlyMap<string, Projection>
) {
  const file = await readProgramSource(program, fileName);
  if (
    !file ||
    file.fileName !== fileName ||
    file.text !== projection.text ||
    !checkedSource(file) ||
    program.getCompilerOptions().noCheck
  ) {
    throw new Error('Expected the projected TypeScript source in the layer.');
  }

  if ((await program.getSyntacticDiagnostics(fileName)).length) {
    return [];
  }

  const diagnostics = await program.getSemanticDiagnostics(fileName);
  const nodes = projection.assignments.flatMap((assignment) => {
    const node = assignmentAt(file, assignment);
    if (
      !node ||
      diagnostics.some(
        ({pos, end}) => pos < assignment.end && end >= assignment.start
      )
    ) {
      return [];
    }

    return [node];
  });

  if (!nodes.length) {
    return [];
  }

  const symbols = await checker.getSymbolAtLocation(
    nodes.map(({left}) => left.name)
  );
  const types = await checker.getTypeAtLocation(
    nodes.flatMap(({left, right}) => [left.expression, left, right])
  );
  const declarations = new Map<string, ReturnType<typeof declaredWrite>>();
  return settleAll(
    nodes.map(async ({site}, index) => {
      const property = symbols[index];
      const instance = types[3 * index];
      const target = types[3 * index + 1];
      const source = types[3 * index + 2];
      if (
        !property ||
        !instance ||
        !target ||
        !source ||
        instance.isErrorType() ||
        target.isErrorType() ||
        source.isErrorType()
      ) {
        return;
      }

      const key = `${instance.id}:${property.id}:${target.id}`;
      let pending = declarations.get(key);
      if (!pending) {
        pending = declaredWrite(checker, instance, property, target);
        declarations.set(key, pending);
      }

      const write = await pending;
      if (
        !write ||
        !matches(write.declaration, site.owner, files) ||
        !matches(write.member, site.member, files)
      ) {
        return;
      }

      return (await checker.isTypeAssignableTo(source, target))
        ? site.diagnostic
        : undefined;
    })
  );
}

/** Request-local candidates. No checker objects survive the containing read. */
export class ContextualWrites {
  private readonly candidates = new Map<SourceFile, Site[]>();
  private readonly tags = new Map<Node, Promise<boolean>>();
  private readonly targets = new Map<
    string,
    ReturnType<typeof contextualTarget>
  >();

  async consider(
    targets: Targets,
    part: Part,
    target: Type,
    diagnostic: AnalyzerDiagnostic
  ) {
    const {binding, name, tag, document} = part;
    if (
      binding.namespace ||
      binding.shape !== 'expression-only' ||
      binding.expressionRanges.length !== 1 ||
      !/^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u.test(name)
    ) {
      return;
    }

    const {checks} = targets.context;
    const [range] = binding.expressionRanges;
    const node = await checks.expressionNode(range);
    if (!node || !freshLiteral(node) || !exact(node, range)) {
      return;
    }

    const file = node.getSourceFile();
    const template = enclosingTag(node, document.templateRange);
    if (
      !template ||
      file.fileName !== document.fileName ||
      checks.program.getCompilerOptions().noCheck ||
      (!this.candidates.has(file) && !checkedSource(file))
    ) {
      return;
    }

    let sites = this.candidates.get(file);
    if (!sites) {
      sites = [];
      this.candidates.set(file, sites);
    }

    let fixed = this.tags.get(template);
    if (!fixed) {
      fixed = fixedHtml(checks, template);
      this.tags.set(template, fixed);
    }

    if (!(await fixed)) {
      return;
    }

    const key = JSON.stringify([tag, name, target.id]);
    let pending = this.targets.get(key);
    if (!pending) {
      pending = contextualTarget(targets, tag, name, target);
      this.targets.set(key, pending);
    }

    const write = await pending;
    if (!write) {
      return;
    }

    const owner = write.declaration.getSourceFile();
    if (write.local) {
      if (owner.fileName !== file.fileName) {
        return;
      }

      const local = await checks.checker.resolveName(
        write.receiver,
        SymbolFlags.Type,
        node
      );
      if (
        !local ||
        (await checks.checker.getDeclaredTypeOfSymbol(local)).id !==
          write.local.id
      ) {
        return;
      }
    }

    sites.push({
      diagnostic,
      range,
      name,
      receiver: write.receiver,
      owner: declarationSite(write.declaration),
      member: declarationSite(write.member),
    });
  }

  async check(
    access: SnapshotAccess,
    validate: () => void,
    options?: DiscoveryOperationOptions
  ) {
    const accepted = new Set<AnalyzerDiagnostic>();
    const files = new Map<string, Projection>();
    for (const [source, sites] of this.candidates) {
      if (!sites.length) {
        continue;
      }

      const projection = project(source.text, sites);
      if (projection.assignments.length) {
        files.set(source.fileName, projection);
      }
    }

    if (files.size) {
      const inputs = Object.fromEntries(
        [...files].map(([name, file]) => [name, file.text])
      );
      try {
        await access.readLayer(
          inputs,
          async (layer) => {
            for (const [name, file] of files) {
              validate();
              for (const diagnostic of await checkFile(
                layer,
                name,
                file,
                files
              )) {
                if (diagnostic) {
                  accepted.add(diagnostic);
                }
              }
            }

            validate();
          },
          options
        );
      } catch {
        // A failed private check cannot override the ordinary comparison.
        validate();
        accepted.clear();
      }
    }

    return accepted;
  }
}
