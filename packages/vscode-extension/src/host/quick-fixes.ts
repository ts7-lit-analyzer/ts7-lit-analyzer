import {randomUUID} from 'node:crypto';
import type {
  MarkupCodeAction,
  SourceRange,
} from '@ts7-lit-analyzer/analyzer-core';
import {
  CancellationTokenSource,
  CodeAction,
  CodeActionKind,
  Range,
  window,
  type CancellationToken,
  type CodeActionContext,
  type CodeActionProvider,
  type Diagnostic,
  type DiagnosticCollection,
  type TextDocument,
  type TextEditor,
} from 'vscode';
import type {EditorAnalysisCoordinator} from './coordinator.js';
import {isSupported} from './documents.js';

export const applyQuickFix = '_ts7LitAnalyzer.applyMarkupQuickFix';

interface IssuedAction {
  document: TextDocument;
  current: () => boolean;
  edits: MarkupCodeAction['edits'];
  registration?: {action: MarkupCodeAction; diagnostic: Diagnostic};
}

type Query = (
  document: TextDocument,
  token: CancellationToken,
  range: SourceRange,
  render: (actions: readonly MarkupCodeAction[]) => CodeAction[]
) => Promise<CodeAction[] | undefined>;

function matches(a: Diagnostic, b: Diagnostic) {
  return (
    a.source === b.source &&
    a.code === b.code &&
    a.range.isEqual(b.range) &&
    a.message === b.message &&
    a.severity === b.severity
  );
}

function sourceRange(document: TextDocument, range: SourceRange) {
  return new Range(
    document.positionAt(range.start),
    document.positionAt(range.end)
  );
}

const capacity = 256;

export class MarkupQuickFixes implements CodeActionProvider {
  private readonly issued = new Map<string, IssuedAction>();
  private readonly owner: () => EditorAnalysisCoordinator | undefined;
  private readonly diagnostics: DiagnosticCollection;
  private readonly query: Query;
  private session = Symbol();

  constructor(
    owner: () => EditorAnalysisCoordinator | undefined,
    diagnostics: DiagnosticCollection,
    query: Query
  ) {
    this.owner = owner;
    this.diagnostics = diagnostics;
    this.query = query;
  }

  provideCodeActions(
    document: TextDocument,
    range: Range,
    context: CodeActionContext,
    token: CancellationToken
  ) {
    if (
      token.isCancellationRequested ||
      document.isClosed ||
      !isSupported(document) ||
      (context.only && !context.only.contains(CodeActionKind.QuickFix)) ||
      !context.diagnostics.length
    ) {
      return;
    }

    const {uri, version} = document;
    const published = this.diagnostics.get(uri);
    const relevant = published?.filter(
      (item) =>
        item.range.intersection(range) &&
        context.diagnostics.some((d) => matches(item, d))
    );
    if (!relevant?.length) {
      return;
    }

    const owner = this.owner();
    if (!owner) {
      return;
    }

    const session = this.session;
    const valid = owner.featureGuard(uri);
    const current = () =>
      session === this.session &&
      owner === this.owner() &&
      !document.isClosed &&
      version === document.version &&
      valid();
    if (!current()) {
      return;
    }

    const selection = {
      start: document.offsetAt(range.start),
      end: document.offsetAt(range.end),
    };
    return this.query(document, token, selection, (actions) => {
      const result: CodeAction[] = [];
      if (token.isCancellationRequested || !current()) {
        return result;
      }

      for (const action of actions) {
        const span = sourceRange(document, action.range);
        const diagnostic = relevant.find(
          (item) => item.code === action.source && item.range.isEqual(span)
        );
        if (!diagnostic) {
          continue;
        }

        const id = randomUUID();
        if (this.issued.size >= capacity) {
          this.issued.delete(this.issued.keys().next().value!);
        }

        this.issued.set(id, {
          document,
          current,
          edits: action.edits,
          ...(action.registrationRevision && {
            registration: {action, diagnostic},
          }),
        });
        const item = new CodeAction(action.title, CodeActionKind.QuickFix);
        item.diagnostics = [diagnostic];
        item.command = {
          command: applyQuickFix,
          title: action.title,
          arguments: [id],
        };
        result.push(item);
        if (result.length === capacity) {
          break;
        }
      }

      return result;
    });
  }

  execute(...args: unknown[]) {
    const [id] = args;
    if (args.length !== 1 || typeof id !== 'string') {
      return;
    }

    const action = this.issued.get(id);
    this.issued.delete(id);
    const editor = window.activeTextEditor;
    if (
      !action ||
      !editor ||
      editor.document !== action.document ||
      !action.current()
    ) {
      return;
    }

    if (action.registration)
      return this.recheck(editor, action, action.registration);
    return this.apply(editor, action);
  }

  private async recheck(
    editor: TextEditor,
    issued: IssuedAction,
    {action, diagnostic}: NonNullable<IssuedAction['registration']>
  ) {
    const source = new CancellationTokenSource();
    let applied: Thenable<boolean> | undefined;
    try {
      await this.query(
        issued.document,
        source.token,
        action.range,
        (actions) => {
          const current = actions.find(
            (candidate) =>
              candidate.source === action.source &&
              candidate.range.start === action.range.start &&
              candidate.range.end === action.range.end &&
              candidate.registrationRevision === action.registrationRevision &&
              candidate.title === action.title
          );
          if (
            current &&
            this.diagnostics
              .get(issued.document.uri)
              ?.some((d) => matches(d, diagnostic)) &&
            issued.current()
          ) {
            applied = this.apply(editor, {...issued, edits: current.edits});
          }
          return [];
        }
      );
      return applied;
    } finally {
      source.dispose();
    }
  }

  private apply(editor: TextEditor, action: IssuedAction) {
    // VS Code captures the version before entering this synchronous builder.
    return editor.edit((builder) => {
      if (
        window.activeTextEditor !== editor ||
        editor.document !== action.document ||
        !action.current()
      ) {
        return;
      }

      for (const edit of action.edits) {
        builder.replace(sourceRange(action.document, edit.range), edit.newText);
      }
    });
  }

  clear(uri: string) {
    for (const [id, action] of this.issued) {
      if (action.document.uri.toString(true) === uri) {
        this.issued.delete(id);
      }
    }
  }

  reset() {
    this.session = Symbol();
    this.issued.clear();
  }
}
