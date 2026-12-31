import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Exercise the exact built entry in Node without Vitest's module transforms.
const [name, entryUrl] = process.argv.slice(2);
assert.ok(name && entryUrl);
if (name === 'vscode-extension') {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'vscode') {
        return {url: 'mock:vscode', shortCircuit: true};
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'mock:vscode') {
        return {
          format: 'module',
          source: [
            'export const commands = {};',
            'export const env = {};',
            'export const workspace = {};',
            'export const window = {};',
            'export const extensions = {}, languages = {}, ExtensionMode = {};',
            'export class CancellationTokenSource {}',
            'export class CodeAction {}',
            'export class CodeActionKind {}',
            'export class Disposable {}',
            'export class SnippetString {}',
            'export const CompletionItemKind = {}, DiagnosticSeverity = {};',
            'export class Color {}',
            'export class ColorInformation {}',
            'export class ColorPresentation {}',
            'export const TextDocumentChangeReason = {Undo: 1, Redo: 2};',
            'export class TextEdit {}',
            'export class WorkspaceEdit {}',
            'export class CompletionItem {}',
            'export class CompletionList {}',
            'export class Diagnostic {}',
            'export class FoldingRange {}',
            'export class Hover {}',
            'export class MarkdownString {}',
            'export class Position {}',
            'export class Range {}',
            'export class RelativePattern {}',
            'export class Uri {}',
            'export class TabInputText {}',
            'export class EventEmitter {}',
          ].join('\n'),
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });
  try {
    const extension = await import(entryUrl);
    assert.equal(typeof extension.activate, 'function');
    assert.equal(typeof extension.deactivate, 'function');
  } finally {
    hooks.deregister();
  }
} else {
  await import(entryUrl);
}
