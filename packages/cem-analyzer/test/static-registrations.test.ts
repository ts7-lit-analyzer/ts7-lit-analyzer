import assert from 'node:assert/strict';
import {test} from 'vitest';
import {createDiscoverySession} from '../dist/session/index.js';
import type {DiscoveryResult} from '../dist/contracts.js';

const fileName = '/virtual/register.ts';

function source(value: string) {
  return `
    import { imported } from './tag.js';
    class First extends HTMLElement {}
    class Second extends HTMLElement {}
    class Third extends HTMLElement {}
    class Other extends HTMLElement {}
    const tag = ${value};
    const third = 'third-card';
    window.customElements.define('first-card', First);
    customElements.define(tag, Second);
    window.customElements.define(third, Third);
    const scoped = new CustomElementRegistry();
    scoped.define('local-card', Other);
    let variable = 'mutable-card';
    declare const ambient = 'ambient-card';
    customElements.define(ambient, Other);
    const alias = third;
    customElements.define(variable, Other);
    customElements.define(alias, Other);
    customElements.define(imported, Other);
    function fake(window: Window, customElements: CustomElementRegistry) {
      window.customElements.define('shadow-window', Other);
      customElements.define('shadow-registry', Other);
    }
    const fakeRegistry = {define(...args: unknown[]) {}};
    fakeRegistry.define('fake-card', Other);
  `;
}

function registrations(result: DiscoveryResult, text: string) {
  return result.components
    .flatMap((component) =>
      component.registrations.map(({tagName, scope, range}) => [
        tagName,
        component.declaration.name,
        scope,
        text.slice(range.start, range.end),
      ])
    )
    .sort(([a], [b]) => a.localeCompare(b));
}

function options(text: string) {
  return {
    mode: 'standalone' as const,
    currentDirectory: '/virtual',
    rootFiles: [fileName, '/virtual/tag.ts'],
    files: [
      {fileName, text},
      {
        fileName: '/virtual/tag.ts',
        text: "export const imported = 'external-card';",
      },
    ],
  };
}

test('static DOM registrations retain only proven tags across edits', async (t) => {
  const first = source("'second-card'");
  const lazy = await createDiscoverySession({
    ...options(first),
    eagerness: 'lazy',
  });
  t.onTestFinished(() => lazy.dispose());
  let result = await lazy.collectScope([fileName]);
  for (const [value, name] of [
    ["'second-card'", 'second-card'],
    ["'new-card'", 'new-card'],
    ["String('dynamic-card')", ''],
  ]) {
    const text = source(value);
    if (text !== first) result = await lazy.update([{fileName, text}]);
    const eager = await createDiscoverySession({
      ...options(text),
      eagerness: 'eager',
    });
    try {
      const expected = [
        [
          'first-card',
          'First',
          'global',
          "window.customElements.define('first-card', First)",
        ],
        ['local-card', 'Other', 'custom', "scoped.define('local-card', Other)"],
        [
          'third-card',
          'Third',
          'global',
          'window.customElements.define(third, Third)',
        ],
      ];
      if (name)
        expected.splice(2, 0, [
          name,
          'Second',
          'global',
          'customElements.define(tag, Second)',
        ]);
      assert.deepEqual(registrations(result, text), expected);
      assert.deepEqual(registrations(await eager.collect(), text), expected);
    } finally {
      await eager.dispose();
    }
  }
});

test('a shadowing class cannot supply registrations or metadata to its module namesake', async (t) => {
  const outer = `
    export class Card<T> extends HTMLElement {
      static get observedAttributes() { return ['outer']; }
      get outer() { return ''; }
    }
    { customElements.define('outer-card', Card); }
  `;
  const block = `{
    class Card extends HTMLElement {
      static get observedAttributes() { return ['inner']; }
      get inner() { return ''; }
    }
    window.customElements.define('inner-card', Card);
    const tag = 'second-inner';
    customElements.define(tag, Card);
  }`;
  const first = outer + block;
  const lazy = await createDiscoverySession({
    ...options(first),
    eagerness: 'lazy',
  });
  t.onTestFinished(() => lazy.dispose());
  let result = await lazy.collectScope([fileName]);
  for (const text of [first, block + outer, outer]) {
    if (text !== first) result = await lazy.update([{fileName, text}]);
    const eager = await createDiscoverySession({
      ...options(text),
      eagerness: 'eager',
    });
    try {
      const enriched = await lazy.enrich(
        result.components.map((record) => record.declarationEvidence.id)
      );
      for (const view of [result, enriched, await eager.collect()]) {
        assert.equal(view.components.length, 1);
        const [owner] = view.components;
        assert.ok(owner);
        assert.equal(
          owner.declarationEvidence.range.start,
          text.indexOf('export class')
        );
        assert.deepEqual(
          owner.registrations.map(({tagName}) => tagName),
          ['outer-card']
        );
        if (view !== result) {
          assert.deepEqual(
            owner.declaration.attributes?.map(({name}) => name),
            ['outer']
          );
        }
      }
    } finally {
      await eager.dispose();
    }
  }
});
