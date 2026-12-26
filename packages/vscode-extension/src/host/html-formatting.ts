import type {SourceRange, TemplateEdit} from '@ts7-lit-analyzer/analyzer-core';
import type {
  DocumentFormattingParams,
  ExtensionAPI,
  Range,
  TextEdit,
} from 'typescript/vscode';
import {Disposable, Position, Uri, workspace, type TextDocument} from 'vscode';
import type {EditorAnalysisCoordinator} from './coordinator.js';
import {isSupported} from './documents.js';

function sourceRange(
  document: TextDocument,
  range: Range
): SourceRange | undefined {
  function offset({line, character}: Range['start']) {
    if (
      !Number.isSafeInteger(line) ||
      !Number.isSafeInteger(character) ||
      line < 0 ||
      character < 0 ||
      line >= document.lineCount
    ) {
      return;
    }

    const point = new Position(line, character);
    const value = document.offsetAt(point);
    return document.positionAt(value).isEqual(point) ? value : undefined;
  }

  const start = offset(range.start);
  const end = offset(range.end);
  if (start === undefined || end === undefined || start > end) {
    return;
  }

  return {start, end};
}

/** The client owns cancellation and application. A captured callback can
 * still run after disposal, even with a newly connected server. */
export function registerHtmlFormatting(
  api: Partial<Pick<ExtensionAPI, 'registerLspMiddleware'>>,
  owner: Pick<EditorAnalysisCoordinator, 'formatting'>
) {
  if (!api.registerLspMiddleware) {
    return;
  }

  let disposed = false;

  async function combine(
    original: TextEdit[] | null,
    params: DocumentFormattingParams,
    selection?: Range
  ) {
    if (disposed || !Array.isArray(original)) {
      return original;
    }

    try {
      const uri = Uri.parse(params.textDocument.uri).toString(true);
      const document = workspace.textDocuments.find(
        (item) => item.uri.toString(true) === uri
      );
      if (!document || document.isClosed || !isSupported(document)) {
        return original;
      }

      const version = document.version;
      const request = owner.formatting(document.uri, version);
      if (!request) {
        return original;
      }

      const range = selection && sourceRange(document, selection);
      if (selection && !range) {
        return original;
      }

      const concurrentEdits: TemplateEdit[] = [];
      for (const edit of original) {
        const offsets = sourceRange(document, edit.range);
        if (!offsets) {
          return original;
        }

        concurrentEdits.push({range: offsets, newText: edit.newText});
      }

      const {tabSize, insertSpaces} = params.options;
      const edits = await request.format({
        tabSize,
        insertSpaces,
        ...(range && {range}),
        concurrentEdits,
      });
      if (
        !edits.length ||
        disposed ||
        document.isClosed ||
        document.version !== version ||
        !request.current()
      ) {
        return original;
      }

      const point = (offset: number) => {
        const {line, character} = document.positionAt(offset);
        return {line, character};
      };
      return original.concat(
        edits.map(({range: {start, end}, newText}) => ({
          range: {start: point(start), end: point(end)},
          newText,
        }))
      );
    } catch {
      return original;
    }
  }

  const subscriptions: Disposable[] = [];
  try {
    subscriptions.push(
      api.registerLspMiddleware('textDocument/formatting', (result, {params}) =>
        combine(result, params)
      )
    );
    subscriptions.push(
      api.registerLspMiddleware(
        'textDocument/rangeFormatting',
        (result, {params}) =>
          params.range ? combine(result, params, params.range) : result
      )
    );
  } catch {
    // Older clients may have a middleware registry without both methods.
    disposed = true;
    Disposable.from(...subscriptions).dispose();
    return;
  }

  return Disposable.from(
    new Disposable(() => {
      disposed = true;
    }),
    ...subscriptions
  );
}
