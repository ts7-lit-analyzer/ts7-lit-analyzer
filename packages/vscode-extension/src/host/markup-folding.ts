import type {SourceRange} from '@ts7-lit-analyzer/analyzer-core';
import {
  EventEmitter,
  FoldingRange,
  workspace,
  type CancellationToken,
  type Disposable,
  type FoldingContext,
  type FoldingRangeProvider,
  type TextDocument,
} from 'vscode';
import type {EditorAnalysisCoordinator} from './coordinator.js';
import {isSupported} from './documents.js';

export function foldingRanges(
  document: TextDocument,
  bounds: readonly SourceRange[]
) {
  const candidates: FoldingRange[] = [];
  for (const body of bounds) {
    const start = document.positionAt(body.start).line;
    const end = document.positionAt(body.end).line - 1;
    if (start < end) {
      candidates.push(new FoldingRange(start, end));
    }
  }

  // Distinct tag pairs can share a line. Keep the outermost fold at each start.
  candidates.sort((a, b) => a.start - b.start || b.end - a.end);
  const ranges: FoldingRange[] = [];
  const ends: number[] = [];
  for (const candidate of candidates) {
    while (ends.length && candidate.start > ends.at(-1)!) {
      ends.pop();
    }

    if (
      candidate.start !== ranges.at(-1)?.start &&
      (!ends.length || candidate.end <= ends.at(-1)!)
    ) {
      ranges.push(candidate);
      ends.push(candidate.end);
    }
  }

  return ranges;
}

export class MarkupFolding implements FoldingRangeProvider, Disposable {
  private readonly current: () => EditorAnalysisCoordinator | undefined;
  private readonly changes = new EventEmitter<void>();
  readonly onDidChangeFoldingRanges = this.changes.event;
  private pending = false;

  constructor(current: () => EditorAnalysisCoordinator | undefined) {
    this.current = current;
  }

  changed() {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      if (this.pending) {
        this.pending = false;
        this.changes.fire();
      }
    });
  }

  provideFoldingRanges(
    document: TextDocument,
    _context: FoldingContext,
    token: CancellationToken
  ) {
    if (
      token.isCancellationRequested ||
      document.isClosed ||
      !isSupported(document)
    ) {
      return;
    }

    const bounds = this.current()?.foldingBounds(
      document.uri,
      document.version
    );
    if (!bounds || !workspace.textDocuments.includes(document)) {
      return;
    }

    const ranges = foldingRanges(document, bounds);
    return token.isCancellationRequested ? undefined : ranges;
  }

  dispose() {
    this.pending = false;
    this.changes.dispose();
  }
}
