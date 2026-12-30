import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {symlinkSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {test, type TestContext} from 'vitest';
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
import {createTestProject} from './project-builder.js';

const component = `import {ReactiveElement} from 'lit';
import {property} from 'lit/decorators.js';

export class SizeCard extends ReactiveElement {
  updates = 0;
  protected override updated() { this.updates++; }
  @property({type: Number}) readonly size: number = 0;
  @property({type: Number}) count = 0;
  @property({type: Number}) get fixed() { return 7; }
  @property({type: Number, noAccessor:true}) get locked() { return 8; }
  private total = 0;
  @property({type: Number, attribute:'units'})
  get amount(): string { return 'total=' + this.total; }
  set amount(value:number) { this.total = value; }
  @property({type: Number, converter:(s:string|null) => Number(s) * 2}) scale = 0;
  @property({attribute:false}) hiddenCount = 0;
  @property({type:Array}) items: readonly string[] = [];
  private active = false;
  get enabled():boolean { return this.active; }
  @property({type:Boolean,noAccessor:true}) set enabled(value:boolean) { this.active=value; }
}
customElements.define('size-card', SizeCard);
declare global { interface HTMLElementTagNameMap {'size-card':SizeCard} }`;
const compiler = join(
  import.meta.dirname,
  '../node_modules/typescript/bin/tsc'
);
const options = {
  module: 'NodeNext',
  target: 'ES2022',
  strict: true,
  skipLibCheck: true,
  experimentalDecorators: true,
  useDefineForClassFields: false,
};
const mismatch = 'no-incompatible-type-binding';
const noWrite = 'binding-type-unavailable';
const noConversion = 'attribute-conversion-unavailable';
const noMapping = 'unknown-template-member';

function buildCard(t: TestContext) {
  const {root, write} = createTestProject(t.onTestFinished);
  const pkg = 'app/node_modules/size-card';
  write('package.json', '{"type":"module"}');
  symlinkSync(
    join(import.meta.dirname, 'fixtures/reference/node_modules'),
    join(root, 'node_modules'),
    'dir'
  );
  write(
    pkg + '/package.json',
    '{"name":"size-card","type":"module","main":"./index.js","types":"./index.d.ts"}'
  );
  write('lib/index.ts', component);
  write(
    'lib/tsconfig.json',
    JSON.stringify({
      compilerOptions: {...options, declaration: true, outDir: join(root, pkg)},
    })
  );
  execFileSync(process.execPath, [compiler, '-p', 'lib'], {
    cwd: root,
    stdio: 'inherit',
  });
  return {root, write, js: join(root, pkg, 'index.js')};
}

test('TypeScript writes and Lit updates are independent evidence', (t) => {
  const {root, write} = buildCard(t);
  for (const entry of ['../lib/index.js', 'size-card']) {
    write(
      'app/direct.ts',
      [
        `import {SizeCard} from '${entry}';`,
        'const card = new SizeCard();',
        'card.size = 2;',
        'card.fixed = 2;',
        'card.locked = 2;',
        'card.amount = "2";',
        'card.count = 2; card.amount = 2; card.scale = 2;',
        'card.items = ["a"] as const; card.enabled = true; card.hiddenCount = 2;',
      ].join('\n')
    );
    write(
      'app/tsconfig.json',
      JSON.stringify({compilerOptions: {...options, noEmit: true}})
    );
    const result = spawnSync(
      process.execPath,
      [compiler, '-p', 'app', '--pretty', 'false'],
      {cwd: root, encoding: 'utf8'}
    );
    assert.equal(result.status, 2, result.stderr + result.stdout);
    assert.deepEqual(
      result.stdout
        .trim()
        .split('\n')
        .map((line) =>
          line.match(/direct\.ts\((\d+),\d+\): error (TS\d+)/)?.slice(1)
        ),
      [
        ['3', 'TS2540'],
        ['4', 'TS2540'],
        ['5', 'TS2540'],
        ['6', 'TS2322'],
      ],
      result.stdout
    );
  }

  // Node's DOM shim stores attributes but needs an explicit observed callback.
  const runner = write(
    'app/runtime.mjs',
    `
  import {SizeCard} from 'size-card';
  const results = {};
  for(const [name,alias = name,input=2,text='2'] of [
    ['size'],['count'],['fixed'],['locked'],['amount','units'],['scale'],
    ['hiddenCount','hiddencount'],['items','items',['a'],'["a"]'],['enabled','enabled',true,'']
  ]){
    const row = results[name] = [];
    for(const mode of ['attribute','property']){
      const card = new SizeCard();
      card.connectedCallback();
      await card.updateComplete;
      const before = card.updates;
      let error;
      try{
        if(mode==='attribute'){
          const old=card.getAttribute(alias);
          card.setAttribute(alias,text);
          if(SizeCard.observedAttributes.includes(alias)){
            card.attributeChangedCallback(alias,old,card.getAttribute(alias));
          }
        }else card[name]=input;
      }catch(e){error=e.name;}
      await card.updateComplete;
      row.push([card[name],card.updates-before,...(error?[error]:[])]);
      card.disconnectedCallback();
    }
  }
  console.log(JSON.stringify(results));
  `
  );
  assert.deepEqual(
    JSON.parse(execFileSync(process.execPath, [runner], {encoding: 'utf8'})),
    {
      size: [
        [2, 1],
        [2, 1],
      ],
      count: [
        [2, 1],
        [2, 1],
      ],
      fixed: [
        [7, 0],
        [7, 0],
      ],
      locked: [
        [8, 0, 'TypeError'],
        [8, 0, 'TypeError'],
      ],
      amount: [
        ['total=2', 1],
        ['total=2', 1],
      ],
      scale: [
        [4, 1],
        [2, 1],
      ],
      hiddenCount: [
        [0, 0],
        [2, 1],
      ],
      items: [
        [['a'], 1],
        [['a'], 1],
      ],
      enabled: [
        [true, 0],
        [true, 0],
      ],
    }
  );
});

const uses = [
  markup('<size-card .size=${2} size="2"></size-card>'),
  markup('<size-card .count=${2} count="2"></size-card>'),
  markup(
    '<size-card .fixed=${7} fixed="2" .locked=${8} locked="2"></size-card>'
  ),
  markup(
    '<size-card .amount=${2} units="2" ?enabled=${true} .enabled=${true}></size-card>'
  ),
  markup(
    '<size-card .scale=${2} scale="2" .hiddenCount=${2} .items=${["a"] as const}></size-card>'
  ),
  markup(
    '<size-card size="bad" fixed="bad" units="bad" .amount=${"2"}></size-card>'
  ),
  markup('<size-card .count=${"bad"}></size-card>'),
].join('\n');

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' distinguishes source, installed and declaration-only writes',
    async (t) => {
      const {root, write, js} = buildCard(t);
      const configFileName = write(
        'app/tsconfig.json',
        JSON.stringify({compilerOptions: options})
      );
      for (const kind of ['source', 'installed', 'absent']) {
        if (kind === 'absent') unlinkSync(js);
        const hasMetadata = kind !== 'absent';
        const text =
          "import {html} from 'lit';\nimport '" +
          (kind === 'source' ? '../lib/index.js' : 'size-card') +
          "';\n" +
          uses;
        const file = write('app/use.ts', text);
        const registry = await createRegistrySession({
          mode: 'consumer',
          configFileName,
          eagerness: mode,
        });
        try {
          const session = createTemplateAnalysisSession(registry);
          const result = await session.analyzeFile(file);
          assert.deepEqual(
            result.diagnostics.map(({range, source}) => [
              text.slice(range.start, range.end),
              source,
            ]),
            [
              ...(hasMetadata ? [['units', mismatch]] : []),
              ['amount', mismatch],
              ['count', mismatch],
            ],
            kind
          );
          const mapped = hasMetadata ? noConversion : noMapping;
          assert.deepEqual(
            result.issues.map(({range, code}) => [
              range && text.slice(range.start, range.end),
              code,
            ]),
            [
              ['size', noWrite],
              ['size', mapped],
              ...(!hasMetadata ? [['count', noMapping]] : []),
              ['fixed', noWrite],
              ['fixed', mapped],
              ['locked', noWrite],
              ['locked', mapped],
              ...(!hasMetadata
                ? [
                    ['units', noMapping],
                    ['enabled', noMapping],
                  ]
                : []),
              ['scale', mapped],
              ['size', mapped],
              ['fixed', mapped],
              ...(!hasMetadata ? [['units', noMapping]] : []),
            ],
            kind
          );
          const record = registry.current()?.byTagName('size-card');
          assert.ok(record);
          const mapping = record.memberConfigurations?.find(
            (c) => c.memberName === 'amount'
          );
          assert.deepEqual(
            mapping?.attribute,
            hasMetadata ? {kind: 'explicit', name: 'units'} : undefined
          );
          const offset = text.indexOf('.size') + 1;
          for (const labels of [
            (await session.complete(file, offset)).map((item) => item.label),
            (await session.completeProperties(file, offset)).map(
              (item) => item.name
            ),
          ]) {
            assert.ok(labels.includes('count'), kind);
            for (const name of ['size', 'locked', 'fixed'])
              assert.ok(!labels.includes(name), name);
          }
          if (!hasMetadata) continue;
          assert.equal(
            mapping?.origin,
            kind === 'source' ? 'decorator' : 'compiled-decorator'
          );
          assert.deepEqual(
            record.memberConfigurations?.find(
              (c) => c.memberName === 'hiddenCount'
            )?.attribute,
            {kind: 'disabled'}
          );
          const position = text.indexOf('units=') + 1;
          const hover = await session.hover(file, position);
          assert.equal(hover?.signature, '(attribute) units: string');
          const definition = await session.definition(file, position);
          assert.ok(definition && 'identifierRange' in definition.target);
          const anchor = definition.target.identifierRange;
          assert.ok(anchor);
          assert.equal(anchor.end - anchor.start, 'amount'.length);
          const target = await registry.memberWriteType(
            record.declarationEvidence.id,
            'amount'
          );
          assert.equal(target?.text, 'number');
          for (const name of ['size', 'fixed', 'locked']) {
            assert.equal(
              await registry.memberWriteType(
                record.declarationEvidence.id,
                name
              ),
              undefined
            );
          }
          if (kind === 'source') {
            assert.deepEqual(
              (await session.analyzeFile(join(root, 'lib/index.ts')))
                .diagnostics,
              []
            );
          }
        } finally {
          await registry.dispose();
        }
      }
    }
  );
}
const decorator = "import {property as prop,state} from 'lit/decorators.js';\n";
for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode +
      ' invalidates an inherited accessor alias and its configured options',
    async (t) => {
      const base =
        imports +
        decorator +
        `
    const options = {attribute:'units',type:Number};
    export class Base extends LitElement {
      @prop(options) get amount(){return '0'}
      set amount(v:number){}
      @state() protected get internal(){return 1}
      @prop({attribute:false}) get hidden(){return 1}
    }`;
      const source =
        imports +
        "import {Base} from './base.js';\nclass Card extends Base {} customElements.define('x-card', Card);\n" +
        markup('<x-card units="bad" cost="bad"></x-card>');
      const create = (text: string) =>
        project(
          t,
          source,
          mode,
          {'base.ts': text},
          {experimentalDecorators: true}
        );
      const {analyze, registry} = await create(base);
      const resident = createTemplateAnalysisSession(registry);
      const active = async () =>
        (await resident.analyzeFile(fileName)).diagnostics.map((d) =>
          source.slice(d.range.start, d.range.end)
        );
      const snapshot = async (p: {
        registry: typeof registry;
        analyze: typeof analyze;
      }) => {
        const result = await p.analyze();
        const record = p.registry.current()?.byTagName('x-card');
        assert.ok(record);
        return {
          attributes: record.declaration.attributes?.map((a) => a.name) ?? [],
          names: result.names,
          codes: result.codes,
          ids: result.ids,
        };
      };
      const previous = await snapshot({analyze, registry});
      assert.deepEqual(previous.attributes, ['units']);
      assert.deepEqual(previous.names, ['units']);
      assert.deepEqual(await active(), previous.names);
      const before = registry.current()?.byTagName('x-card');
      for (const [text, name, invalid = name] of [
        [base.replace("'units'", "'cost'"), 'cost'],
        [
          base
            .replace('type:Number', 'type:String')
            .replace('v:number', 'v:string'),
          'units',
          '',
        ],
        [
          base
            .replace('type:Number', 'type:String')
            .replace('v:number', "v:'ok'"),
          'units',
        ],
        [base.replace('v:number', 'v:1'), 'units'],
        [base.replace('@prop(options)', '@prop({attribute:false})'), undefined],
        [base.replace('@prop(options)', ''), undefined],
        [base, 'units'],
      ] as const) {
        await registry.update([
          {fileName: join(currentDirectory, 'src/base.ts'), text},
        ]);
        const received = await active();
        const updated = await snapshot({analyze, registry});
        assert.deepEqual(received, updated.names);
        assert.deepEqual(updated, await snapshot(await create(text)));
        assert.deepEqual(updated.attributes, name ? [name] : []);
        assert.deepEqual(updated.names, invalid ? [invalid] : []);
      }
      assert.deepEqual(
        before?.declaration.attributes?.map((a) => a.name),
        ['units']
      );
    }
  );
  test(
    mode + ' rejects unsupported accessor decorations as mapping evidence',
    async (t) => {
      const source =
        imports +
        decorator +
        `
   function local(...args:unknown[]){return (...args:unknown[])=>{}}
   class Card extends LitElement {
     @local({type: Number}) get foreign(){return 1;}
     @prop({type: Number}) static get level(){return 1;}
     @prop({type: Number}) get ['computed'](){return 1;}
     @prop({attribute:'first'}) get ambiguous(){return 1;}
     @prop({attribute:'last'}) set ambiguous(value:number){}
     @prop({type:Number}) get real(){return 1;}
   }
   customElements.define('x-card',Card);
   ` +
        markup('<x-card real="bad"></x-card>');
      for (const experimentalDecorators of [true, false]) {
        const {registry, analyze} = await project(
          t,
          source,
          mode,
          {},
          {experimentalDecorators}
        );
        await analyze();
        const record = registry.current()?.byTagName('x-card');
        assert.ok(record);
        assert.deepEqual(
          record.declaration.attributes?.map((a) => a.name) ?? [],
          experimentalDecorators ? ['real'] : []
        );
      }
    }
  );
  test(
    mode +
      ' checks inbound configuration against public setters in both orders',
    async (t) => {
      for (const origin of ['static', 'decorator']) {
        const source =
          imports +
          decorator +
          `
    class Pair extends LitElement {
    ${origin === 'static' ? 'static override properties = {good: {type:Number}, bad:{type:String}, locked:{type:String}};' : ''}
    ${origin === 'decorator' ? '@prop({type:Number})' : ''} get good():string {return '';}
    set good(value:number){}
    ${origin === 'decorator' ? '@prop({type:String})' : ''} set bad(value:number){}
    get bad():string {return '';}
    ${origin === 'decorator' ? '@prop({type:String})' : ''} get locked():number {return 1;}
    private set locked(value:number){}
    private static good = 1;
    private static bad = 1;
    }
    customElements.define('x-pair',Pair);`;
        const {analyze} = await project(
          t,
          source,
          mode,
          {},
          {experimentalDecorators: true}
        );
        const result = await analyze({
          rules: {'no-property-visibility-mismatch': 'warn'},
        });
        assert.deepEqual(result.ids, ['no-incompatible-property-type']);
        assert.deepEqual(result.names, ['String']);
        assert.equal(
          result.diagnostics[0].range.start,
          source.indexOf('String')
        );
        assert.equal(
          result.diagnostics[0].message,
          "The String converter does not match 'bad'."
        );
      }
    }
  );
}

test('declarations share converter lookups with bindings in the same read', async (t) => {
  const count = 16;
  const text =
    imports +
    decorator +
    Array.from(
      {length: count},
      (_, i) => `
    class Counter${i} extends LitElement {
      @prop({type:Number}) get value():string{return "";}
      set value(input:number){}
    }
    customElements.define('x-counter-${i}', Counter${i});
    ${markup(`<x-counter-${i} value="bad"></x-counter-${i}>`)}`
    ).join('\n');
  const registry = await createRegistrySession({
    mode: 'standalone',
    eagerness: 'lazy',
    currentDirectory,
    rootFiles: [fileName],
    files: [{fileName, text}],
    compilerOptions: {
      strict: true,
      experimentalDecorators: true,
      skipLibCheck: true,
    },
    collectTiming: true,
  });
  t.onTestFinished(() => registry.dispose());
  async function requests(level: 'off' | 'error') {
    const session = createTemplateAnalysisSession(registry, {
      rules: {'no-incompatible-property-type': level},
    });
    await session.analyzeFile(fileName);
    await registry.resetTimingInfo();
    const result = await session.analyzeFile(fileName);
    assert.deepEqual(
      result.diagnostics.map((item) => item.source),
      Array(count).fill(mismatch)
    );
    assert.deepEqual(result.issues, []);
    return (await registry.getTimingInfo()).totals.requestCount;
  }
  const bindings = await requests('off');
  const both = await requests('error');
  // A shared mapping must not add one sequential checker request per declaration.
  assert.ok(both - bindings < count, `${bindings} to ${both} requests`);
});

for (const mode of ['lazy', 'eager'] as const) {
  test(
    mode + ' does not publish internal accessors as property choices',
    async (t) => {
      const source =
        imports +
        decorator +
        `
    class Control extends LitElement {
      @state() protected get internal(){return 1}
      @prop({attribute:'private-value',type:Number}) private get secret(){return 1}
      private set secret(v:number){}
      @prop({type:Number}) get locked(){return 1}
      private set locked(v:number){}
      @prop({attribute:"outside",type:String}) get restricted():number{return 1}
      protected set restricted(v:number){}
      protected set earlier(v:number){}
      @prop({attribute:"earlier-value",type:String}) get earlier():number{return 1}
      @prop({type:Number}) count = 0;
    }
    customElements.define('x-control',Control);
    ` +
        markup('<x-control .></x-control>');
      const {registry, analyze} = await project(
        t,
        source,
        mode,
        {},
        {experimentalDecorators: true}
      );
      const result = await analyze({
        rules: {'no-property-visibility-mismatch': 'warn'},
      });
      assert.deepEqual(result.names, ['secret']);
      const session = createTemplateAnalysisSession(registry);
      const position = source.indexOf(' .>') + 2;
      for (const choices of [
        (await session.complete(fileName, position)).map((c) => c.label),
        (await session.completeProperties(fileName, position)).map(
          (c) => c.name
        ),
      ]) {
        assert.deepEqual(
          choices.filter((c) =>
            [
              'internal',
              'secret',
              'locked',
              'restricted',
              'earlier',
              'count',
            ].includes(c)
          ),
          ['count']
        );
      }
      const names = registry
        .current()
        ?.byTagName('x-control')
        ?.declaration.attributes?.map((a) => a.name);
      for (const name of ['private-value', 'outside', 'earlier-value'])
        assert.ok(names?.includes(name), name);
    }
  );
  test(
    mode + ' uncertain accessor decorators mask only their own base alias',
    async (t) => {
      for (const override of [
        '@other @prop({attribute:false}) override get value(){return 1} override set value(x:number){}',
        '@prop({attribute:"first"}) override get value(){return 1} @prop({attribute:"last"}) override set value(x:number){}',
        '@prop({attribute:false}) override get ["value"](){return 1} override set value(x:number){}',
      ]) {
        const source =
          imports +
          decorator +
          `
        function other(){}
        class Base extends LitElement {
          @prop({type:Number,attribute:'old'}) get value(){return 1}
          set value(x:number){}
          @prop({type:Number}) sibling = 0;
        }
        class Child extends Base {${override}}
        customElements.define('x-child',Child);
      ` +
          markup('<x-child old="bad" sibling="bad"></x-child>');
        const {registry, analyze} = await project(
          t,
          source,
          mode,
          {},
          {experimentalDecorators: true}
        );
        const result = await analyze();
        assert.deepEqual(result.names, ['sibling'], override);
        const record = registry.current()?.byTagName('x-child');
        assert.deepEqual(
          record?.declaration.attributes?.map((a) => a.name),
          ['sibling']
        );
        assert.equal(
          record?.memberConfigurations?.find((c) => c.memberName === 'value')
            ?.attribute.kind,
          'unresolved'
        );
      }
    }
  );
}
