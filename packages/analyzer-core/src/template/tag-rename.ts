import {dirname, isAbsolute, relative, sep} from 'node:path';
import {
  extractTaggedTemplates,
  findDeepestNodeAtPosition,
  type SnapshotAccess,
} from '@ts7-lit-analyzer/cem-analyzer-ts7/embedded';
import {
  isStringLiteral,
  isDecorator,
  isPropertyAccessExpression,
  isCallExpression,
  isPropertySignatureDeclaration,
  isInterfaceDeclaration,
  getTokenAtPosition,
  isJSDocNodeKind,
  type SourceFile,
} from 'typescript/ast';
import type {SourceRange} from '../contracts.js';
import {inspectRenameInputs} from '../rename-inputs.js';
import {BindingContext} from './binding-context.js';
import type {TemplateDocumentsCache} from './documents.js';
import type {TemplateLanguages} from './language.js';
import type {LitTemplateDocument} from './lit-document.js';
import {projectTemplateEdits, type TemplateEdit} from './edit-projection.js';
import {HtmlScanner} from './html-scanner.js';
import {markupPosition, definitionReceivers} from './markup-position.js';
import {pairedClosingName, pairedEnds} from './paired-tag.js';
import {Targets} from './semantics/targets.js';
import type {SemanticInput} from './semantics/context.js';
import {
  competingRegistration,
  literalContents,
  renameDeclarations,
} from './semantics/tag-rename.js';
import {mapVirtualPosition} from './source-map.js';
import {nodeAt} from './semantics/nodes.js';

interface RenameFile {
  readonly fileName: string;
  /** Includes negative contributors so the host can verify the exact inputs. */
  readonly text: string;
  readonly ranges: readonly Readonly<SourceRange>[];
}

export interface TagRename {
  readonly tagName: string;
  readonly range: Readonly<SourceRange>;
  /** Only present on a complete plan. */
  readonly files?: readonly RenameFile[];
}

function site(
  source: SourceFile,
  documents: readonly LitTemplateDocument[],
  offset: number
) {
  const position = markupPosition({documents}, offset, 'definition');
  if (position) {
    if (position.kind !== 'tag' || position.namespace) {
      return;
    }

    const {tagName, range, document} = position;
    const edits = markupRanges(source.text, document, tagName, tagName);
    if (
      edits?.some(
        (item) => item.start === range.start && item.end === range.end
      )
    ) {
      return {tagName, range, markup: true};
    }

    return;
  }

  const node = findDeepestNodeAtPosition(source, offset);
  if (!node || !isStringLiteral(node)) {
    return;
  }

  const parent = node.parent;
  const key =
    isPropertySignatureDeclaration(parent) &&
    parent.name === node &&
    isInterfaceDeclaration(parent.parent) &&
    parent.parent.name.text === 'HTMLElementTagNameMap';
  const registration =
    isCallExpression(parent) &&
    parent.arguments[0] === node &&
    (isDecorator(parent.parent) ||
      (isPropertyAccessExpression(parent.expression) &&
        parent.expression.name.text === 'define'));
  if (!key && !registration) {
    return;
  }

  const range = literalContents(node, node.text);
  if (range && offset >= range.start && offset < range.end) {
    return {tagName: node.text, range, markup: false};
  }

  return;
}

function markupRanges(
  text: string,
  document: LitTemplateDocument,
  tag: string,
  next: string
) {
  const {virtualText, elements} = document;
  if (
    document.hasStaticValueUncertainty ||
    document.issues.some((issue) => issue.code === 'cooked-text-unavailable')
  ) {
    return;
  }

  const edited: TemplateEdit[] = [];
  const starts = new HtmlScanner(elements).openingTagStarts(virtualText);
  const closes = new HtmlScanner(elements).closingTagStarts(virtualText);
  const confirmed = definitionReceivers(document);
  const pairs = pairedEnds(document, closes);

  // The scanner supplies actual tag boundaries, skipping comments,
  // attribute values and raw text. Even an interrupted name can matter.
  const relevant = (start: number) =>
    [tag, next].some((name) => {
      const end = start + name.length;
      return (
        virtualText.slice(start, end).toLowerCase() === name &&
        (end === virtualText.length ||
          /[\t\n\f\r <>/]/.test(virtualText[end]!) ||
          mapVirtualPosition(document.mappings, end)?.mapping.kind ===
            'interpolation')
      );
    });

  for (const element of elements) {
    if (element.namespace || element.mathML) {
      continue;
    }

    const start = element.startTagRange.start + 1;
    if (element.tagName !== tag && element.tagName !== next) {
      if (relevant(start)) {
        return;
      }

      continue;
    }

    const close = pairedClosingName(document, element, tag, pairs);
    if (
      element.tagName !== tag ||
      !close ||
      !confirmed(element) ||
      !starts.has(start - 1) ||
      !virtualText.startsWith(tag, start) ||
      !/[\t\f\r\n >]/.test(virtualText[start + tag.length] ?? '')
    ) {
      return;
    }

    edited.push(
      {range: {start, end: start + tag.length}, newText: next},
      {range: close, newText: next}
    );
  }

  // Check tokens the parser dropped (including stray matching closes).
  for (const element of elements) {
    starts.delete(element.startTagRange.start);
    if (element.endTagRange) {
      closes.delete(element.endTagRange.start);
    }
  }

  if (
    starts.values().some((index) => relevant(index + 1)) ||
    closes.values().some((index) => relevant(index + 2))
  ) {
    return;
  }

  if (!edited.length) {
    return [];
  }

  const result = projectTemplateEdits(document, edited, text);
  return result.ok ? result.edits.map((edit) => edit.range) : undefined;
}

function generated(file: SourceFile) {
  const marker =
    /@generated\b|<auto-generated\b|[#@]\s*sourceMappingURL\s*=/giu;
  for (const match of file.text.matchAll(marker)) {
    const token = getTokenAtPosition(file, match.index);
    if (match.index < token.getStart(file) || isJSDocNodeKind(token.kind)) {
      return true;
    }
  }

  return false;
}

function inside(path: string, root: string) {
  const part = relative(root, path);
  return part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part);
}

interface RenameInput {
  input: SemanticInput;
  access: SnapshotAccess;
  cache: TemplateDocumentsCache;
  languages: TemplateLanguages | undefined;
  documents(file: string): readonly LitTemplateDocument[] | undefined;
  local(file: string): boolean;
}

async function documentsFor(source: SourceFile, context: RenameInput) {
  const {
    access,
    cache,
    languages,
    input: {view, options},
  } = context;
  const {fileName} = source;
  const current = context.documents(fileName);
  if (current) {
    return current;
  }

  // The normal expression lookup indexes the file for the snapshot.
  // Static substitutions here must use only this transient source.
  const checks = new BindingContext(
    {
      ...access,
      expressionNode: async (file, range) =>
        file === fileName ? nodeAt(source, range) : undefined,
    },
    view.project.currentDirectory,
    fileName,
    options
  );
  const records = await extractTaggedTemplates({
    program: access.program,
    project: view.project,
    snapshotId: view.snapshotId,
    fileName,
  });
  checks.assertCurrent();
  const markup = records.filter((record) => {
    const kind = languages?.select(record.tag);
    return kind !== 'css' && kind !== 'scss';
  });

  return (await cache.prepare(markup, checks, languages)).documents;
}

export async function renameTag(
  context: RenameInput,
  fileName: string,
  offset: number,
  next: string | undefined
): Promise<TagRename | undefined> {
  const {input} = context;
  const {checks} = input;
  const {program} = checks;
  const {configFileName, parsedCommandLine: config} = program.getProject();
  if (
    !configFileName ||
    config.errors?.length ||
    config.projectReferences?.length
  ) {
    return;
  }

  const root = dirname(configFileName);
  const {outDir, declarationDir} = config.options;
  const local = (file: string) =>
    inside(file, root) &&
    context.local(file) &&
    !(outDir && inside(file, outDir)) &&
    !(declarationDir && inside(file, declarationDir));
  const source = local(fileName) && (await checks.source());
  if (!source || source.isDeclarationFile) {
    return;
  }

  const entry = site(source, await documentsFor(source, context), offset);
  if (!entry) {
    return;
  }

  const {tagName, range} = entry;
  const targets = new Targets(input);
  const declarations = await renameDeclarations(targets, tagName, next, local);
  if (
    !declarations ||
    (!entry.markup &&
      !declarations.some(
        (item) => item.fileName === fileName && item.range.start === range.start
      ))
  ) {
    return;
  }

  if (next === undefined) {
    return {tagName, range};
  }

  if (
    input.view.issues.some(
      (issue) =>
        issue.code === 'unresolved-module' &&
        issue.fileName &&
        local(issue.fileName)
    )
  ) {
    return;
  }

  const remaining = new Set<string>([
    ...config.fileNames,
    ...declarations.map((item) => item.fileName),
  ]);
  const sites = Map.groupBy(declarations, (site) => site.fileName);
  const names = new Set([tagName, next]);
  const [definition] = declarations;
  const files = await inspectRenameInputs(
    program,
    () => checks.assertCurrent(),
    async (file): Promise<RenameFile | undefined> => {
      const name = file.fileName;
      if (!local(name)) {
        return;
      }

      remaining.delete(name);
      const ranges = (sites.get(name) ?? []).map((site) => site.range);
      if (
        await competingRegistration(
          targets,
          file,
          names,
          definition?.fileName === name ? definition.range.start : undefined
        )
      ) {
        return;
      }

      if (!file.isDeclarationFile && file.text.includes('`')) {
        const documents = await documentsFor(file, context);
        for (const document of documents) {
          const edits = markupRanges(file.text, document, tagName, next);
          if (!edits) {
            return;
          }

          ranges.push(...edits);
        }
      }

      if (ranges.length && generated(file)) {
        return;
      }

      return sortedFile(file, ranges, tagName);
    }
  );

  if (remaining.size || !files) {
    return;
  }

  return {tagName, range, files};
}

function sortedFile(file: SourceFile, ranges: SourceRange[], tagName: string) {
  ranges.sort((a, b) => a.start - b.start);
  const unique: SourceRange[] = [];
  for (const item of ranges) {
    const previous = unique.at(-1);
    if (previous?.start === item.start && previous.end === item.end) {
      continue;
    }

    if (
      (previous && previous.end > item.start) ||
      file.text.slice(item.start, item.end) !== tagName
    ) {
      return;
    }

    unique.push(item);
  }

  return {fileName: file.fileName, text: file.text, ranges: unique};
}
