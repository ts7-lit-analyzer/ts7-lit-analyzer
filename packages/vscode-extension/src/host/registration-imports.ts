import type {MarkupCompletion} from '@ts7-lit-analyzer/analyzer-core';
import {
  window,
  workspace,
  TextDocumentChangeReason,
  type CancellationToken,
  type CompletionItem,
  type TextDocument,
} from 'vscode';
import type {EditorAnalysisCoordinator} from './coordinator.js';

export const applyTagImport = '_ts7LitAnalyzer.applyTagImport';

interface Selection {
  owner: EditorAnalysisCoordinator;
  project: NonNullable<ReturnType<EditorAnalysisCoordinator['initialOwner']>>;
  document: TextDocument;
  item: MarkupCompletion;
  version: number;
  pending?: ReturnType<typeof lookup>;
  accepted: boolean;
  previews: number;
  shown?: MarkupCompletion['dependency'];
}

function lookup(selection: Selection, offset: number) {
  const {document, owner, item} = selection;
  const version = document.version;
  const controller = new AbortController();
  const result = owner
    .completion(
      document.uri,
      version,
      offset,
      controller.signal,
      undefined,
      item.label
    )
    .then((answer) => {
      if (controller.signal.aborted || !answer?.valid()) return;
      const match = answer.items.find(
        (entry) =>
          entry.label === item.label && entry.range.start === item.range.start
      );
      if (match?.registration?.identity !== item.registration?.identity) return;
      return match && {match, valid: answer.valid};
    })
    .catch((error: unknown) => {
      if (
        !controller.signal.aborted &&
        document.version === version &&
        !document.isClosed
      )
        throw error;
      return undefined;
    });
  return {version, controller, result};
}

export class RegistrationImports {
  private readonly selections = new WeakMap<object, Selection>();
  private readonly current: () => EditorAnalysisCoordinator | undefined;
  constructor(current: () => EditorAnalysisCoordinator | undefined) {
    this.current = current;
  }

  attach(
    document: TextDocument,
    item: MarkupCompletion,
    completion: CompletionItem
  ) {
    const owner = this.current();
    if (!owner || !item.registration) return;
    const project = owner.initialOwner(document.uri);
    if (!project || project.deferred) return;
    const key = {};
    const selection = {
      owner,
      project,
      document,
      item,
      version: document.version,
      accepted: false,
      previews: 0,
    };
    this.selections.set(key, selection);
    this.selections.set(completion, selection);
    completion.command = {
      command: applyTagImport,
      title: 'Import tag registration',
      arguments: [key],
    };
  }

  async resolve(completion: CompletionItem, token: CancellationToken) {
    const selection = this.selections.get(completion);
    if (!selection || token.isCancellationRequested) return completion;
    const {document, owner, item, version} = selection;
    if (
      document.isClosed ||
      this.current() !== owner ||
      owner.initialOwner(document.uri) !== selection.project ||
      version !== document.version
    )
      return completion;
    const pending = (selection.pending ??= lookup(selection, item.range.end));
    selection.previews++;
    const subscription = token.onCancellationRequested(() => {
      selection.previews--;
      // Closing the widget can cancel preview just before the command arrives.
      setTimeout(() => {
        if (
          !selection.accepted &&
          selection.previews === 0 &&
          selection.pending === pending
        ) {
          pending.controller.abort();
          delete selection.pending;
        }
      }, 300);
    });
    try {
      const answer = await pending.result;
      const route = answer?.match.dependency;
      if (
        route?.specifier &&
        answer?.valid() &&
        this.current() === owner &&
        document.version === version &&
        !token.isCancellationRequested
      ) {
        selection.shown = route;
        completion.detail =
          route.specifier +
          (route.evidence === 'map' ? ' (inferred from types)' : '');
      }
      return completion;
    } finally {
      if (!token.isCancellationRequested) selection.previews--;
      subscription.dispose();
    }
  }

  async execute(...args: unknown[]) {
    const [key] = args;
    if (args.length !== 1 || !key || typeof key !== 'object') return;
    const selection = this.selections.get(key);
    this.selections.delete(key);
    if (!selection || selection.accepted) return;
    selection.accepted = true;
    const {document, item, owner} = selection;
    const editor = window.activeTextEditor;
    const start = item.range.start;
    const end = start + item.label.length;
    const active = () =>
      editor &&
      window.activeTextEditor === editor &&
      editor.document === document &&
      !document.isClosed &&
      owner === this.current() &&
      owner.initialOwner(document.uri) === selection.project &&
      !selection.project.deferred &&
      document.getText().slice(start, end) === item.label;
    if (!editor || !active() || document.version === selection.version) return;
    let cancelled = false;
    const focus = window.onDidChangeActiveTextEditor((next) => {
      if (next !== editor) {
        cancelled = true;
        selection.pending?.controller.abort();
      }
    });
    const subscription = workspace.onDidChangeTextDocument((event) => {
      if (event.document !== document) return;
      if (
        event.reason === TextDocumentChangeReason.Undo ||
        event.contentChanges.some((change) => change.rangeOffset < end)
      ) {
        cancelled = true;
      }
      if (cancelled || event.contentChanges.length)
        selection.pending?.controller.abort();
    });
    try {
      // A shared preview may finish against the old prefix. Refresh only
      // after it settles, and never apply its original insertion coordinates.
      while (!cancelled && active()) {
        const pending = (selection.pending ??= lookup(selection, end));
        const answer = await pending.result;
        if (pending.version !== document.version) {
          delete selection.pending;
          continue;
        }
        if (!answer || !answer.valid() || cancelled || !active()) return;
        const {match} = answer;
        const route = match.dependency;
        const edit = match.registration?.edit;
        const shown = selection.shown;
        if (
          !route?.specifier ||
          !edit ||
          match.range.end !== end ||
          (route.evidence === 'map' && !item.registration?.inferred) ||
          (shown &&
            (route.specifier !== shown.specifier ||
              route.evidence !== shown.evidence))
        )
          return;
        await editor.edit((builder) =>
          builder.insert(document.positionAt(edit.range.start), edit.newText)
        );
        return;
      }
    } finally {
      focus.dispose();
      subscription.dispose();
    }
  }
}
