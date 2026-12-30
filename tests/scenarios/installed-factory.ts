export const pkg = 'node_modules/marks/';
export const header = `
import {AsyncDirective as Base, type Part, type PartInfo} from 'lit/async-directive.js';
import {noChange as retain} from 'lit';
declare class Observe extends Base {
  constructor(info: PartInfo);
  update(part: Part, args: []): typeof retain;
  render(): symbol;
}
export declare const watch: () => import('lit-html/directive.js').DirectiveResult<typeof Observe>;
`;
export const guard = 'if (info.type !== Kind.ELEMENT) throw new Error();';
export const implementation = `
import {AsyncDirective as Base, directive as make, PartType as Kind} from 'lit/async-directive.js';
import {noChange as retain} from 'lit';
var Observe = class Observe extends Base {
  constructor(info) {
    super(info);
    this.ids = new Set();
    ${guard}
    this.handle = this.refresh.bind(this);
  }
  static subscribe(observer) {}
  refresh() {}
  update(part, args) {
    if (!this.isConnected) return retain;
    if (part.type !== Kind.ELEMENT) throw new Error();
    Observe.subscribe(this);
    return retain;
  }
  render() { return retain; }
};
var watch = make(Observe);
export {watch};
`;
export const repaired = header.replace(
  'lit-html/directive.js',
  'lit/directive.js'
);
export const barrel = "import {watch} from './leaf.js'; export {watch};";
export const manifest = JSON.stringify({
  type: 'module',
  name: 'marks',
  version: '1.0.0',
  exports: {
    './all': {types: './main.d.ts', default: './main.js'},
    './one': {types: './leaf.d.ts', import: './leaf.js'},
  },
});

export const files = {
  'package.json': manifest,
  'main.d.ts': "export * from './nested.js';",
  'nested.d.ts': "export * from './leaf.js';",
  'main.js': barrel,
  'leaf.d.ts': header,
  'leaf.js': implementation,
};
