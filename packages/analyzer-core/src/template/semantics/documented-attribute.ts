import type {Checker, Type} from 'typescript/async';
import type {WebComponentRecord} from '@ts7-lit-analyzer/cem-analyzer';
import {readProgramSource} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {
  getJSDocTags,
  isClassDeclaration,
  isClassExpression,
  isTypeAliasDeclaration,
  isParenthesizedTypeNode,
  isUnionTypeNode,
  isLiteralTypeNode,
  isStringLiteral,
  SyntaxKind,
  TokenFlags,
  type Node,
} from 'typescript/ast';
import {join, dirname} from 'node:path';
import {settleAll, type BindingContext} from '../binding-context.js';
import {nodeAt} from './nodes.js';
import type {AttributeTarget} from './targets.js';

function contract(owner: Node, component: WebComponentRecord, name: string) {
  const matches = component.documentationEvidence?.filter(
    (item) =>
      item.kind === 'jsdoc' &&
      item.name === name &&
      (item.tagName === 'attr' || item.tagName === 'attribute')
  );
  if (matches?.length !== 1) {
    return;
  }

  const [entry] = matches;
  const source = owner.getSourceFile();
  if (
    !entry.identifierRange ||
    entry.memberName ||
    entry.inheritanceDepth ||
    entry.fileName !== source.fileName
  ) {
    return;
  }

  const tag = getJSDocTags(owner).find(
    (item) =>
      item.getStart() === entry.range.start && item.end === entry.range.end
  );
  if (!tag) {
    return;
  }

  const prefix = source.text
    .slice(tag.tagName.end, entry.identifierRange.start)
    .replace(/\r?\n\s*\*/g, '\n')
    .trim();
  return /^\{([\s\S]+)\}\s*\[?$/.exec(prefix)?.[1].trim();
}

async function parseContract(
  checks: BindingContext,
  file: string,
  text: string
) {
  if (!checks.parse) {
    return;
  }

  const prefix = 'type Input = ';
  const lease = await checks.parse(
    join(dirname(file), 'attribute-input.ts'),
    prefix + text + ';'
  );
  try {
    checks.assertCurrent();
    const [alias, ...rest] = lease.sourceFile.statements;
    if (
      !alias ||
      rest.length ||
      !isTypeAliasDeclaration(alias) ||
      alias.type.getText() !== text
    ) {
      return;
    }

    let {type} = alias;
    while (isParenthesizedTypeNode(type)) {
      if (
        type.getText().slice(1, -1).trim() !== type.type.getText() ||
        !type.getText().endsWith(')')
      ) {
        return;
      }

      type = type.type;
    }

    if (type.kind === SyntaxKind.BooleanKeyword) {
      return 'boolean';
    }

    if (type.kind === SyntaxKind.StringKeyword) {
      return 'string';
    }

    const parts = isUnionTypeNode(type) ? type.types : [type];
    let end = type.getStart();
    const values = new Set<string>();
    for (const part of parts) {
      // The parser can recover a union even after skipping invalid input.
      const separator = lease.sourceFile.text
        .slice(end, part.getStart())
        .trim();
      if (
        (separator !== '|' && (values.size > 0 || separator !== '')) ||
        !isLiteralTypeNode(part) ||
        !isStringLiteral(part.literal) ||
        part.literal.tokenFlags &
          (TokenFlags.Unterminated | TokenFlags.IsInvalid)
      ) {
        return;
      }

      values.add(part.literal.text);
      end = part.end;
    }

    if (values.size && end === type.end) {
      return [...values];
    }
    return undefined;
  } finally {
    await lease.dispose();
  }
}

export async function documentedAttribute(
  checks: BindingContext,
  component: WebComponentRecord,
  target: AttributeTarget,
  name: string
): Promise<AttributeTarget> {
  const {fileName, range} = component.declarationEvidence;
  const file = await readProgramSource(checks.program, fileName);
  const owner = file?.forEachChild((child) => nodeAt(child, range));
  if (!owner || !(isClassDeclaration(owner) || isClassExpression(owner))) {
    return target;
  }

  const raw = contract(owner, component, name);
  const parsed = raw && (await parseContract(checks, fileName, raw));
  if (!parsed) {
    return target;
  }

  const {checker} = checks;
  if (parsed === 'boolean') {
    return {
      ...target,
      conversion: 'Boolean',
      type: await checker.getBooleanType(),
    };
  }

  const options =
    parsed === 'string'
      ? [await checker.getStringType()]
      : await settleAll(
          parsed.map((value) => checker.getStringLiteralType(value))
        );
  return {
    ...target,
    conversion: 'String',
    documentedText: new DocumentedText(checker, options),
  };
}

interface Comparison {
  source: Type;
  assignable: boolean;
}

/** One verified target in a single document and checker lease. */
export class DocumentedText {
  readonly options: readonly Type[];
  private readonly checker: Checker;
  private readonly comparisons = new Map<
    number | string,
    Promise<Comparison>
  >();

  constructor(checker: Checker, options: readonly Type[]) {
    this.checker = checker;
    this.options = options;
  }

  compare(input: Type | string) {
    const key = typeof input === 'string' ? input : input.id;
    let pending = this.comparisons.get(key);
    if (!pending) {
      pending = this.check(input);
      this.comparisons.set(key, pending);
    }

    return pending;
  }

  private async check(input: Type | string) {
    const source =
      typeof input === 'string'
        ? await this.checker.getStringLiteralType(input)
        : input;
    for (const option of this.options) {
      if (await this.checker.isTypeAssignableTo(source, option)) {
        return {source, assignable: true};
      }
    }

    return {source, assignable: false};
  }
}
