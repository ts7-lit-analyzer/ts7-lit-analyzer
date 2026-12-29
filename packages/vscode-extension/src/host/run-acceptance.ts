import type {RegistryView} from '@ts7-lit-analyzer/analyzer-core';
import type {ServerProjectInputs} from '@ts7-lit-analyzer/analyzer-core/server';

import type {DocumentTracker, TrackedDocument} from './documents.js';
import type {CoordinatorLogger} from './logging.js';
import {SynchronizationRetriesExhausted} from './synchronization-warning.js';
import {affected, mayContribute} from './project-inputs.js';
import type {ProjectRuntime} from './project-runtime.js';

export type DocumentVersions = ReadonlyMap<string, TrackedDocument>;

type DocumentVersion = Pick<
  TrackedDocument,
  'fileName' | 'version' | 'isDirty'
> & {
  lifetime?: symbol | undefined;
};

function sameVersion(old: DocumentVersion, doc: TrackedDocument) {
  return (
    old.lifetime === doc.lifetime &&
    old.version === doc.version &&
    old.isDirty === doc.isDirty &&
    old.fileName === doc.fileName
  );
}

export interface AnalysisRun {
  runtime: ProjectRuntime;
  revision: number;
  versions: DocumentVersions;
  controller: AbortController;
  startedAt: number | undefined;
}

export interface RunAcceptanceOptions {
  tracker: Pick<DocumentTracker, 'documents'>;
  isDisposed(): boolean;
  isDeferred?(uri: string): boolean;
  live?(documents: readonly TrackedDocument[]): boolean;
  owns(runtime: ProjectRuntime): boolean;
  logger: CoordinatorLogger;
  lifetime?: AbortSignal;
  offerRecovery?(current: () => boolean): Promise<void>;
}

// A failed refresh can discover dependencies that the resident project
// does not yet track. Keep them only for the lifetime of the warning.
class PendingRecovery {
  private current: (() => boolean) | undefined;
  private inputs: ServerProjectInputs | undefined;

  constructor(current: () => boolean, inputs: ServerProjectInputs | undefined) {
    this.current = current;
    this.inputs = inputs;
  }

  isCurrent = () => this.current?.() ?? false;

  inputChanged(file: string): void {
    if (this.inputs && mayContribute(this.inputs, file)) this.release();
  }

  release = () => {
    this.current = undefined;
    this.inputs = undefined;
  };
}

/** Decides whether an analysis run and its candidate view remain current. */
export class RunAcceptance {
  private readonly tracker: Pick<DocumentTracker, 'documents'>;
  private readonly isDeferred: RunAcceptanceOptions['isDeferred'];
  private readonly live: RunAcceptanceOptions['live'];
  private readonly owns: RunAcceptanceOptions['owns'];
  private readonly isDisposed: () => boolean;
  private readonly logger: CoordinatorLogger;
  private readonly lifetime: AbortSignal | undefined;
  private offerRecovery: RunAcceptanceOptions['offerRecovery'];
  private pendingRecovery?: PendingRecovery;

  constructor(options: RunAcceptanceOptions) {
    this.tracker = options.tracker;
    this.isDisposed = options.isDisposed;
    this.live = options.live;
    this.owns = options.owns;
    this.isDeferred = options.isDeferred;
    this.logger = options.logger;
    this.lifetime = options.lifetime;
    this.offerRecovery = options.offerRecovery;
  }

  captureVersions(): DocumentVersions {
    return new Map(
      this.tracker.documents().map((document) => [document.uri, {...document}])
    );
  }

  canAccept(
    run: AnalysisRun,
    view: RegistryView | undefined
  ): view is RegistryView {
    const {runtime, revision, versions, controller} = run;
    if (!view || !this.isCurrent(run)) {
      this.logger.debug('analysis.rejected', {
        projectKey: runtime.association.key,
        revision,
        runtimeRevision: runtime.revision,
        viewGeneration: view?.generation,
        resident: runtime.resident,
        aborted: controller.signal.aborted,
        capturedVersions: [...versions.values()].map(({uri, version}) => ({
          uri,
          version,
        })),
        currentVersions: this.tracker.documents().map((document) => ({
          uri: document.uri,
          version: document.version,
          isDirty: document.isDirty,
        })),
      });
      return false;
    }
    if (
      runtime.view &&
      runtime.acceptedRevision === revision &&
      view.generation <= runtime.view.generation
    ) {
      this.logger.debug('analysis.generationRejected', {
        projectKey: runtime.association.key,
        revision,
        acceptedRevision: runtime.acceptedRevision,
        viewGeneration: view.generation,
        currentGeneration: runtime.view.generation,
      });
      return false;
    }
    return true;
  }

  isCurrent(run: AnalysisRun): boolean {
    const {runtime, revision, versions, controller} = run;
    return (
      this.ownsRevision(runtime, revision, controller.signal) &&
      this.inputsCurrent(runtime, versions)
    );
  }

  private ownsRevision(
    runtime: ProjectRuntime,
    revision: number,
    signal: AbortSignal
  ) {
    return (
      !this.isDisposed() &&
      runtime.resident &&
      this.owns(runtime) &&
      runtime.revision === revision &&
      !signal.aborted
    );
  }

  private inputsCurrent(
    runtime: ProjectRuntime,
    versions: DocumentVersions
  ): boolean {
    const current = this.tracker.documents();
    const seen = new Set<string>();
    const relevant = (doc: TrackedDocument) =>
      runtime.openFiles.has(doc.uri) || affected(runtime, doc.fileName);
    for (const doc of current) {
      seen.add(doc.uri);
      // A new import can first reveal this contributor at admission,
      // after its deferred version was captured as an unrelated tab.
      if (this.isDeferred?.(doc.uri) && relevant(doc)) return false;
      const old = versions.get(doc.uri);
      if (old && sameVersion(old, doc) && old.text === doc.text) continue;
      if (relevant(doc) || (old && relevant(old))) return false;
    }
    for (const old of versions.values())
      if (!seen.has(old.uri) && relevant(old)) return false;
    return true;
  }

  recoveryInputChanged(file: string): void {
    this.pendingRecovery?.inputChanged(file);
  }

  private recoveryGuard(
    {runtime, revision, versions, controller: {signal}}: AnalysisRun,
    {candidateInputs, message}: SynchronizationRetriesExhausted
  ) {
    const relevant = (doc: TrackedDocument) =>
      runtime.openFiles.has(doc.uri) ||
      affected(runtime, doc.fileName) ||
      (candidateInputs && mayContribute(candidateInputs, doc.fileName));

    // Avoid retaining editor text while the notification stays open.
    const expected = new Map<string, DocumentVersion>();
    for (const doc of versions.values()) {
      if (relevant(doc)) {
        const {uri, fileName, lifetime, version, isDirty} = doc;
        expected.set(uri, {fileName, lifetime, version, isDirty});
      }
    }

    return () => {
      if (
        !this.ownsRevision(runtime, revision, signal) ||
        !runtime.openFiles.size ||
        runtime.error !== message
      )
        return false;
      const current = this.tracker.documents().filter(relevant);
      if (current.length !== expected.size) return false;
      for (const doc of current) {
        const old = expected.get(doc.uri);
        if (!old || !sameVersion(old, doc) || this.isDeferred?.(doc.uri))
          return false;
      }
      return this.live?.(current) ?? true;
    };
  }

  handleFailure(run: AnalysisRun, error: unknown): void {
    const {runtime, revision, controller} = run;
    if (!this.isCurrent(run)) {
      this.logger.debug('analysis.cancelled', {
        aborted: controller.signal.aborted,
        projectKey: runtime.association.key,
        revision,
      });
    } else {
      runtime.error = error instanceof Error ? error.message : String(error);
      this.logger.error('analysis.failed', {
        projectKey: runtime.association.key,
        error: runtime.error,
      });
      if (
        error instanceof SynchronizationRetriesExhausted &&
        this.offerRecovery
      ) {
        const current = this.recoveryGuard(run, error);
        if (!current()) return;
        const offer = this.offerRecovery;
        this.offerRecovery = undefined;
        this.pendingRecovery = new PendingRecovery(
          current,
          error.candidateInputs
        );
        void presentRecovery(
          offer,
          this.lifetime,
          this.logger,
          this.pendingRecovery
        );
      }
    }
  }
}

// A notification can outlive its coordinator in the notification center.
async function presentRecovery(
  offer: NonNullable<RunAcceptanceOptions['offerRecovery']>,
  lifetime: AbortSignal | undefined,
  logger: CoordinatorLogger,
  recovery: PendingRecovery
) {
  const {release} = recovery;
  lifetime?.addEventListener('abort', release, {once: true});
  try {
    await offer(recovery.isCurrent);
  } catch {
    if (!lifetime?.aborted) logger.error('synchronization.recoveryFailed');
  } finally {
    lifetime?.removeEventListener('abort', release);
    release();
  }
}
