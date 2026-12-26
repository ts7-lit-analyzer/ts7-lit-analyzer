import {TypeFlags} from 'typescript/async';
import {
  isCallExpression,
  isParenthesizedExpression,
  isSpreadElement,
} from 'typescript/ast';
import type {BindingContext} from './binding-context.js';
import type {LitBindingRecord, LitTemplateDocument} from './lit-document.js';
import {isMarkupCompletionName} from './markup-prefix.js';
import type {RulePolicy} from './rule-engine/policy.js';
import {structuredValueFlags} from './semantics/attributes.js';
import {directLitSignature, identity} from './semantics/nodes.js';
import {inspectValue, partFor} from './semantics/parts.js';
import type {Targets} from './semantics/targets.js';

async function mapAttribute(binding: LitBindingRecord, checks: BindingContext) {
  let call = await checks.expressionNode(binding.expressionRanges[0]);
  while (call && isParenthesizedExpression(call)) {
    call = call.expression;
  }

  if (
    !call ||
    !isCallExpression(call) ||
    call.arguments.length !== 1 ||
    isSpreadElement(call.arguments[0])
  ) {
    return;
  }

  const origin = await identity(checks.checker, call.expression);
  const name = origin?.symbol.name;
  if (!origin || (name !== 'classMap' && name !== 'styleMap')) {
    return;
  }

  const attribute = name === 'classMap' ? 'class' : 'style';
  if (
    origin.file.endsWith(`/directives/${attribute}-map.d.ts`) &&
    (await directLitSignature(checks, call, origin.symbol))
  ) {
    return attribute;
  }

  return;
}

const uncertain = TypeFlags.Any | TypeFlags.Never | TypeFlags.Unknown;

/** Check the proposed destination with the same part semantics, independent of rule levels. */
export async function correctedHead(
  rule: string,
  document: LitTemplateDocument,
  binding: LitBindingRecord,
  targets: Targets,
  policy: RulePolicy
) {
  const {name, elementTagName: tag} = binding;
  if (
    !name ||
    !isMarkupCompletionName(name) ||
    !tag ||
    binding.shape !== 'expression-only' ||
    binding.expressionRanges.length !== 1
  ) {
    return;
  }

  const {checks} = targets.context;
  let destination: LitBindingRecord;
  let head: string;
  switch (rule) {
    case 'no-invalid-directive-binding': {
      const attribute = await mapAttribute(binding, checks);
      if (!attribute) {
        return;
      }

      destination = {...binding, kind: 'attribute', name: attribute};
      head = attribute;
      break;
    }
    case 'no-complex-attribute-binding': {
      const alias = await targets.attribute(tag, name);
      if (
        !alias.resolution ||
        !alias.fieldName ||
        !isMarkupCompletionName(alias.fieldName)
      ) {
        return;
      }

      destination = {...binding, kind: 'property', name: alias.fieldName};
      head = '.' + alias.fieldName;
      break;
    }
    case 'no-boolean-in-attribute-binding': {
      const target = await targets.attribute(tag, name);
      if (target.conversion !== 'Boolean' && !target.genericPresence) {
        return;
      }

      destination = {...binding, kind: 'boolean-attribute'};
      head = '?' + name;
      break;
    }
    case 'no-invalid-boolean-binding':
      destination = {...binding, kind: 'attribute'};
      head = name;
      break;
    default:
      return;
  }

  const part = partFor(document, destination);
  if (!part) {
    return;
  }

  let incomplete = false;
  const facts = await inspectValue(
    {
      ...targets.context,
      targets,
      incomplete() {
        incomplete = true;
      },
    },
    part,
    (candidate, directive, arity) =>
      policy.directive.some(({check}) => check(candidate, directive, arity))
  );
  if (!facts || incomplete) {
    return;
  }

  const {checker} = checks;
  if (facts.kind === 'attribute') {
    if (
      facts.target.conversion !== 'String' ||
      facts.finite ||
      facts.objectTarget ||
      !facts.sources.length ||
      policy.attribute.some(({check}) => check(part, facts))
    ) {
      return;
    }

    // The default converter also applies to fields that cannot accept text.
    const {type} = facts.target;
    if (
      type &&
      (type.flags & uncertain ||
        !(await checker.isTypeAssignableTo(
          await checker.getStringType(),
          type
        )))
    ) {
      return;
    }

    if (rule === 'no-invalid-directive-binding') {
      return head;
    }
  }

  const value = await checks.expression(binding.expressionRanges[0]);
  if (!value || value.flags & uncertain) {
    return;
  }

  if (
    facts.kind === 'toggle' &&
    !(facts.target && facts.target.flags & uncertain) &&
    facts.acceptsBoolean &&
    facts.inputs.length &&
    facts.inputs.every((input) => input.compatibility === 'compatible') &&
    (await checker.isTypeAssignableTo(value, await checker.getBooleanType()))
  ) {
    return head;
  }

  if (
    facts.kind === 'attribute' &&
    (await checker.isTypeAssignableTo(value, await checker.getStringType()))
  ) {
    return head;
  }

  if (
    facts.kind === 'property' &&
    value.flags & structuredValueFlags &&
    !(facts.target.flags & uncertain) &&
    facts.sources.length === 1 &&
    facts.sources[0] === value &&
    (await checker.isTypeAssignableTo(value, facts.target))
  ) {
    return head;
  }

  return;
}
