import {
  Range,
  WorkspaceEdit,
  workspace,
  type CancellationToken,
  type Position,
  type RenameProvider,
  type TextDocument,
} from 'vscode';
import type {ServerProject} from '@ts7-lit-analyzer/analyzer-core/server';
import {RenameFiles} from './rename-files.js';

type Request = <T extends object | undefined>(
  document: TextDocument,
  token: CancellationToken,
  offset: number,
  operation: (
    project: ServerProject,
    signal: AbortSignal
  ) => Promise<(() => T) | undefined>
) => Promise<T | undefined>;

export class TagRenames implements RenameProvider {
  private readonly request: Request;
  private readonly claims = new WeakMap<
    TextDocument,
    {offset: number; version: number; view: WeakRef<object>}
  >();

  private readonly participant: (
    origin: TextDocument,
    other: TextDocument
  ) => boolean;

  constructor(request: Request, participant: TagRenames['participant']) {
    this.request = request;
    this.participant = participant;
  }

  prepareRename(
    document: TextDocument,
    position: Position,
    token: CancellationToken
  ) {
    if (!workspace.isTrusted) {
      return;
    }

    const offset = document.offsetAt(position);
    return this.request(document, token, offset, async (project, signal) => {
      const target = await project.templates.renameTag(
        document.fileName,
        offset,
        undefined,
        signal
      );

      const view = project.current();
      if (!target || !view) {
        return;
      }

      return () => {
        this.claims.set(document, {
          offset,
          version: document.version,
          view: new WeakRef(view),
        });

        const {range, tagName} = target;
        return {
          range: new Range(
            document.positionAt(range.start),
            document.positionAt(range.end)
          ),
          placeholder: tagName,
        };
      };
    });
  }

  async provideRenameEdits(
    document: TextDocument,
    position: Position,
    newName: string,
    token: CancellationToken
  ) {
    const offset = document.offsetAt(position);
    let claim = this.claims.get(document);
    if (claim?.offset !== offset) {
      // VS Code normally prepares first. A direct invocation still needs an
      // exact claim before it can inspect project files or prevent delegation.
      if (!(await this.prepareRename(document, position, token))) {
        return;
      }

      claim = this.claims.get(document);
    }

    // Both undefined and an exception let VS Code ask TypeScript for a
    // partial, map-key-only rename after the user selected our operation.
    const rejected = new WorkspaceEdit();
    if (!workspace.isTrusted || !claim || claim.version !== document.version) {
      return rejected;
    }

    try {
      const answer = await this.request(
        document,
        token,
        offset,
        async (project, signal) => {
          if (claim.view.deref() !== project.current()) {
            return;
          }

          const inputs = project.inputs();
          if (!inputs?.configFileName || inputs.references.length) {
            return;
          }

          const files = new RenameFiles(document, inputs, (other) =>
            this.participant(document, other)
          );

          const plan = await project.templates.renameTag(
            document.fileName,
            offset,
            newName,
            signal
          );

          if (!plan?.files) {
            return;
          }

          const edit = await files.edit(
            plan.files,
            plan.tagName,
            newName,
            signal
          );

          if (
            !edit ||
            !(await project.verifyProjectInputs(signal, (file, text) =>
              files.matches(file, text, signal)
            ))
          ) {
            return;
          }

          return () => ({files, edit, project, signal});
        }
      );

      if (
        !answer ||
        answer.signal.aborted ||
        token.isCancellationRequested ||
        document.isClosed ||
        document.version !== claim.version ||
        answer.project.current() !== claim.view.deref() ||
        !answer.files.current()
      ) {
        return rejected;
      }

      return answer.edit;
    } catch {
      return rejected;
    }
  }
}
