import {expect, test} from 'vitest';
import {ruleLevel, ruleProfile} from './index.js';

const id = 'no-unknown-event';

test('project levels accept scalars and a single enclosing array', () => {
  for (const [values, level] of [
    [[false, 0, 'off'], 'off'],
    [[true, 1, 'on', 'warning', 'warn'], 'warn'],
    [[2, 'error'], 'error'],
  ] as const) {
    for (const value of values) {
      for (const input of [value, [value]]) {
        expect(ruleLevel(id, input)).toBe(level);
        expect(
          ruleProfile({
            strict: true,
            rules: {[id]: input},
          })
        ).toEqual({
          strict: true,
          rules: {[id]: level},
        });
      }
    }
  }
});

test('retired settings cannot override or be hidden by explicit rules', () => {
  for (const key of [
    'skipCssChecks',
    'skipMissingImports',
    'skipUnknownTags',
    'skipUnknownAttributes',
    'skipUnknownProperties',
    'skipUnknownSlots',
    'skipTypeChecking',
    'checkUnknownEvents',
  ]) {
    for (const value of [true, false, undefined, 'private']) {
      const settings = {strict: true, [key]: value, rules: {[id]: [2]}};
      expect(() => ruleProfile(settings)).toThrow(
        'Retired setting ' + key + '. Use explicit levels in rules instead.'
      );
    }
  }

  const inherited = Object.create({skipUnknownTags: true});
  expect(ruleProfile(inherited)).toEqual({strict: false, rules: {}});
});

test('only registered rule names are valid project overrides', () => {
  for (const key of ['constructor', '__proto__', 'skipCssChecks', 'unknown']) {
    expect(() => ruleProfile({rules: {[id]: true, [key]: false}})).toThrow(
      'Unsupported rule rules.' + key
    );
  }
});

test('saved settings reject textual primitives and malformed arrays', () => {
  const tokens = ['false', 'true', '0', '1', '2'];
  const invalid = [
    ...tokens,
    ...tokens.map((token) => [token]),
    [],
    [[2]],
    [1, {}],
    null,
    3,
  ];

  for (const value of invalid) {
    const error = 'Invalid level for rules.' + id;
    expect(() => ruleLevel(id, value)).toThrow(error);
    expect(() =>
      ruleProfile({rules: {'no-unknown-tag-name': 2, [id]: value}})
    ).toThrow(error);
  }
});
