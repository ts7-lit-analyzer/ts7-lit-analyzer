import assert from 'node:assert/strict';
import {test} from 'vitest';
import {
  createRegistrySession,
  createTemplateAnalysisSession,
} from '../packages/analyzer-core/dist/index.js';
import {
  currentDirectory,
  fileName,
  imports,
  markup,
  project,
} from '../packages/analyzer-core/test/rule-fixture.js';

const modes = ['eager', 'lazy'] as const;

for (const mode of modes) {
  test(
    mode +
      ' selects native write types and marks only verified read-only fields',
    async (t) => {
      const source =
        imports +
        [
          'declare global { interface HTMLInputElement { readonly frozen: string; get locked(): boolean; get unresolved(): number; set unresolved(value: Absent); get variant(): number; set variant(v: string); } }',
          markup(
            '<div .textContent=${null}></div><div .textContent=${42}></div>'
          ),
          markup(
            '<input .variant=${"valid"} .frozen=${42} .locked=${42} .unresolved=${42}>'
          ),
        ].join('\n');
      const {registry, analyze} = await project(t, source, mode);
      const result = await analyze();
      assert.deepEqual(result.names, ['textContent']);
      assert.equal(
        result.diagnostics[0].range.start,
        source.lastIndexOf('textContent')
      );
      assert.deepEqual(result.codes, Array(3).fill('binding-type-unavailable'));

      const session = createTemplateAnalysisSession(registry, {
        rules: {'no-incompatible-type-binding': 'off'},
      });
      for (const [name, type] of [
        ['textContent', 'string | null'],
        ['variant', 'string'],
        ['frozen', 'string'],
        ['locked', 'boolean'],
        ['unresolved', 'number'],
      ]) {
        const offset = source.indexOf('.' + name + '=') + 1;
        const hover = await session.hover(fileName, offset);
        assert.equal(hover?.typeText, type, name);
        assert.equal(
          hover?.signature.includes('readonly .'),
          name === 'frozen' || name === 'locked',
          name
        );
        assert.equal(hover?.range.start, offset);
        assert.equal(hover?.range.end, offset + name.length);
        assert.equal(await session.hoverProperty(fileName, offset), undefined);
      }
      assert.equal(
        await session.hover(fileName, source.indexOf('${null}') + 3),
        undefined
      );
      assert.deepEqual((await analyze()).diagnostics, result.diagnostics);
    }
  );

  test(
    mode +
      ' keeps independent access evidence without displaying an unresolved type',
    async (t) => {
      const source =
        imports +
        [
          'class Sample extends HTMLElement {',
          '  /** Locked. */',
          '  readonly locked!: MissingType;',
          '  readonly bare!: MissingType;',
          '  /** Unknown. */',
          '  value!: MissingType;',
          '}',
          'customElements.define("x-sample",Sample);',
          markup(
            '<x-sample .locked=${42} .bare=${42} .value=${42}></x-sample>'
          ),
        ].join('\n');
      const {registry, analyze} = await project(t, source, mode);
      const before = await analyze();
      const session = createTemplateAnalysisSession(registry);
      assert.deepEqual(before.codes, Array(3).fill('binding-type-unavailable'));
      for (const [name, signature, documentation] of [
        ['locked', '(property) readonly .locked', 'Locked.'],
        ['value', '(property) .value', 'Unknown.'],
        ['bare', '(property) readonly .bare', undefined],
      ] as const) {
        const offset = source.indexOf('.' + name + '=') + 1;
        const full = await session.hover(fileName, offset);
        assert.equal(full?.signature, signature);
        assert.equal(full?.documentation, documentation);
        assert.equal(full?.typeText, undefined);
        assert.equal(await session.hoverProperty(fileName, offset), undefined);
      }
      const after = await analyze();
      assert.deepEqual(after.issues, before.issues);
      assert.deepEqual(after.diagnostics, before.diagnostics);
    }
  );

  test(
    mode + ' shows a verified generic field on an unchanged property binding',
    async (t) => {
      const source =
        imports +
        [
          'class List<T> extends HTMLElement { value!:T; }',
          'customElements.define("x-list",List);',
          'declare global { interface HTMLElementTagNameMap { "x-list":List<number>; } }',
          markup('<x-list .value=${false}></x-list>'),
        ].join('\n');
      const {registry} = await project(t, source, mode);
      const session = createTemplateAnalysisSession(registry);
      const position = source.indexOf('.value=') + 1;
      const full = await session.hover(fileName, position);
      const typed = await session.hoverProperty(fileName, position);
      assert.equal(typed?.typeText, 'number');
      assert.equal(full?.typeText, typed?.typeText);
      assert.equal(typed?.readonly, undefined);
      assert.equal(
        (await session.analyzeFile(fileName)).diagnostics.some(
          (d) => d.targetTypeText === 'number'
        ),
        true
      );
    }
  );

  test(`${mode} shares inherited aliases, accessor writes and generic availability`, async (t) => {
    const source =
      imports +
      [
        'class Base extends LitElement {',
        '  static properties = {',
        '    quantity: {attribute: "amount", type: String},',
        '    fixed: {attribute: "readonly-value", type: String},',
        '  };',
        '  get quantity(): number { return 1; }',
        '  set quantity(value: string) { void value; }',
        '  get fixed(): number { return 1; }',
        '}',
        'class Card extends Base {}',
        'class List<T> extends HTMLElement { value!: T; }',
        'customElements.define("x-card", Card);',
        'customElements.define("x-list", List);',
        markup(
          '<x-card amount="7" readonly-value=${"1"} .quantity=${"7"} data-active=${true}></x-card><x-card .quantity=${7} .fixed=${1}></x-card><x-list .value=${"x"}></x-list>'
        ),
      ].join('\n');
    const {registry, analyze} = await project(t, source, mode);
    const result = await analyze({
      strict: true,
      rules: {
        'no-boolean-in-attribute-binding': 'off',
        'no-missing-generic-element-type-definition': 'off',
      },
    });

    assert.deepEqual(result.ids, ['no-incompatible-type-binding']);
    assert.deepEqual(result.names, ['quantity']);
    assert.deepEqual(result.codes, [
      'attribute-conversion-unavailable',
      'binding-type-unavailable',
      'binding-type-unavailable',
    ]);

    const session = createTemplateAnalysisSession(registry, {
      rules: {'no-unknown-attribute': 'off'},
    });
    const propertyOffset = source.indexOf('.quantity') + 2;
    assert.equal(
      (await session.hover(fileName, propertyOffset))?.typeText,
      'string'
    );
    assert.equal(
      (await session.hoverProperty(fileName, propertyOffset))?.typeText,
      'string'
    );
    const fixed = source.indexOf('.fixed') + 2;
    assert.equal(
      (await session.hover(fileName, fixed))?.signature,
      '(property) readonly .fixed: number'
    );
    assert.equal(
      (await session.hoverProperty(fileName, fixed))?.readonly,
      true
    );
    const unmapped = source.indexOf('.value') + 2;
    assert.equal(
      (await session.hoverProperty(fileName, unmapped))?.readonly,
      undefined
    );
    assert.equal(
      (await session.hover(fileName, unmapped))?.signature,
      '(property) .value: T'
    );

    const aliasOffset = source.indexOf('amount="7"') + 1;
    const aliasHover = await session.hover(fileName, aliasOffset);
    const definition = await session.definition(fileName, aliasOffset);
    assert.equal(aliasHover?.signature, '(attribute) amount: number');
    assert.ok(definition && 'identifierRange' in definition.target);
    const identifier = definition.target.identifierRange;
    assert.ok(identifier);
    assert.equal(source.slice(identifier.start, identifier.end), 'quantity');

    const readonlyOffset = source.indexOf('readonly-value=') + 1;
    const readonlyHover = await session.hover(fileName, readonlyOffset);
    const readonlyDefinition = await session.definition(
      fileName,
      readonlyOffset
    );
    assert.equal(
      readonlyHover?.signature,
      '(attribute) readonly-value: number'
    );
    assert.ok(
      readonlyDefinition && 'identifierRange' in readonlyDefinition.target
    );
    const readonlyIdentifier = readonlyDefinition.target.identifierRange;
    assert.ok(readonlyIdentifier);
    assert.equal(
      source.slice(readonlyIdentifier.start, readonlyIdentifier.end),
      'fixed'
    );
  });

  test(`${mode} distinguishes positive, absent and unavailable event evidence`, async (t) => {
    const source =
      imports +
      [
        'const listener = () => {};',
        'class Incomplete extends HTMLElement {}',
        '/** @fires save - Saved. */',
        'class Documented extends HTMLElement {}',
        'customElements.define("x-incomplete", Incomplete);',
        'customElements.define("x-documented", Documented);',
        markup(
          '<x-incomplete @click=${listener} @custom=${listener} @unknown=${listener}></x-incomplete><x-documented @save=${listener} @missing=${listener}></x-documented>'
        ),
      ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze({
      strict: true,
      rules: {'no-unknown-event': 'error'},
      htmlData: [{tag: 'x-incomplete', events: ['custom']}],
    });

    assert.deepEqual(result.ids, ['no-unknown-event']);
    assert.deepEqual(result.names, ['missing']);
    assert.deepEqual(result.codes, ['binding-type-unavailable']);
    assert.equal(result.issues[0].range?.start, source.indexOf('@unknown') + 1);
  });
}

for (const mode of modes) {
  test(`${mode} recognizes scoped native text attributes independently of rule levels`, async (t) => {
    const source =
      imports +
      [
        'declare const text: string;',
        markup('<time datetime=${text}></time>'),
        markup('<img srcset=${text}>'),
        markup('<img src=${"x.jpg"}>'),
        markup('😀<time datetim=${text}></time>'),
      ].join('\r\n');
    const {registry} = await project(t, source, mode);
    const start = source.indexOf('datetim=');
    const typo = {start, end: start + 'datetim'.length};

    for (const [options, severity] of [
      [{}, undefined],
      [{strict: true}, 'warning'],
      [{rules: {'no-unknown-attribute': 'warn'}}, 'warning'],
      [{rules: {'no-unknown-attribute': 'error'}}, 'error'],
      [{strict: true, rules: {'no-unknown-attribute': 'off'}}, undefined],
    ] as const) {
      const session = createTemplateAnalysisSession(registry, options);
      const result = await session.analyzeFile(fileName);
      assert.deepEqual(
        result.issues.map(({code, range}) => [code, range]),
        [['unknown-template-member', typo]]
      );
      assert.deepEqual(
        result.diagnostics.map(({source, severity, range}) => [
          source,
          severity,
          range,
        ]),
        severity ? [['no-unknown-attribute', severity, typo]] : []
      );

      for (const name of ['datetime', 'srcset', 'src']) {
        const start = source.indexOf(name + '=');
        const range = {start, end: start + name.length};
        const hover = await session.hover(fileName, start + 1);
        assert.equal(hover?.signature, `(attribute) ${name}: string`);
        assert.deepEqual(hover.range, range);
        assert.ok(hover.documentation);

        const items = await session.complete(fileName, start + 1);
        const item = items.find(({label}) => label === name);
        assert.equal(item?.documentation, hover.documentation);
        assert.deepEqual(item?.range, range);
      }

      assert.equal(await session.hover(fileName, start + 1), undefined);
      const items = await session.complete(fileName, start + 1);
      assert.ok(!items.some(({label}) => label === 'datetim'));
    }
  });

  test(`${mode} folds HTML names without changing property writes or toggle semantics`, async (t) => {
    const source =
      imports +
      [
        markup('<time DATETIME=${123}></time><time dateTime=${"now"}></time>'),
        markup(
          '<time .dateTime=${123}></time><time .datetime=${"now"}></time>'
        ),
        markup('<time ?datetime=${123}></time>'),
        markup('<img loading=${"future"}>'),
        markup('<details name="group"></details><form rel="help"></form>'),
        markup('<link ?disabled=${true}><source width=${320}>'),
      ].join('\n');
    const {analyze, registry} = await project(t, source, mode);
    const result = await analyze({strict: true});
    assert.deepEqual(result.ids, [
      'no-incompatible-type-binding',
      'no-unknown-property',
      'no-invalid-boolean-binding',
    ]);
    assert.deepEqual(result.names, ['dateTime', 'datetime', 'datetime']);
    assert.deepEqual(result.codes, ['unknown-template-member']);
    const disabled = await analyze({
      strict: true,
      rules: {'no-invalid-boolean-binding': 'off'},
    });
    assert.deepEqual(disabled.diagnostics, result.diagnostics.slice(0, 2));
    assert.deepEqual(disabled.issues, result.issues);

    const session = createTemplateAnalysisSession(registry);
    for (const name of ['DATETIME', 'dateTime']) {
      const offset = source.indexOf(name) + 1;
      const hover = await session.hover(fileName, offset);
      assert.equal(hover?.signature, `(attribute) ${name}: string`);
      assert.ok(hover.documentation);
    }

    const offset = source.indexOf('.dateTime') + 2;
    const property = await session.hover(fileName, offset);
    assert.equal(property?.signature, '(property) .dateTime: string');
    const properties = await session.complete(fileName, offset);
    assert.ok(properties.some(({label}) => label === 'dateTime'));
    assert.ok(!properties.some(({label}) => label === 'datetime'));
    const toggles = await session.complete(
      fileName,
      source.indexOf('?datetime') + 2
    );
    assert.ok(!toggles.some(({label}) => label === 'datetime'));
  });

  test(`${mode} keeps local names out of unrelated receivers and SVG`, async (t) => {
    const source =
      imports +
      [
        'class Card extends LitElement {',
        '  static properties = {amount: {attribute: "title", type: Number}};',
        '  amount = 0;',
        '}',
        'customElements.define("x-card", Card);',
        markup('<x-card title="wrong" ?inert=${true} srcset="x"></x-card>'),
        markup('<div datetime="now" .datetime=${"now"}></div>'),
        markup(
          '<svg><script src="x"></script><foreignObject><time datetime="now"></time></foreignObject></svg>'
        ),
      ].join('\n');
    const {registry, analyze} = await project(t, source, mode);
    const options = {
      strict: true,
      htmlData: [
        {tag: 'div', attributes: [{name: 'datetime'}]},
        {attributes: [{name: 'title'}, {name: 'src'}]},
      ],
    };
    const result = await analyze(options);
    assert.deepEqual(result.ids, [
      'no-incompatible-type-binding',
      'no-unknown-attribute',
      'no-unknown-property',
      'no-unknown-attribute',
    ]);
    assert.deepEqual(result.names, ['title', 'srcset', 'datetime', 'src']);
    assert.deepEqual(result.codes, ['unknown-template-member']);

    const session = createTemplateAnalysisSession(registry, options);
    const title = await session.hover(fileName, source.indexOf('title=') + 1);
    assert.equal(title?.signature, '(attribute) title: number');
    for (const marker of ['srcset=', 'src=']) {
      const offset = source.indexOf(marker) + 1;
      assert.equal(await session.hover(fileName, offset), undefined);
      const items = await session.complete(fileName, offset);
      assert.ok(!items.some(({label}) => label + '=' === marker));
    }
  });

  test(`${mode} retains local HTML coverage gaps without the platform map`, async (t) => {
    const source =
      imports + markup('<time datetime=${"now"}></time><img srcset=${"x"}>');
    const {analyze} = await project(t, source, mode, {}, {lib: ['ESNext']});
    const plain = await analyze({strict: true});
    assert.deepEqual(plain.diagnostics, []);
    assert.deepEqual(plain.codes, [
      'unknown-template-member',
      'unknown-template-member',
    ]);
    const custom = await analyze({
      strict: true,
      htmlData: [{tag: 'time', attributes: [{name: 'datetime'}]}],
    });
    assert.deepEqual(custom.diagnostics, []);
    assert.deepEqual(custom.issues, plain.issues.slice(1));
  });

  test(`${mode} shares native and session HTML vocabulary with markup features`, async (t) => {
    const source =
      imports +
      [
        'declare const text: string;',
        markup(
          '<time datetime=${text}></time><img srcset=${text}><time datetim=${text}></time>'
        ),
        markup(
          '<button tenant="a" tone="dark" @custom=${() => {}}></button><button ></button><button @></button>'
        ),
        markup('<svg><circle cx="1"></circle></svg>'),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const options = {
      strict: true,
      rules: {'no-unknown-event': 'error'},
    } as const;
    const custom = createTemplateAnalysisSession(registry, {
      ...options,
      htmlData: [
        {
          tag: 'button',
          events: ['custom'],
          attributes: [{name: 'tone', values: ['dark']}],
        },
        {attributes: [{name: 'tenant'}]},
      ],
    });
    const plain = createTemplateAnalysisSession(registry, options);
    const customResult = await custom.analyzeFile(fileName);
    const plainResult = await plain.analyzeFile(fileName);

    assert.deepEqual(
      customResult.diagnostics.map(({source: id, range}) => [
        id,
        source.slice(range.start, range.end),
      ]),
      [['no-unknown-attribute', 'datetim']]
    );
    assert.deepEqual(
      plainResult.diagnostics.map(({source: id, range}) => [
        id,
        source.slice(range.start, range.end),
      ]),
      [
        ['no-unknown-attribute', 'datetim'],
        ['no-unknown-attribute', 'tenant'],
        ['no-unknown-attribute', 'tone'],
        ['no-unknown-event', 'custom'],
      ]
    );
    assert.deepEqual(
      customResult.issues.map(({code}) => code),
      ['unknown-template-member']
    );

    const attributeOffset = source.indexOf('tenant') + 1;
    const customHover = await custom.hover(fileName, attributeOffset);
    assert.equal(customHover?.signature, '(attribute) tenant: string');
    assert.equal(
      source.slice(customHover!.range.start, customHover!.range.end),
      'tenant'
    );
    assert.equal(await plain.hover(fileName, attributeOffset), undefined);

    const datetimeOffset = source.indexOf('datetime') + 1;
    for (const session of [custom, plain]) {
      const hover = await session.hover(fileName, datetimeOffset);
      assert.equal(hover?.signature, '(attribute) datetime: string');
      assert.ok(hover?.documentation);
    }

    const buttonOffset = source.indexOf('<button >') + '<button '.length;
    const customNames = (await custom.complete(fileName, buttonOffset)).map(
      ({label}) => label
    );
    const plainNames = (await plain.complete(fileName, buttonOffset)).map(
      ({label}) => label
    );
    assert.ok(customNames.includes('tenant'));
    assert.ok(customNames.includes('tone'));
    assert.ok(!plainNames.includes('tenant'));
    assert.ok(!plainNames.includes('tone'));

    const eventOffset = source.indexOf('<button @>') + '<button @'.length;
    const customEvents = (await custom.complete(fileName, eventOffset)).map(
      ({label}) => label
    );
    const plainEvents = (await plain.complete(fileName, eventOffset)).map(
      ({label}) => label
    );
    assert.ok(customEvents.includes('custom'));
    assert.ok(!plainEvents.includes('custom'));
  });
}

for (const mode of modes) {
  test(`${mode} keeps alias features independent of rule level and suppression`, async (t) => {
    const source =
      imports +
      [
        'class Card extends LitElement {',
        '  static properties = {variant: {attribute: "amount", type: String}};',
        '  variant = "wide";',
        '}',
        'customElements.define("x-card", Card);',
        markup(
          '<x-card amount="wide"></x-card><x-card quantity="wide"></x-card><!-- @ts-ignore --><x-card quantity="wide"></x-card><x-card ></x-card>'
        ),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const enabled = createTemplateAnalysisSession(registry, {strict: true});
    const disabled = createTemplateAnalysisSession(registry, {
      strict: true,
      rules: {'no-unknown-attribute': 'off'},
    });

    assert.deepEqual(
      (await enabled.analyzeFile(fileName)).diagnostics.map(
        ({source: id}) => id
      ),
      ['no-unknown-attribute']
    );
    assert.deepEqual((await disabled.analyzeFile(fileName)).diagnostics, []);

    const offset = source.indexOf('amount="wide"') + 1;
    for (const session of [enabled, disabled]) {
      assert.equal(
        (await session.hover(fileName, offset))?.signature,
        '(attribute) amount: string'
      );
      const definition = await session.definition(fileName, offset);
      assert.ok(definition && 'identifierRange' in definition.target);
      const identifier = definition.target.identifierRange;
      assert.ok(identifier);
      assert.equal(source.slice(identifier.start, identifier.end), 'variant');
    }

    const completionOffset = source.indexOf('<x-card >') + '<x-card '.length;
    const labels = (await disabled.complete(fileName, completionOffset)).map(
      ({label}) => label
    );
    assert.ok(labels.includes('amount'));
    assert.ok(!labels.includes('quantity'));
  });
}

for (const mode of modes) {
  test(`${mode} refreshes shared alias evidence after edits and overlay removal`, async (t) => {
    const source =
      imports +
      [
        'class Card extends LitElement {',
        '  static properties = {variant: {attribute: "amount", type: String}};',
        '  variant = "wide";',
        '}',
        'customElements.define("x-card", Card);',
        markup('<x-card amount="wide"></x-card>'),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const session = createTemplateAnalysisSession(registry, {strict: true});
    const initial = await session.analyzeFile(fileName);
    const initialOffset = source.indexOf('amount="wide"') + 1;
    const initialHover = await session.hover(fileName, initialOffset);

    const updated = source
      .replace('variant:', 'count:')
      .replace('variant =', 'count =')
      .replace('attribute: "amount"', 'attribute: "total"')
      .replace(
        'html`<x-card amount="wide"></x-card>`',
        'html`😀\n<x-card amount="wide" total="wide"></x-card><x-card ></x-card>`'
      );
    await registry.update([{fileName, text: updated}]);
    const incremental = await session.analyzeFile(fileName);
    const totalOffset = updated.indexOf('total="wide"') + 1;
    const staleOffset = updated.indexOf('amount="wide"') + 1;
    const incrementalHover = await session.hover(fileName, totalOffset);
    const incrementalDefinition = await session.definition(
      fileName,
      totalOffset
    );

    const freshProject = await project(t, updated, mode);
    const freshSession = createTemplateAnalysisSession(freshProject.registry, {
      strict: true,
    });
    const fresh = await freshSession.analyzeFile(fileName);
    const freshHover = await freshSession.hover(fileName, totalOffset);
    const freshDefinition = await freshSession.definition(
      fileName,
      totalOffset
    );

    assert.deepEqual(incremental.diagnostics, fresh.diagnostics);
    assert.deepEqual(incremental.issues, fresh.issues);
    assert.deepEqual(incrementalHover, freshHover);
    assert.deepEqual(incrementalDefinition, freshDefinition);
    assert.deepEqual(
      incremental.diagnostics.map(({source: id, range}) => [
        id,
        updated.slice(range.start, range.end),
      ]),
      [['no-unknown-attribute', 'amount']]
    );
    assert.equal(incrementalHover?.signature, '(attribute) total: string');
    assert.equal(
      updated.slice(incrementalHover!.range.start, incrementalHover!.range.end),
      'total'
    );
    assert.equal(await session.hover(fileName, staleOffset), undefined);
    assert.equal(await session.definition(fileName, staleOffset), undefined);
    assert.ok(
      incrementalDefinition && 'identifierRange' in incrementalDefinition.target
    );
    const identifier = incrementalDefinition.target.identifierRange;
    assert.ok(identifier);
    assert.equal(updated.slice(identifier.start, identifier.end), 'count');

    const completionOffset = updated.indexOf('<x-card >') + '<x-card '.length;
    const labels = (await session.complete(fileName, completionOffset)).map(
      ({label}) => label
    );
    assert.ok(labels.includes('total'));
    assert.ok(!labels.includes('amount'));

    await registry.removeOverlays([fileName]);
    const restored = await session.analyzeFile(fileName);
    const restoredHover = await session.hover(fileName, initialOffset);
    assert.deepEqual(restored.diagnostics, initial.diagnostics);
    assert.deepEqual(restoredHover, initialHover);
    const restoredDefinition = await session.definition(
      fileName,
      initialOffset
    );
    assert.ok(
      restoredDefinition && 'identifierRange' in restoredDefinition.target
    );
    const restoredIdentifier = restoredDefinition.target.identifierRange;
    assert.ok(restoredIdentifier);
    assert.equal(
      source.slice(restoredIdentifier.start, restoredIdentifier.end),
      'variant'
    );
  });
}

for (const mode of modes) {
  test(`${mode} scopes unavailable event coverage to the active name check`, async (t) => {
    const source =
      imports +
      [
        'const listener = () => {};',
        'class Incomplete extends HTMLElement {}',
        'customElements.define("x-incomplete", Incomplete);',
        markup(
          '<x-incomplete @unknown=${listener} @click=${1}></x-incomplete><!-- @ts-ignore --><x-incomplete @unknown=${listener}></x-incomplete>'
        ),
      ].join('\n');
    const {analyze} = await project(t, source, mode);

    for (const level of ['off', 'warn', 'error'] as const) {
      const result = await analyze({
        strict: true,
        rules: {'no-unknown-event': level},
      });
      assert.deepEqual(result.ids, ['no-noncallable-event-binding']);
      assert.deepEqual(result.names, ['click']);
      assert.deepEqual(
        result.issues.map(({code, range}) => [
          code,
          range && source.slice(range.start, range.end),
        ]),
        level === 'off'
          ? []
          : [
              ['binding-type-unavailable', 'unknown'],
              ['binding-type-unavailable', 'unknown'],
            ]
      );
    }
  });
}

for (const mode of modes) {
  test(`${mode} refreshes shared event evidence after edits and overlay removal`, async (t) => {
    const source =
      imports +
      [
        'const listener = () => {};',
        '/** @fires before - Current event. */',
        'class Card extends HTMLElement {}',
        'customElements.define("x-card", Card);',
        markup('<x-card @before=${listener}></x-card>'),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const options = {
      strict: true,
      rules: {'no-unknown-event': 'error'},
    } as const;
    const session = createTemplateAnalysisSession(registry, options);
    const initial = await session.analyzeFile(fileName);
    const initialOffset = source.indexOf('@before') + 1;
    const initialHover = await session.hover(fileName, initialOffset);
    assert.deepEqual(initial.diagnostics, []);

    const updated = source
      .replace('@fires before', '@fires current')
      .replace(
        'html`<x-card @before=${listener}></x-card>`',
        'html`😀\n<x-card @before=${listener} @current=${listener}></x-card>`'
      );
    await registry.update([{fileName, text: updated}]);
    const incremental = await session.analyzeFile(fileName);
    const currentOffset = updated.indexOf('@current') + 1;
    const staleOffset = updated.indexOf('@before') + 1;
    const incrementalHover = await session.hover(fileName, currentOffset);
    const incrementalDefinition = await session.definition(
      fileName,
      currentOffset
    );

    const freshProject = await project(t, updated, mode);
    const freshSession = createTemplateAnalysisSession(
      freshProject.registry,
      options
    );
    const fresh = await freshSession.analyzeFile(fileName);
    assert.deepEqual(incremental.diagnostics, fresh.diagnostics);
    assert.deepEqual(incremental.issues, fresh.issues);
    assert.deepEqual(
      incrementalHover,
      await freshSession.hover(fileName, currentOffset)
    );
    assert.deepEqual(
      incrementalDefinition,
      await freshSession.definition(fileName, currentOffset)
    );
    assert.deepEqual(
      incremental.diagnostics.map(({source: id, range}) => [
        id,
        updated.slice(range.start, range.end),
      ]),
      [['no-unknown-event', 'before']]
    );
    assert.equal(incrementalHover?.signature, '(event) @current');
    assert.equal(incrementalHover?.documentation, 'Current event.');
    assert.equal(
      updated.slice(incrementalHover!.range.start, incrementalHover!.range.end),
      'current'
    );
    assert.equal(await session.hover(fileName, staleOffset), undefined);
    assert.ok(incrementalDefinition);
    assert.equal(
      updated.slice(
        incrementalDefinition.originRange.start,
        incrementalDefinition.originRange.end
      ),
      'current'
    );

    await registry.removeOverlays([fileName]);
    const restored = await session.analyzeFile(fileName);
    assert.deepEqual(restored.diagnostics, initial.diagnostics);
    assert.deepEqual(
      await session.hover(fileName, initialOffset),
      initialHover
    );
  });
}

for (const mode of modes) {
  test(`${mode} keeps inline script text in the property namespace`, async (t) => {
    const source =
      imports +
      markup(
        '<script text=${"inline"}></script><script .text=${"inline"}></script>'
      );
    const {registry} = await project(t, source, mode);
    const session = createTemplateAnalysisSession(registry, {strict: true});
    const start = source.indexOf('text=');
    const range = {start, end: start + 'text'.length};
    const result = await session.analyzeFile(fileName);
    assert.deepEqual(
      result.diagnostics.map(({source, range}) => [source, range]),
      [['no-unknown-attribute', range]]
    );
    assert.deepEqual(
      result.issues.map(({code, range}) => [code, range]),
      [['unknown-template-member', range]]
    );

    assert.equal(await session.hover(fileName, start + 1), undefined);
    const names = await session.complete(fileName, start + 1);
    assert.ok(!names.some(({label}) => label === 'text'));
    const offset = source.indexOf('.text=') + 2;
    const property = await session.hover(fileName, offset);
    assert.equal(property?.signature, '(property) .text: string');
    const properties = await session.complete(fileName, offset);
    assert.ok(properties.some(({label}) => label === 'text'));
  });

  test(`${mode} keeps data vocabulary and generic presence separate`, async (t) => {
    const source =
      imports +
      [
        markup('<div ?data-loading=${true} ?data-open=${true}></div>'),
        markup('<div data-loading="other" ?data-present=${"false"}></div>'),
        markup('<span ?data-loading=${true}></span>'),
        markup('<svg><g ?data-loading=${true} ?data-present=${"no"}/></svg>'),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const plain = createTemplateAnalysisSession(registry, {strict: true});
    const custom = createTemplateAnalysisSession(registry, {
      strict: true,
      htmlData: [
        {attributes: [{name: 'data-present', values: 'v'}]},
        {
          tag: 'div',
          attributes: [
            {name: 'data-loading', values: ['ready']},
            {name: 'data-open'},
          ],
        },
      ],
    });

    for (const session of [plain, custom, plain]) {
      const result = await session.analyzeFile(fileName);
      const mismatch = 'no-incompatible-type-binding';
      const toggle = 'no-invalid-boolean-binding';
      const present = [mismatch, 'data-present'];
      assert.deepEqual(result.issues, []);
      assert.deepEqual(
        result.diagnostics.map(({source: id, range}) => [
          id,
          source.slice(range.start, range.end),
        ]),
        session === custom
          ? [
              [toggle, 'data-loading'],
              [toggle, 'data-open'],
              [mismatch, 'data-loading'],
              present,
              present,
            ]
          : [present, present]
      );

      const offset = source.indexOf('?data-present') + 2;
      const hover = await session.hover(fileName, offset);
      assert.equal(hover?.typeText, session === custom ? 'boolean' : 'string');
      assert.equal(await session.definition(fileName, offset), undefined);
      const toggles = await session.complete(fileName, offset);
      assert.equal(
        toggles.some(({label}) => label === 'data-present'),
        session === custom
      );
    }
  });

  test(`${mode} applies HTML casing only to HTML data names and requires a suffix`, async (t) => {
    const source =
      imports +
      markup('<div ?DATA-FLAG=${true} ?data-=${false}></div>') +
      markup('<svg><g ?DATA-FLAG=${true} ?data-=${true}/></svg>');
    const {analyze} = await project(t, source, mode);
    const result = await analyze({strict: true});
    assert.deepEqual(result.names, ['data-', 'DATA-FLAG', 'data-']);
    assert.deepEqual(result.ids, Array(3).fill('no-unknown-attribute'));
    assert.deepEqual(result.codes, Array(3).fill('unknown-template-member'));
  });

  test(`${mode} keeps native data toggles incomplete without DOM declarations`, async (t) => {
    const source =
      imports +
      markup(
        '<div ?data-a=${true} ?data-b=${"false"} data-c=${true} data-d="text"></div>' +
          '<svg><g ?data-e=${true} ?data-f=${"false"}/></svg>'
      );
    const {analyze} = await project(
      t,
      source,
      mode,
      {},
      {lib: ['lib.es2022.d.ts']}
    );
    const result = await analyze({strict: true});
    assert.deepEqual(result.ids, ['no-boolean-in-attribute-binding']);
    assert.deepEqual(result.names, ['data-c']);
    assert.deepEqual(
      result.issues.map(({code, range}) => {
        assert.ok(range);
        return [code, source.slice(range.start, range.end)];
      }),
      [
        ['binding-type-unavailable', 'data-a'],
        ['binding-type-unavailable', 'data-b'],
        ['unknown-template-member', 'data-e'],
        ['unknown-template-member', 'data-f'],
      ]
    );
  });

  test(`${mode} requires an unambiguous receiver for data toggles`, async (t) => {
    const source =
      imports +
      [
        'class First extends HTMLElement {}',
        'class Other extends HTMLElement {}',
        'customElements.define("x-conflict", First);',
        'const scoped = new CustomElementRegistry();',
        'scoped.define("x-conflict", Other);',
        'declare global {',
        '  interface HTMLElementTagNameMap { "x-broken": MissingType }',
        '  interface SVGElementTagNameMap { broken: MissingType }',
        '}',
        markup('<x-conflict ?data-a=${true} ?data-b=${"false"}></x-conflict>'),
        markup('<x-missing ?data-c=${true} ?data-d=${"false"}></x-missing>'),
        markup('<svg><missing ?data-e=${true} ?data-f=${"false"}/></svg>'),
        markup('<x-broken ?data-g=${true} ?data-h=${"false"}></x-broken>'),
        markup('<svg><broken ?data-i=${true} ?data-j=${"false"}/></svg>'),
      ].join('\n');
    const {analyze} = await project(t, source, mode);
    const result = await analyze({strict: true});
    assert.deepEqual(result.ids, [
      'no-unknown-tag-name',
      'no-unknown-tag-name',
    ]);
    assert.deepEqual(result.names, ['x-missing', 'missing']);
    assert.deepEqual(
      result.issues.map(({code, range}) => {
        assert.ok(range);
        return [code, source.slice(range.start, range.end)];
      }),
      [
        ['unknown-template-member', 'data-a'],
        ['unknown-template-member', 'data-b'],
        ['binding-type-unavailable', 'data-c'],
        ['binding-type-unavailable', 'data-d'],
        ['unknown-template-member', 'data-e'],
        ['unknown-template-member', 'data-f'],
        ['binding-type-unavailable', 'data-g'],
        ['binding-type-unavailable', 'data-h'],
        ['unknown-template-member', 'data-i'],
        ['unknown-template-member', 'data-j'],
      ]
    );
  });

  test(`${mode} keeps presence overrides for native text local to one session`, async (t) => {
    const source =
      imports +
      markup('<time ?datetime=${true}></time><time ?datetime=${1}></time>');
    const {registry} = await project(t, source, mode);
    const plain = createTemplateAnalysisSession(registry, {strict: true});
    const custom = createTemplateAnalysisSession(registry, {
      strict: true,
      htmlData: [{tag: 'time', attributes: [{name: 'datetime', values: 'v'}]}],
    });

    for (const session of [plain, custom, plain]) {
      const presence = session === custom;
      const result = await session.analyzeFile(fileName);
      assert.deepEqual(result.issues, []);
      assert.deepEqual(
        result.diagnostics.map(({source}) => source),
        presence
          ? ['no-incompatible-type-binding']
          : ['no-invalid-boolean-binding', 'no-invalid-boolean-binding']
      );
      const offset = source.indexOf('?datetime') + 2;
      const hover = await session.hover(fileName, offset);
      assert.equal(hover?.typeText, presence ? 'boolean' : 'string');
      assert.ok(hover.documentation);
      const toggles = await session.complete(fileName, offset);
      assert.equal(
        toggles.some(({label}) => label === 'datetime'),
        presence
      );
    }
  });

  test(`${mode} shares generated and supplemental presence evidence with markup features`, async (t) => {
    const source =
      imports +
      markup(
        '<div ?inert=${true} ?autofocus=${true}></div><video ?playsinline=${true}></video>' +
          '<iframe ?seamless=${true}></iframe><dialog ?open=${true}></dialog><script ?nomodule=${true}></script>' +
          '<ol ?compact=${true}></ol><ul ?compact=${true}></ul><object ?declare=${true}></object><hr ?noshade=${true}>'
      );
    const {registry, analyze} = await project(t, source, mode);

    for (const strict of [false, true]) {
      const result = await analyze({strict});
      assert.deepEqual(result.diagnostics, []);
      assert.deepEqual(result.issues, []);
    }

    const session = createTemplateAnalysisSession(registry, {strict: true});
    for (const match of source.matchAll(/\?(\w+)=/g)) {
      const name = match[1];
      const offset = match.index + 2;
      const hover = await session.hover(fileName, offset);
      assert.equal(hover?.typeText, 'boolean', name);
      const toggles = await session.complete(fileName, offset);
      assert.ok(
        toggles.some((item) => item.label === name && item.kind === 'toggle'),
        name
      );
    }
  });

  test(`${mode} distinguishes native event names from erroneous payloads`, async (t) => {
    const source =
      imports +
      [
        'declare global { interface HTMLElementEventMap { bad: NonexistentType } }',
        markup('<button @bad=${() => {}} @absent=${() => {}}></button>'),
      ].join('\n');
    const {registry, analyze} = await project(t, source, mode);
    const result = await analyze({
      strict: true,
      rules: {'no-unknown-event': 'error'},
    });

    assert.deepEqual(result.ids, ['no-unknown-event']);
    assert.deepEqual(result.names, ['absent']);
    assert.deepEqual(result.issues, []);

    const session = createTemplateAnalysisSession(registry, {
      strict: true,
      rules: {'no-unknown-event': 'error'},
    });
    const hover = await session.hover(fileName, source.indexOf('@bad') + 1);
    assert.equal(hover?.signature, '(event) @bad');
    assert.equal(hover?.typeText, undefined);
  });

  test(`${mode} retains session events when the platform event map is unavailable`, async (t) => {
    const source =
      imports +
      markup('<button @custom=${() => {}} @unknown=${() => {}}></button>');
    const {analyze} = await project(t, source, mode, {}, {lib: ['ESNext']});
    const result = await analyze({
      strict: true,
      rules: {'no-unknown-event': 'error'},
      htmlData: [{events: ['custom']}],
    });

    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.names, []);
    assert.deepEqual(result.codes, ['binding-type-unavailable']);
    assert.equal(
      result.issues[0]?.range?.start,
      source.indexOf('@unknown') + 1
    );
  });

  test(`${mode} offers native values independently of diagnostic recognition`, async (t) => {
    const source =
      imports +
      [
        'class Card extends LitElement {',
        '  static properties = {level: {attribute: "amount", type: String}};',
        '  declare level: 1 | 2;',
        '}',
        'customElements.define("x-card", Card);',
        markup(
          '<img loading=""><form method=""></form><link crossorigin=""><video preload=""></video><div loading=""></div><x-card amount=""></x-card>'
        ),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const session = createTemplateAnalysisSession(registry, {strict: true});
    const labels = async (name: string) => {
      const offset = source.indexOf(name) + name.length;
      return (await session.complete(fileName, offset)).map(({label}) => label);
    };

    assert.deepEqual(await labels('loading="'), ['eager', 'lazy']);
    assert.deepEqual(await labels('method="'), ['dialog', 'get', 'post']);
    assert.deepEqual(await labels('crossorigin="'), [
      'anonymous',
      'use-credentials',
    ]);
    assert.deepEqual(await labels('preload="'), ['auto', 'metadata', 'none']);
    assert.deepEqual(await labels('loading="'), ['eager', 'lazy']);
    const wrongElement =
      source.indexOf('<div loading="') + '<div loading="'.length;
    assert.deepEqual(
      (await session.complete(fileName, wrongElement)).map(({label}) => label),
      []
    );
    assert.deepEqual(await labels('amount="'), []);
  });

  test(`${mode} does not restore displaced component names from session HTML data`, async (t) => {
    const source =
      imports +
      [
        'class Card extends LitElement {',
        '  static properties = {',
        '    variant: {attribute: "appearance"},',
        '    hiddenValue: {attribute: false},',
        '  };',
        '  variant = "wide";',
        '  hiddenValue = true;',
        '}',
        'customElements.define("x-card", Card);',
        markup(
          '<x-card variant="wide" hiddenvalue="x"></x-card><x-card ></x-card><x-card ?></x-card>'
        ),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const htmlData = [
      {
        attributes: [
          {name: 'variant'},
          {name: 'hiddenvalue'},
          {name: 'tenant'},
          {name: 'sessionflag', values: 'v' as const},
        ],
      },
    ];
    const enabled = createTemplateAnalysisSession(registry, {
      strict: true,
      htmlData,
    });
    const disabled = createTemplateAnalysisSession(registry, {
      strict: true,
      rules: {'no-unknown-attribute': 'off'},
      htmlData,
    });

    assert.deepEqual(
      (await enabled.analyzeFile(fileName)).diagnostics.map(({range}) =>
        source.slice(range.start, range.end)
      ),
      ['variant', 'hiddenvalue']
    );
    assert.deepEqual((await disabled.analyzeFile(fileName)).diagnostics, []);

    const ordinaryOffset = source.indexOf('<x-card >') + '<x-card '.length;
    const toggleOffset = source.lastIndexOf('<x-card ?') + '<x-card ?'.length;
    for (const session of [enabled, disabled]) {
      const ordinary = (await session.complete(fileName, ordinaryOffset)).map(
        ({label}) => label
      );
      assert.ok(ordinary.includes('appearance'));
      assert.ok(ordinary.includes('tenant'));
      assert.ok(ordinary.includes('sessionflag'));
      assert.ok(!ordinary.includes('variant'));
      assert.ok(!ordinary.includes('hiddenvalue'));

      const toggle = (await session.complete(fileName, toggleOffset)).map(
        ({label}) => label
      );
      assert.ok(toggle.includes('sessionflag'));
      assert.ok(!toggle.includes('tenant'));
      assert.ok(!toggle.includes('variant'));
      assert.ok(!toggle.includes('hiddenvalue'));
    }
  });

  test(`${mode} merges session event names with specific presentation evidence`, async (t) => {
    const source =
      imports +
      [
        'const listener = () => {};',
        '/** @fires save - Saved changes. */',
        'class Card extends HTMLElement {}',
        'customElements.define("x-card", Card);',
        markup(
          '<button @click=${listener}></button><x-card @save=${listener} @custom=${listener}></x-card><button @></button><x-card @></x-card>'
        ),
      ].join('\n');
    const {registry, analyze} = await project(t, source, mode);
    const options = {
      strict: true,
      rules: {'no-unknown-event': 'error'},
      htmlData: [{events: ['click', 'save', 'custom']}],
    } as const;
    const result = await analyze(options);
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.issues, []);

    const session = createTemplateAnalysisSession(registry, options);
    const click = await session.hover(fileName, source.indexOf('@click') + 1);
    assert.equal(click?.typeText, 'PointerEvent');
    assert.ok(click?.documentation);
    const save = await session.hover(fileName, source.indexOf('@save') + 1);
    assert.equal(save?.documentation, 'Saved changes.');
    const custom = await session.hover(fileName, source.indexOf('@custom') + 1);
    assert.equal(custom?.signature, '(event) @custom');

    const nativeOffset = source.indexOf('<button @>') + '<button @'.length;
    const native = await session.complete(fileName, nativeOffset);
    const nativeClick = native.filter(({label}) => label === 'click');
    assert.equal(nativeClick.length, 1);
    assert.ok(nativeClick[0]?.documentation);

    const componentOffset = source.indexOf('<x-card @>') + '<x-card @'.length;
    const component = await session.complete(fileName, componentOffset);
    const componentSave = component.filter(({label}) => label === 'save');
    assert.equal(componentSave.length, 1);
    assert.equal(componentSave[0]?.documentation, 'Saved changes.');
    assert.deepEqual(componentSave[0]?.componentEvent, {tagName: 'x-card'});
    assert.ok(component.some(({label}) => label === 'custom'));
  });

  test(`${mode} warm native name completion avoids checker requests`, async (t) => {
    const source =
      imports +
      [
        markup('<input >'),
        markup('<button ></button>'),
        markup('<div ></div>'),
        markup('<img >'),
      ].join('\n');
    const registry = await createRegistrySession({
      mode: 'standalone',
      eagerness: mode,
      currentDirectory,
      rootFiles: [fileName],
      files: [{fileName, text: source}],
      compilerOptions: {strict: true, skipLibCheck: true},
      collectTiming: true,
    });
    t.onTestFinished(() => registry.dispose());
    const session = createTemplateAnalysisSession(registry);

    for (const tag of ['input', 'button', 'div', 'img']) {
      const offset = source.indexOf('<' + tag + ' ') + tag.length + 2;
      await session.complete(fileName, offset);
      await registry.resetTimingInfo();
      await session.complete(fileName, offset);
      assert.equal(
        (await registry.getTimingInfo()).totals.requestCount,
        0,
        tag
      );
    }
  });
}

for (const mode of modes) {
  test(`${mode} event name checks defer payload and skip DOM for custom positives`, async (t) => {
    const source =
      imports +
      [
        'const listener = () => {};',
        markup(
          '<button @click=${listener} @input=${listener} @blur=${listener} @focus=${listener} @mousedown=${listener}></button>'
        ),
      ].join('\n');
    const registry = await createRegistrySession({
      mode: 'standalone',
      eagerness: mode,
      currentDirectory,
      rootFiles: [fileName],
      files: [{fileName, text: source}],
      compilerOptions: {strict: true, skipLibCheck: true},
      collectTiming: true,
    });
    t.onTestFinished(() => registry.dispose());
    const options = {
      strict: true,
      rules: {'no-unknown-event': 'error'},
    } as const;
    const native = createTemplateAnalysisSession(registry, options);
    await native.analyzeFile(fileName);
    await registry.resetTimingInfo();
    await native.analyzeFile(fileName);
    assert.equal((await registry.getTimingInfo()).totals.requestCount, 6);

    const custom = createTemplateAnalysisSession(registry, {
      ...options,
      rules: {'no-unknown-event': 'error', 'no-unknown-tag-name': 'off'},
      htmlData: [{events: ['click', 'input', 'blur', 'focus', 'mousedown']}],
    });
    await custom.analyzeFile(fileName);
    await registry.resetTimingInfo();
    await custom.analyzeFile(fileName);
    const timing = await registry.getTimingInfo();
    assert.equal(timing.totals.requestCount, 1, JSON.stringify(timing));
  });

  test(`${mode} session tags preserve native and component documentation`, async (t) => {
    const source =
      imports +
      [
        '/** Session component. */',
        'class Card extends HTMLElement {}',
        'customElements.define("x-card", Card);',
        markup('<but'),
        markup('<x'),
      ].join('\n');
    const {registry} = await project(t, source, mode);
    const session = createTemplateAnalysisSession(registry, {
      htmlData: [
        {tag: 'button', attributes: [{name: 'custom'}]},
        {tag: 'x-session', attributes: [{name: 'custom'}]},
        {tag: 'x-card', attributes: [{name: 'custom'}]},
      ],
    });

    const nativeOffset = source.indexOf('<but') + '<but'.length;
    const native = (await session.complete(fileName, nativeOffset)).filter(
      ({label}) => label === 'button'
    );
    assert.equal(native.length, 1);
    assert.ok(native[0]?.documentation);

    const componentOffset = source.indexOf('<x') + '<x'.length;
    const component = await session.complete(fileName, componentOffset);
    const custom = component.filter(({label}) => label === 'x-session');
    assert.equal(custom.length, 1);
    const card = component.filter(({label}) => label === 'x-card');
    assert.equal(card.length, 1);
    assert.equal(card[0]?.documentation, 'Session component.');
  });
}
