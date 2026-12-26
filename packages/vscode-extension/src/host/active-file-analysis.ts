import {CancellationTokenSource, Disposable, window, workspace} from 'vscode';
import type {EditorAnalysisCoordinator} from './coordinator.js';
import {isSupported} from './documents.js';
import type {FeatureStartup} from './feature-startup.js';

interface Summary {
  status: 'completed';
  errors: number;
  warnings: number;
  analysisIncomplete: boolean;
  discoveryIncomplete: boolean;
}

type Result = Summary | {status: 'unavailable' | 'deferred' | 'superseded'};

function describe(result: Summary): string {
  const {errors, warnings} = result;
  const counts = `${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`;
  const gaps: string[] = [];
  if (result.analysisIncomplete) {
    gaps.push('file analysis');
  }

  if (result.discoveryIncomplete) {
    gaps.push('project discovery');
  }

  return gaps.length
    ? `Lit · ${counts}. Incomplete ${gaps.join(' and ')}. See Output.`
    : `Lit · ${counts}`;
}

/** One command follows the active editor across Native Preview connections. */
export class ActiveFileAnalysis implements Disposable {
  private readonly current: () => EditorAnalysisCoordinator | undefined;
  private readonly startup: FeatureStartup;
  private readonly focus = window.onDidChangeActiveTextEditor(() =>
    this.reset()
  );
  private pending: CancellationTokenSource | undefined;
  private message: Disposable | undefined;

  constructor(
    current: () => EditorAnalysisCoordinator | undefined,
    startup: FeatureStartup
  ) {
    this.current = current;
    this.startup = startup;
  }

  reset() {
    this.pending?.cancel();
    this.pending = undefined;
    this.message?.dispose();
    this.message = undefined;
  }

  dispose() {
    this.focus.dispose();
    this.reset();
  }

  private deferred(): Result {
    this.message = window.setStatusBarMessage(
      'Lit analysis is waiting for a save. Save changes in this file and its dependencies.',
      6000
    );

    return {status: 'deferred'};
  }

  private unavailable(): Result {
    this.message = window.setStatusBarMessage(
      'Lit analysis unavailable. Check Native Preview and the project in Output → TypeScript 7 Lit Analyzer.',
      6000
    );

    return {status: 'unavailable'};
  }

  async run(): Promise<Result> {
    this.reset();
    const editor = window.activeTextEditor;
    const document = editor?.document;
    if (!document || document.isClosed || !isSupported(document)) {
      this.message = window.setStatusBarMessage(
        'Lit analysis requires an active local TypeScript or JavaScript file.',
        6000
      );

      return {status: 'unavailable'};
    }

    const {version, uri, fileName} = document;
    const request = new CancellationTokenSource();
    this.pending = request;
    const controller = new AbortController();
    const session = this.startup.session;
    const listeners = Disposable.from(
      request.token.onCancellationRequested(() => controller.abort()),
      workspace.onDidCloseTextDocument((closed) => {
        if (closed === document) {
          request.cancel();
        }
      }),
      workspace.onDidChangeTextDocument((event) => {
        if (event.document === document && document.version !== version) {
          request.cancel();
        }
      })
    );

    const superseded = () =>
      request.token.isCancellationRequested ||
      session !== this.startup.session ||
      window.activeTextEditor !== editor ||
      document.isClosed ||
      document.version !== version;

    try {
      const initial = this.current()?.initialOwner(uri);
      const candidate = this.startup.admit(document, undefined, request.token);
      const admission =
        candidate instanceof Promise ? await candidate : candidate;
      const owner = admission?.owner;
      const runtime = this.current()?.initialOwner(uri);
      if (
        superseded() ||
        (owner && this.current() !== owner) ||
        (initial && runtime !== initial)
      ) {
        return {status: 'superseded'};
      }

      if (!owner || !runtime?.resident) {
        return this.unavailable();
      }

      if (runtime.deferred) {
        return this.deferred();
      }

      let valid: (() => boolean) | undefined;
      const pending = owner.feature<Summary | undefined>(
        uri,
        version,
        controller.signal,
        async () => {
          const evidence = runtime.published.get(fileName);
          if (!evidence || !runtime.view) {
            return;
          }

          valid = owner.featureGuard(uri);
          let warnings = 0;
          for (const diagnostic of evidence.diagnostics) {
            if (diagnostic.severity === 'warning') {
              warnings++;
            }
          }

          return {
            status: 'completed',
            errors: evidence.diagnostics.length - warnings,
            warnings,
            analysisIncomplete: evidence.issues.length > 0,
            discoveryIncomplete: runtime.view.issues.length > 0,
          };
        }
      );

      // Admission can schedule a refresh for a previously changed hidden input.
      // Only a revision after that scheduling supersedes this command.
      const revision = runtime.revision;
      const result = await pending;
      if (
        superseded() ||
        this.current() !== owner ||
        owner.initialOwner(uri) !== runtime ||
        runtime.revision !== revision ||
        (valid && !valid())
      ) {
        return {status: 'superseded'};
      }

      if (!result) {
        return runtime.deferred ? this.deferred() : this.unavailable();
      }

      this.message = window.setStatusBarMessage(describe(result), 6000);
      return result;
    } finally {
      listeners.dispose();
      request.dispose();
      if (this.pending === request) {
        this.pending = undefined;
      }
    }
  }
}
