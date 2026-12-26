import {
  TemplateLanguages,
  type TemplateTagOptions,
} from '../template/language.js';
import type {BuiltinRuleId} from '../template/rules/builtins.js';
import type {RuleLevel} from '../template/rule-engine/policy.js';
import {ProfileError, record, type Settings} from './config.js';

export {projectSettings, record, type Settings} from './config.js';
export type {ProjectFiles} from './base-config.js';

// Validate the full registry without loading rule implementations.
const supportedRules = {
  'no-invalid-css': true,
  'no-unknown-event': true,
  'no-unknown-tag-name': true,
  'no-unknown-attribute': true,
  'no-unknown-property': true,
  'no-unknown-slot': true,
  'no-missing-import': true,
  'no-invalid-boolean-binding': true,
  'no-noncallable-event-binding': true,
  'no-boolean-in-attribute-binding': true,
  'no-complex-attribute-binding': true,
  'no-nullable-attribute-binding': true,
  'no-incompatible-type-binding': true,
  'no-incompatible-property-type': true,
  'no-expressionless-property-binding': true,
  'no-invalid-attribute-name': true,
  'no-invalid-directive-binding': true,
  'no-invalid-tag-name': true,
  'no-legacy-attribute': true,
  'no-missing-element-type-definition': true,
  'no-missing-generic-element-type-definition': true,
  'no-property-visibility-mismatch': true,
  'no-unclosed-tag': true,
  'no-unintended-mixed-binding': true,
} satisfies Record<BuiltinRuleId, true>;

export const ruleIds: readonly BuiltinRuleId[] = Object.freeze(
  Object.keys(supportedRules) as BuiltinRuleId[]
);

const retiredSettings = [
  'skipCssChecks',
  'skipMissingImports',
  'skipUnknownTags',
  'skipUnknownAttributes',
  'skipUnknownProperties',
  'skipUnknownSlots',
  'skipTypeChecking',
  'checkUnknownEvents',
];

export function ruleLevel(id: string, input: unknown): RuleLevel {
  const raw = Array.isArray(input) && input.length === 1 ? input[0] : input;
  if (raw === 'off' || raw === false || raw === 0) {
    return 'off';
  }

  if (
    raw === 'on' ||
    raw === 'warning' ||
    raw === 'warn' ||
    raw === true ||
    raw === 1
  ) {
    return 'warn';
  }

  if (raw === 'error' || raw === 2) {
    return 'error';
  }

  const reason = 'Invalid level for rules.' + id;
  throw new ProfileError(reason, reason + ': ' + JSON.stringify(input));
}

export function ruleProfile(settings: Settings) {
  for (const key of retiredSettings) {
    if (Object.hasOwn(settings, key)) {
      throw new ProfileError(
        'Retired setting ' + key + '. Use explicit levels in rules instead.'
      );
    }
  }

  const strict = booleanOption(settings, 'strict');
  const result: Partial<Record<BuiltinRuleId, RuleLevel>> = {};
  if (settings.rules !== undefined) {
    for (const [id, value] of Object.entries(record(settings.rules, 'rules'))) {
      if (!Object.hasOwn(supportedRules, id)) {
        throw new ProfileError(
          'Unsupported rule in rules',
          'Unsupported rule rules.' + id
        );
      }

      result[id as BuiltinRuleId] = ruleLevel(id, value);
    }
  }

  return {strict, rules: result};
}

export function booleanOption(settings: Settings, key: string) {
  const value = settings[key];
  if (value === undefined) return false;
  if (typeof value !== 'boolean')
    throw new ProfileError(key + ' must be boolean');
  return value;
}

export function templateTagOptions(settings: Settings): TemplateTagOptions {
  const options: TemplateTagOptions = {};
  for (const key of [
    'htmlTemplateTags',
    'cssTemplateTags',
    'scssTemplateTags',
  ] as const) {
    const tags = settings[key];
    if (tags === undefined) continue;
    if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) {
      throw new ProfileError(
        key + ' must be an array of simple or dotted template names'
      );
    }
    options[key] = Object.freeze([...tags]);
  }
  try {
    new TemplateLanguages(options);
  } catch (error) {
    throw new ProfileError('Invalid template tags', String(error));
  }
  return Object.freeze(options);
}
