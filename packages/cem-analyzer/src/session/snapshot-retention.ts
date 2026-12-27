import type {Snapshot} from 'typescript/async';
import {FileLayer} from './file-layer.js';

interface SnapshotReaders {
  count: number;
  evicted: boolean;
}

/**
 * The bound limits the history of previous snapshots. An evicted snapshot
 * stays alive only for operations that captured it before replacement.
 */
export class SnapshotRetention {
  readonly layer = new FileLayer();
  private readonly bound: number | undefined;
  private readonly retained: Snapshot[] = [];
  private readonly readers = new Map<Snapshot, SnapshotReaders>();
  private drained?: PromiseWithResolvers<void>;

  constructor(bound?: number) {
    this.bound = bound;
  }

  async run<T>(snapshot: Snapshot, operation: () => Promise<T>): Promise<T> {
    let readers = this.readers.get(snapshot);
    if (!readers) {
      readers = {count: 0, evicted: false};
      this.readers.set(snapshot, readers);
    }

    readers.count++;
    try {
      return await operation();
    } finally {
      readers.count--;
      if (readers.count === 0) {
        await this.finishReading(snapshot, readers);
      }
    }
  }

  private async finishReading(
    snapshot: Snapshot,
    readers: SnapshotReaders
  ): Promise<void> {
    try {
      if (readers.evicted) {
        await snapshot.dispose();
      }
    } finally {
      this.readers.delete(snapshot);
      if (this.readers.size === 0) {
        this.drained?.resolve();
      }
    }
  }

  async retain(snapshot: Snapshot): Promise<void> {
    try {
      const retirement = this.layer.retire(snapshot);
      if (retirement) {
        await retirement;
      }
    } finally {
      // Replacement already committed. A failed layer release must not
      // orphan the old parent or bypass its last active reader.
      this.retained.push(snapshot);
      while (this.bound !== undefined && this.retained.length > this.bound) {
        const oldest = this.retained.shift()!;
        const readers = this.readers.get(oldest);
        if (readers) {
          readers.evicted = true;
        } else {
          await oldest.dispose();
        }
      }
    }
  }

  /** Called after the session stops admitting new operations. */
  async disposeAll(): Promise<void> {
    if (this.readers.size > 0) {
      this.drained ??= Promise.withResolvers<void>();
      await this.drained.promise;
    }

    const errors: unknown[] = [];
    for (const snapshot of this.retained.splice(0)) {
      try {
        await snapshot.dispose();
      } catch (error) {
        errors.push(error);
      }
    }

    if (errors.length) {
      throw errors[0];
    }
  }
}
