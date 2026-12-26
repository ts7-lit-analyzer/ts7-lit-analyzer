import {accessSync, constants, lstatSync, realpathSync} from 'node:fs';
import {dirname} from 'node:path';
import {
  Position,
  Range,
  Uri,
  WorkspaceEdit,
  workspace,
  type TextDocument,
} from 'vscode';
import type {
  NavigationInput,
  ServerProjectInputs,
  TagRename,
} from '@ts7-lit-analyzer/analyzer-core/server';
import {NavigationFiles} from './navigation-files.js';
import {RenameObservation, local} from './rename-observation.js';

function positionReader(text: string) {
  let index = 0;
  let line = 0;
  let start = 0;
  return (offset: number) => {
    while (index < offset) {
      const character = text[index++];
      if (character === '\r' || character === '\n') {
        if (character === '\r' && text[index] === '\n') {
          index++;
        }

        line++;
        start = index;
      }
    }

    return new Position(line, offset - start);
  };
}

/** A single request owns its local read authority and all version checks. */
export class RenameFiles {
  private readonly live = new NavigationFiles();
  private readonly disk = new NavigationFiles(() => []);
  private readonly files = new Map<string, NavigationInput>();
  private readonly observation: RenameObservation;
  private readonly wildcard: boolean;
  private readonly participant: (document: TextDocument) => boolean;
  private readonly workspace: string;

  constructor(
    document: TextDocument,
    inputs: ServerProjectInputs,
    participant: (document: TextDocument) => boolean
  ) {
    const folder = workspace.getWorkspaceFolder(document.uri);
    const config = inputs.configFileName;
    if (
      !workspace.isTrusted ||
      !config ||
      !folder ||
      folder.uri.scheme !== 'file' ||
      folder.uri.authority ||
      !local(config, folder.uri.fsPath) ||
      realpathSync.native(config) !== config ||
      !inputs.lookupDirectories ||
      workspace.fs.isWritableFileSystem('file') !== true
    ) {
      throw new Error('Unsupported project for a local rename');
    }

    this.workspace = folder.uri.fsPath;
    this.participant = participant;
    this.wildcard = !!inputs.wildcardRoots;
    this.observation = new RenameObservation(
      inputs,
      dirname(config),
      (dir) =>
        workspace.getWorkspaceFolder(Uri.file(dir))?.uri.fsPath ===
        this.workspace
    );
    for (const file of this.observation.files) {
      const input = this.live.declaration(file);
      if (
        !input ||
        input.file !== file ||
        workspace.getWorkspaceFolder(Uri.file(file))?.uri.fsPath !==
          this.workspace ||
        lstatSync(file).nlink !== 1
      ) {
        throw new Error('Unverified rename input');
      }

      this.files.set(file, input);
    }
  }

  current() {
    this.live.refreshBuffers();
    return (
      workspace.isTrusted &&
      this.observation.current() &&
      this.files.values().every((input) => {
        const document = this.live.document(input);
        return (
          this.live.current(input) &&
          (!document ||
            (document.fileName === input.file && this.participant(document))) &&
          workspace.getWorkspaceFolder(Uri.file(input.path))?.uri.fsPath ===
            this.workspace
        );
      })
    );
  }

  async matches(fileName: string, text: string, signal: AbortSignal) {
    const input = this.files.get(fileName);
    if (!input || !(await this.live.matches(input, text, signal))) {
      return false;
    }

    const document = this.live.document(input);
    if (document && !document.isDirty) {
      const saved = this.disk.declaration(fileName);
      if (
        !saved ||
        saved.file !== fileName ||
        !(await this.disk.matches(saved, text, signal))
      ) {
        return false;
      }
    }

    return true;
  }

  async edit(
    files: NonNullable<TagRename['files']>,
    tag: string,
    newName: string,
    signal: AbortSignal
  ) {
    if (this.wildcard && !(await this.observation.observeDirectories(signal))) {
      return;
    }

    const edit = new WorkspaceEdit();
    for (const {fileName, text, ranges} of files) {
      signal.throwIfAborted();
      if (!(await this.matches(fileName, text, signal))) {
        return;
      }

      if (!ranges.length) {
        continue;
      }

      if (!(lstatSync(fileName).mode & 0o222)) {
        return;
      }

      accessSync(fileName, constants.W_OK);
      const uri = Uri.file(fileName);
      const bom = text.startsWith('\uFEFF') ? 1 : 0;
      const position = positionReader(text.slice(bom));
      for (const {start, end} of ranges) {
        if (text.slice(start, end) !== tag) {
          return;
        }

        edit.replace(
          uri,
          new Range(position(start - bom), position(end - bom)),
          newName
        );
      }
    }

    return edit;
  }
}
