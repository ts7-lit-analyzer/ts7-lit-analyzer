import type {ExtensionAPI, VSOnAutoInsertResponseItem} from 'typescript/vscode';
import {
  Disposable,
  SnippetString,
  Uri,
  window,
  workspace,
  type Position,
  type TextEditor,
} from 'vscode';
import type {EditorAnalysisCoordinator} from './coordinator.js';
import {isSupported} from './documents.js';

interface Insertion {
  editor: TextEditor;
  version: number;
  position: Position;
  offset: number;
  current(): boolean;
  caret: ReturnType<typeof Promise.withResolvers<void>>;
  controller: AbortController;
  timeout: ReturnType<typeof setTimeout>;
}

function atCaret({editor, position}: Insertion) {
  return (
    editor.selections.length === 1 &&
    editor.selection.isEmpty &&
    editor.selection.active.isEqual(position)
  );
}

/** Native Preview owns the preference, request cancellation, version check and insertion. */
export function registerTagClosing(
  api: Partial<Pick<ExtensionAPI, 'registerLspMiddleware'>>,
  owner: Pick<
    EditorAnalysisCoordinator,
    'markupEditGuard' | 'feature' | 'featureGuard'
  >
): Disposable | undefined {
  let pending: Insertion | undefined;

  function cancel() {
    if (pending) {
      clearTimeout(pending.timeout);
      pending.controller.abort();
      pending.caret.resolve();
      pending = undefined;
    }
  }

  async function answer(
    edit: Insertion
  ): Promise<VSOnAutoInsertResponseItem | null> {
    const {editor, version, offset, controller, position} = edit;
    const {document} = editor;
    const current = () =>
      pending === edit &&
      editor === window.activeTextEditor &&
      !document.isClosed &&
      document.version === version &&
      atCaret(edit) &&
      edit.current();

    // Document changes can precede their associated selection change.
    if (!atCaret(edit)) {
      await edit.caret.promise;
    }

    if (!current()) {
      return null;
    }

    const result = await owner.feature(
      document.uri,
      version,
      controller.signal,
      async (project, signal) => {
        const close = await project.templates.closingTag(
          document.fileName,
          offset,
          {signal}
        );
        return {close, valid: owner.featureGuard(document.uri)};
      }
    );

    if (!result?.close || !current() || !result.valid()) {
      return null;
    }

    const {line, character} = position;
    const point = {line, character};
    const snippet = new SnippetString()
      .appendTabstop(0)
      .appendText(result.close.newText);
    return {
      _vs_textEditFormat: 2,
      _vs_textEdit: {
        range: {start: point, end: point},
        newText: snippet.value,
      },
    };
  }

  let middleware: Disposable | undefined;
  try {
    middleware = api.registerLspMiddleware?.(
      'textDocument/_vs_onAutoInsert',
      async (result, {params}) => {
        const edit = pending;
        if (
          !edit ||
          params._vs_ch !== '>' ||
          params._vs_position.line !== edit.position.line ||
          params._vs_position.character !== edit.position.character ||
          Uri.parse(params._vs_textDocument.uri).toString(true) !==
            edit.editor.document.uri.toString(true)
        ) {
          return result;
        }

        try {
          return result ?? (await answer(edit));
        } finally {
          if (pending === edit) {
            cancel();
          }
        }
      }
    );
  } catch {
    // Older extensions may expose the registry without this method.
    return;
  }

  if (!middleware) {
    return;
  }

  return Disposable.from(
    middleware,
    new Disposable(cancel),
    workspace.onDidChangeTextDocument(({document, contentChanges, reason}) => {
      const editor = window.activeTextEditor;
      if (!contentChanges.length || editor?.document !== document) {
        return;
      }

      cancel();
      const [edit] = contentChanges;
      if (
        reason ||
        contentChanges.length !== 1 ||
        !edit ||
        edit.text !== '>' ||
        edit.rangeLength ||
        !isSupported(document) ||
        editor.selections.length !== 1 ||
        !editor.selection.isEmpty
      ) {
        return;
      }

      const offset = edit.rangeOffset + 1;
      const position = document.positionAt(offset);
      if (
        !editor.selection.active.isEqual(edit.range.start) &&
        !editor.selection.active.isEqual(position)
      ) {
        return;
      }

      const current = owner.markupEditGuard(document, edit.rangeOffset);
      if (!current) {
        return;
      }

      pending = {
        editor,
        version: document.version,
        position,
        offset,
        current,
        caret: Promise.withResolvers<void>(),
        controller: new AbortController(),
        timeout: setTimeout(cancel, 5000),
      };
    }),
    window.onDidChangeTextEditorSelection(({textEditor}) => {
      if (pending?.editor === textEditor) {
        if (atCaret(pending)) {
          pending.caret.resolve();
        } else {
          cancel();
        }
      }
    }),
    window.onDidChangeActiveTextEditor(cancel),
    workspace.onDidCloseTextDocument((document) => {
      if (pending?.editor.document === document) {
        cancel();
      }
    })
  );
}
