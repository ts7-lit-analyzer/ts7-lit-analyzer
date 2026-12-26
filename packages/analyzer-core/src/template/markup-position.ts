import type {SourceRange} from '../contracts.js';
import type {TemplateAnalysisResult} from './analysis.js';
import {HtmlScanner, type MarkupToken} from './html-scanner.js';
import type {LitTemplateDocument, LitElementRecord} from './lit-document.js';
import {
  mapSourcePosition,
  mapVirtualPosition,
  virtualCharacterIndex,
} from './source-map.js';

export interface MarkupPosition extends MarkupToken {
  document: LitTemplateDocument;
  namespace?: 'svg';
  range: SourceRange;
  parent?: string;
}

export interface MarkupLocation extends MarkupToken {
  range: SourceRange;
}

/** Escapes and verified static names can identify an owner even without an exact tag range. */
function staticReceiver(
  document: LitTemplateDocument,
  startTagStart: number,
  tagName: string
) {
  const start = startTagStart + 1;
  const end = start + tagName.length;
  const {mappings} = document;
  let index = virtualCharacterIndex(mappings, start);
  while (index < mappings.length && mappings[index].virtualRange.start < end) {
    if (mappings[index].kind === 'interpolation') {
      return false;
    }

    index++;
  }

  return true;
}

/** Recovery can turn an interrupted tag's attribute into a separate element. */
export function definitionReceivers(document: LitTemplateDocument) {
  const starts = document.hasUnfinishedMarkup
    ? new HtmlScanner(document.elements).openingTagStarts(document.virtualText)
    : undefined;

  return ({startTagRange, tagName}: LitElementRecord) =>
    (!starts || starts.has(startTagRange.start)) &&
    staticReceiver(document, startTagRange.start, tagName);
}

function usesSvgChildren(
  document: LitTemplateDocument,
  parent: LitElementRecord | undefined
) {
  return parent
    ? parent.namespace === 'svg' &&
        !['foreignObject', 'desc', 'title'].includes(parent.tagName)
    : document.svgFragment;
}

export function openAt(item: LitElementRecord, start: number) {
  return (
    item.startTagRange.end <= start &&
    start < (item.endTagRange?.start ?? item.range.end) &&
    !item.selfClosing
  );
}

/** parse5 drops unfinished start tags. Find the closest open ancestor. */
export function svgChildContext(
  document: LitTemplateDocument,
  start: number,
  closing = false
) {
  const parent = document.elements.findLast((item) => openAt(item, start));
  if (closing && parent) {
    return parent.namespace === 'svg';
  }

  return usesSvgChildren(document, parent);
}

export function markupDocument(
  result: Pick<TemplateAnalysisResult, 'documents'>,
  offset: number
) {
  const documents = result.documents.filter(
    (doc) => doc.templateRange.start <= offset && offset < doc.templateRange.end
  );
  const document = documents.sort(
    (a, b) => b.templateRange.start - a.templateRange.start
  )[0];
  return document?.hasStaticValueUncertainty ? undefined : document;
}

export function markupPosition(
  result: Pick<TemplateAnalysisResult, 'documents'>,
  offset: number,
  mode: 'completion' | 'hover' | 'definition'
): MarkupPosition | undefined {
  const document = markupDocument(result, offset);
  if (!document) return;
  const token = markupLocation(document, offset, mode);
  if (!token) return;
  const {elements, virtualText} = document;
  const start = token.startTagStart;
  const closing = virtualText.startsWith('</', start);
  const element = elements.find(
    (item) => (closing ? item.endTagRange : item.startTagRange)?.start === start
  );
  const parent = element?.parentId
    ? elements.find((item) => item.elementId === element.parentId)
    : undefined;
  const svgParent = element
    ? usesSvgChildren(document, parent)
    : svgChildContext(document, start, closing);
  const svg =
    mode === 'completion' && token.kind === 'tag' && !closing
      ? svgParent
      : element
        ? element.namespace === 'svg'
        : svgParent || token.tagName === 'svg';
  const tagName =
    element?.tagName ??
    (svg
      ? virtualText.slice(
          start + (closing ? 2 : 1),
          start + (closing ? 2 : 1) + token.tagName.length
        )
      : token.tagName);

  if (
    mode === 'definition' &&
    token.kind === 'binding' &&
    !staticReceiver(document, start, tagName)
  ) {
    return;
  }

  return {
    ...token,
    document,
    tagName,
    ...(token.kind === 'tag' && {name: tagName}),
    ...(svg && {namespace: 'svg'}),
    ...(parent && !parent.namespace ? {parent: parent.tagName} : {}),
  };
}

export function markupLocation(
  document: Pick<LitTemplateDocument, 'mappings' | 'virtualText' | 'issues'> &
    Partial<Pick<LitTemplateDocument, 'elements'>>,
  offset: number,
  mode: 'completion' | 'hover' | 'definition'
): MarkupLocation | undefined {
  if (document.issues.some((issue) => issue.code === 'cooked-text-unavailable'))
    return;
  const {mappings, virtualText} = document;
  const at = mapSourcePosition(mappings, offset);
  // A raw CR or CRLF maps to an enclosing LF. The left edge immediately
  // a value prefix can still be an exact edit. The projection verifies
  // the source whitespace before allowing a repair at the end of a line.
  const newline =
    mode === 'completion' &&
    at?.mapping.kind === 'enclosing' &&
    at.mapping.sourceRange.start === offset &&
    virtualText[at.mapping.virtualRange.start] === '\n';
  const before =
    at && !newline
      ? undefined
      : mapSourcePosition(mappings, offset - 1)?.virtualPosition;
  const cursor =
    at?.virtualPosition ?? (before === undefined ? undefined : before + 1);
  if (cursor === undefined) {
    return;
  }

  const completion = mode === 'completion';
  const token = new HtmlScanner(document.elements).tokenAt(
    virtualText,
    cursor,
    completion && document.issues.length > 0
  );
  if (
    !token ||
    (newline &&
      !token.missingClosingQuote &&
      !(
        token.kind === 'value' &&
        token.start === token.end &&
        virtualText[cursor - 1] === '='
      )) ||
    (!completion &&
      ((token.kind === 'value' &&
        (mode !== 'definition' || token.name !== 'slot')) ||
        cursor >= token.end ||
        cursor < token.start - token.modifier.length))
  ) {
    return;
  }
  const {start, end} = token;
  if (completion && cursor < start) {
    return;
  }
  const first = mapVirtualPosition(mappings, start);
  const last = mapVirtualPosition(mappings, end - 1);
  const empty = start === end;
  if (
    !empty &&
    (!first ||
      !last ||
      first.mapping !== last.mapping ||
      first.sourcePosition === undefined ||
      last.sourcePosition === undefined)
  ) {
    return;
  }

  const range = empty
    ? {start: offset, end: offset}
    : {start: first!.sourcePosition!, end: last!.sourcePosition! + 1};
  if (/[\r\n]/.test(virtualText.slice(start, end))) {
    return;
  }
  return {...token, range};
}

export function encodeValue(value: string, quoted: boolean) {
  if (!value.isWellFormed() || value.includes('\0') || (!quoted && !value)) {
    return;
  }
  return value.replace(/[&"'<>`\\\r\n]|\$(?=\{)|[\s=]/gu, (character) => {
    if (quoted && /^[^\S\r\n]$|^=$/u.test(character)) {
      return character;
    }
    return character === '&' ? '&amp;' : '&#' + character.codePointAt(0) + ';';
  });
}
