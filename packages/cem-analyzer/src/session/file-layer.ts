import {isDeepStrictEqual} from 'node:util';
import type {Checker, Program, Snapshot} from 'typescript/async';
import {OperationQueue} from './operation-queue.js';

export interface LayerAccess {
  readonly program: Program;
  readonly checker: Checker;
}

interface Layer {
  base: Snapshot;
  program: Program;
  files: Readonly<Record<string, string>>;
  snapshot: Snapshot;
}

/** One unpublished child of the current native program per project owner. */
export class FileLayer {
  private readonly queue = new OperationQueue();
  private idle: Layer | undefined;
  private releasing: {base: Snapshot; done: Promise<void>} | undefined;

  /** Active readers hold the parent lease themselves. Retirement never queues
   * behind such a reader, even when the parent leaves history immediately. */
  retire(base: Snapshot): Promise<void> | undefined {
    if (this.idle?.base === base) {
      const {snapshot} = this.idle;
      this.idle = undefined;
      const done = snapshot.dispose().finally(() => {
        this.releasing = undefined;
      });

      this.releasing = {base, done};
    }

    return this.releasing?.base === base ? this.releasing.done : undefined;
  }

  read<T>(
    base: Snapshot,
    program: Program,
    inputs: Readonly<Record<string, string>>,
    assertCurrent: () => void,
    operation: (access: LayerAccess) => Promise<T>
  ): Promise<T> {
    const files = {...inputs};
    return this.queue.run(async () => {
      assertCurrent();
      const cached = this.idle;
      if (
        cached &&
        (cached.base !== base ||
          cached.program !== program ||
          !isDeepStrictEqual(cached.files, files))
      ) {
        this.retire(cached.base);
      }

      if (this.releasing) {
        await this.releasing.done;
        assertCurrent();
      }

      const previous = this.idle;
      this.idle = undefined;
      const snapshot =
        previous?.snapshot ??
        (await base.update({
          fileSystem: {kind: 'layer', files},
          ensurePrograms: [program.id],
        }));

      if (snapshot === base) {
        throw new Error('Expected an independent file layer.');
      }

      let open = true;
      const checkLease = () => {
        if (!open) {
          throw new Error('The file layer lease has expired.');
        }

        assertCurrent();
      };

      try {
        assertCurrent();
        const project = snapshot.getProject(program.id);
        if (
          !project ||
          project.id !== program.id ||
          project.program.id !== program.id ||
          project.program === program
        ) {
          throw new Error(
            'The file layer did not provide the requested project.'
          );
        }

        const result = await operation({
          get program() {
            checkLease();
            return project.program;
          },
          get checker() {
            checkLease();
            return project.checker;
          },
        });

        assertCurrent();
        this.idle = {base, program, files, snapshot};
        return result;
      } finally {
        open = false;
        if (!this.idle) {
          await snapshot.dispose();
        }
      }
    });
  }
}
