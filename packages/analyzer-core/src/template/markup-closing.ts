import type {TemplateAnalysisResult} from './analysis.js';
import {exactTemplateRange} from './edit-projection.js';
import {HtmlScanner} from './html-scanner.js';
import {
  parseMarkupFragment,
  type LitElementRecord,
  type LitTemplateDocument,
} from './lit-document.js';
import type {MarkupCompletion} from './markup-features.js';
import {
  markupDocument,
  openAt,
  type MarkupLocation,
  type MarkupPosition,
} from './markup-position.js';
import {mapSourcePosition} from './source-map.js';
import {voidElement} from './static-names.js';

function openingName(document: LitTemplateDocument, element: LitElementRecord) {
  const {virtualText: text} = document;
  const {
    startTagRange: {start, end},
    tagName,
  } = element;
  const afterName = start + 1 + tagName.length;
  if (
    element.endTagRange ||
    element.selfClosing ||
    (!element.namespace && voidElement.test(tagName)) ||
    text[end - 2] === '/' ||
    text[end - 1] !== '>' ||
    !exactTemplateRange(document, {start, end: afterName}) ||
    !exactTemplateRange(document, {start: end - 1, end})
  ) {
    return;
  }

  const name = text.slice(start + 1, afterName);
  if (
    !/[\t\n\f\r >]/.test(text[afterName] ?? '') ||
    name.toLowerCase() !== tagName.toLowerCase() ||
    !name.isWellFormed() ||
    !/^[a-zA-Z](?:[\w.:$-]|[^\p{ASCII}\s])*$/u.test(name)
  ) {
    return;
  }

  return name;
}

export function automaticClose(result: TemplateAnalysisResult, offset: number) {
  const document = markupDocument(result, offset);
  if (!document || document.issues.length) {
    return;
  }

  const delimiter = mapSourcePosition(
    document.mappings,
    offset - 1
  )?.virtualPosition;
  if (delimiter === undefined || document.virtualText[delimiter] !== '>') {
    return;
  }

  const end = delimiter + 1;
  const element = document.elements.find(
    (item) => item.startTagRange.end === end
  );
  if (!element) {
    return;
  }

  const name = openingName(document, element);
  if (!name) {
    return;
  }

  const start = element.startTagRange.start;
  const token = new HtmlScanner(document.elements).tokenAt(
    document.virtualText,
    start + 1
  );
  if (token?.kind !== 'tag' || token.startTagStart !== start) {
    return;
  }

  // An ancestor may have implicitly closed this element before its own
  // end tag. A later unpaired close makes the intended pairing uncertain.
  if (element.range.end < document.virtualText.length) {
    const closes = new HtmlScanner(document.elements).closingTagStarts(
      document.virtualText
    );
    for (const other of document.elements) {
      if (other.endTagRange) closes.delete(other.endTagRange.start);
    }

    if (closes.values().some((offset) => offset >= element.range.end)) {
      return;
    }
  }

  return {document, edit: {range: {start: end, end}, newText: `</${name}>`}};
}

export function emptyClosingName(position: MarkupLocation) {
  return (
    position.kind === 'tag' &&
    position.start === position.end &&
    position.start === position.startTagStart + 2
  );
}

export function closingNameCompletion(
  position: MarkupPosition
): MarkupCompletion | undefined {
  const {document, start, startTagStart, range} = position;
  const {virtualText: text} = document;
  const suffix = /^[\t\n\f\r ]*>/.exec(text.slice(start))?.[0];
  const delimiter = exactTemplateRange(document, {
    start: startTagStart,
    end: start + (suffix?.length ?? 0),
  });

  // An empty end tag is itself a parse error. At EOF parse5 has no
  // character to locate, so the parser records the enclosing template.
  const atEnd = start === text.length;
  const uncertain = document.issues.some(
    (issue) =>
      issue.code !== 'html-parse-error' ||
      (atEnd
        ? issue.range !== document.templateRange
        : issue.range?.start !== range.start)
  );
  if (!delimiter || delimiter.start + 2 !== range.start || uncertain) {
    return;
  }

  // Foster parenting in tables can put a later opening before its ancestor
  // in tree order. Use the closest opening in the source.
  let element: LitElementRecord | undefined;
  for (const item of document.elements) {
    if (
      openAt(item, startTagStart) &&
      (!element || item.startTagRange.start > element.startTagRange.start)
    ) {
      element = item;
    }
  }

  const name = element && openingName(document, element);
  if (!name) {
    return;
  }

  // parse5 can swallow text and a matching end tag as a bogus comment.
  // Check a following opening independently because the original tree
  // can have lost it. Never add a second close for the selected name.
  if (!suffix && !atEnd) {
    const tail = text.slice(start).trimStart();
    if (/^<[a-zA-Z]/.test(tail)) {
      for (const offset of new HtmlScanner().closingTagStarts(tail)) {
        const closing = /^[^\t\n\f\r />]+/.exec(tail.slice(offset + 2));
        if (closing?.[0].toLowerCase() === name.toLowerCase()) return;
      }
      const first = parseMarkupFragment(tail, document.svgFragment, {
        sourceCodeLocationInfo: true,
      }).childNodes[0];
      if (
        !first ||
        !('tagName' in first) ||
        first.sourceCodeLocation?.startTag?.startOffset !== 0 ||
        !exactTemplateRange(document, {
          start,
          end: text.length - tail.length + 1 + first.tagName.length,
        })
      )
        return;
    } else if (tail) {
      const next = tail.startsWith('</') && new HtmlScanner().tokenAt(tail, 2);
      if (
        !next ||
        !next.name ||
        next.name === name.toLowerCase() ||
        tail[next.end] !== '>' ||
        !exactTemplateRange(document, {
          start,
          end: text.length - tail.length + next.end + 1,
        })
      ) {
        return;
      }
    }
  }

  return {
    kind: 'tag',
    label: name,
    insertText: suffix ? name : name + '>',
    range,
    sortText: '0',
  };
}
