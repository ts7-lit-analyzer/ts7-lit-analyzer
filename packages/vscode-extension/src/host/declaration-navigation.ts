import {
  resolveDefinition,
  type AnalyzerWork,
  type NavigationRange,
  type ServerProject,
} from '@ts7-lit-analyzer/analyzer-core/server';
import {Range, Uri, type DefinitionLink, type TextDocument} from 'vscode';
import {NavigationFiles} from './navigation-files.js';

function range({start, end}: NavigationRange) {
  return new Range(start.line, start.character, end.line, end.character);
}

export async function definitionLinks(
  project: ServerProject,
  document: Pick<TextDocument, 'fileName' | 'positionAt'>,
  offset: number,
  signal: AbortSignal,
  files = new NavigationFiles(),
  work?: AnalyzerWork
) {
  if (work) {
    files.account(work);
  }

  const finish = await resolveDefinition(
    project,
    document.fileName,
    offset,
    files,
    signal
  );

  if (!finish) {
    return;
  }

  return (): DefinitionLink[] | undefined => {
    const definition = finish();
    if (!definition) {
      return;
    }

    const {originRange, targets} = definition;
    const originSelectionRange = new Range(
      document.positionAt(originRange.start),
      document.positionAt(originRange.end)
    );

    return targets.map((target) => ({
      originSelectionRange,
      targetUri: Uri.file(target.fileName),
      targetRange: range(target.range),
      targetSelectionRange: range(target.identifierRange),
    }));
  };
}
