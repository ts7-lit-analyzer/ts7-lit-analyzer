import {TypeFlags, type Type} from 'typescript/async';
import {
  isClassDeclaration,
  isClassExpression,
  isPropertyDeclaration,
  isGetAccessorDeclaration,
  isSetAccessorDeclaration,
  isDecorator,
  isIdentifier,
  isPropertyAccessExpression,
  isElementAccessExpression,
  isStringLiteralLikeNode,
  isPrivateIdentifier,
  SyntaxKind,
  type Node,
  type SourceFile,
  type CallExpression,
} from 'typescript/ast';
import type {
  MemberConfiguration,
  WebComponentRecord,
} from '@ts7-lit-analyzer/cem-analyzer';
import {
  isGlobalRegistry,
  registrationTag,
  sourceCalls,
} from '@ts7-lit-analyzer/cem-analyzer/embedded';
import {declarationsIn} from './evidence.js';
import {identity, nodeAt} from './nodes.js';
import type {Targets} from './targets.js';

const reserved = new Set(
  'annotation-xml color-profile font-face font-face-src font-face-uri font-face-format font-face-name missing-glyph'.split(
    ' '
  )
);

export function validTag(name: string) {
  return (
    !reserved.has(name) &&
    name.includes('-') &&
    /^[a-z][.0-9_a-z\-\u00b7\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u037d\u037f-\u1fff\u200c-\u200d\u203f-\u2040\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{effff}]*$/u.test(
      name
    )
  );
}

export interface Configuration {
  source: SourceFile;
  record: WebComponentRecord;
  config: MemberConfiguration;
  field: {name: Node; hidden: boolean; accessor: boolean} | undefined;
}

export interface Registration {
  tag: string;
  range: {start: number; end: number};
  global: boolean;
  registrationRange: {start: number; end: number};
}

export function isGlobalTypeRegistration(
  targets: Targets,
  {tag, global, registrationRange}: Registration,
  fileName: string
) {
  if (!global || !/\.[cm]?tsx?$/.test(fileName) || !validTag(tag)) return false;
  // A different call for the same tag may have an unresolved constructor.
  return targets
    .component(tag)
    ?.registrations.some(
      (entry) =>
        entry.scope === 'global' &&
        entry.tagName === tag &&
        entry.fileName === fileName &&
        entry.range.start === registrationRange.start &&
        entry.range.end === registrationRange.end
    );
}

// A lazy registration can be checked before member enrichment.
export async function hasLocalTypeParameters(instance: Type) {
  return (
    instance.isClassOrInterface() &&
    (await instance.getLocalTypeParameters()).length > 0
  );
}

export function* configurations(
  targets: Targets,
  source: SourceFile
): Generator<Configuration> {
  const records = declarationsIn(targets.context.view, source.fileName);

  for (const record of records) {
    if (!record.memberConfigurations?.length) continue;
    const declaration = nodeAt(source, record.declarationEvidence.range);
    if (
      !declaration ||
      (!isClassDeclaration(declaration) && !isClassExpression(declaration))
    )
      continue;
    const fields = Map.groupBy(
      declaration.members
        .filter(
          (item) =>
            isPropertyDeclaration(item) ||
            isGetAccessorDeclaration(item) ||
            isSetAccessorDeclaration(item)
        )
        .filter(
          (item) =>
            !item.modifiers?.some(
              (mod) => mod.kind === SyntaxKind.StaticKeyword
            )
        ),
      (item) =>
        isIdentifier(item.name) ||
        isPrivateIdentifier(item.name) ||
        isStringLiteralLikeNode(item.name)
          ? item.name.text
          : undefined
    );

    for (const config of record.memberConfigurations) {
      if (config.fileName !== source.fileName) continue;
      const candidates = fields.get(config.memberName);
      const field =
        config.origin === 'decorator'
          ? candidates?.find(
              (item) =>
                item.pos <= config.range.start && config.range.end <= item.end
            )
          : (candidates?.find(isGetAccessorDeclaration) ?? candidates?.[0]);
      if (!field?.name) {
        yield {source, record, config, field: undefined};
        continue;
      }

      const privateField =
        isPrivateIdentifier(field.name) ||
        ('modifiers' in field &&
          Array.isArray(field.modifiers) &&
          field.modifiers.some(
            (item) =>
              item.kind === SyntaxKind.PrivateKeyword ||
              item.kind === SyntaxKind.ProtectedKeyword
          ));

      yield {
        source,
        record,
        config,
        field: {
          name: field.name,
          hidden: privateField,
          accessor: !isPropertyDeclaration(field),
        },
      };
    }
  }
}

export async function* registrations(
  targets: Targets,
  source: SourceFile
): AsyncGenerator<Registration> {
  if (!source.text.includes('define') && !source.text.includes('@')) return;
  for (const call of sourceCalls(source)) {
    if (
      !isDecorator(call.parent) &&
      !(
        isPropertyAccessExpression(call.expression) &&
        call.expression.name.text === 'define'
      )
    )
      continue;
    const registration = await resolveRegistration(targets, call);
    if (registration) yield registration;
  }
}

export async function resolveRegistration(
  targets: Targets,
  call: CallExpression
) {
  const tag = call.arguments[0];
  if (
    !tag ||
    (!isStringLiteralLikeNode(tag) &&
      (!isIdentifier(tag) || isDecorator(call.parent)))
  )
    return;
  const global = await registrationScope(targets, call, call.expression);
  if (global === undefined || (!global && !isStringLiteralLikeNode(tag)))
    return;
  const name = await registrationTag(targets.context.checks.checker, tag);
  if (name === undefined) return;

  const registration = isDecorator(call.parent) ? call.parent : call;
  return {
    registrationRange: {start: registration.getStart(), end: registration.end},
    tag: name,
    range: {start: tag.getStart(), end: tag.end},
    global,
  };
}

/** Resolve registry identity independently of how the caller selected a
 * literal. A scoped receiver is distinct from an unrelated call. */
export async function registrationScope(
  targets: Targets,
  call: CallExpression,
  expression: Node
) {
  const {checker} = targets.context.checks;
  let global = false;
  if (isDecorator(call.parent)) {
    const origin = await identity(checker, expression);
    if (
      origin?.symbol.name !== 'customElement' ||
      !origin.file.includes('/node_modules/@lit/reactive-element/')
    )
      return;
    global = true;
  } else if (
    (isPropertyAccessExpression(expression) ||
      isElementAccessExpression(expression)) &&
    call.arguments[1]
  ) {
    const receiver = expression.expression;
    global = await isGlobalRegistry(
      checker,
      targets.context.checks.program,
      receiver
    );
    if (!global) {
      const type = await checker.getTypeAtLocation(receiver);
      const registryType = await targets.global('CustomElementRegistry');
      if (
        !registryType ||
        type.isErrorType() ||
        type.flags & TypeFlags.Any ||
        !(await checker.isTypeAssignableTo(type, registryType))
      )
        return;
    }
  } else return;

  return global;
}
