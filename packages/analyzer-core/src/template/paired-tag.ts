import {HtmlScanner} from './html-scanner.js';
import {
  missingEndTag,
  type LitElementRecord,
  type LitTemplateDocument,
} from './lit-document.js';

/** Check parser pairings in source order. A dropped close or an unclosed
 * child invalidates each enclosing pair, without rescanning its siblings. */
export function pairedEnds(
  document: LitTemplateDocument,
  closes = new HtmlScanner(document.elements).closingTagStarts(
    document.virtualText
  )
) {
  const elements = document.elements.toSorted(
    (a, b) => a.startTagRange.start - b.startTagRange.start
  );
  const open: LitElementRecord[] = [];
  const confirmed = new Set<LitElementRecord>();
  let cursor = 0;
  let uncertain = -1;

  for (const offset of closes) {
    while (
      cursor < elements.length &&
      elements[cursor]!.startTagRange.start < offset
    ) {
      const element = elements[cursor++]!;
      if (missingEndTag(element)) {
        uncertain = element.startTagRange.start;
      }

      open.push(element);
    }

    while (open.length && open.at(-1)!.range.end <= offset) {
      open.pop();
    }

    const owner = open.at(-1);
    if (owner?.endTagRange?.start !== offset) {
      uncertain = offset;
    } else if (
      uncertain < owner.startTagRange.end &&
      owner.startTagRange.end <= offset
    ) {
      confirmed.add(owner);
    }
  }

  return confirmed;
}

export function pairedClosingName(
  document: LitTemplateDocument,
  element: LitElementRecord,
  opening: string,
  confirmed = pairedEnds(document)
) {
  const {endTagRange: close} = element;
  if (!close || !confirmed.has(element)) {
    return;
  }

  const nameStart = close.start + 2;
  const nameEnd = nameStart + opening.length;
  if (
    !document.virtualText.startsWith('</' + opening, close.start) ||
    !/^[\t\n\f\r ]*>$/.test(document.virtualText.slice(nameEnd, close.end))
  ) {
    return;
  }

  return {start: nameStart, end: nameEnd};
}
