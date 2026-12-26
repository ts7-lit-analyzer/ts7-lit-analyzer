import type {SourceRange} from '../contracts.js';
import {exactTemplateRange} from './edit-projection.js';
import {HtmlScanner} from './html-scanner.js';
import {
  missingEndTag,
  type LitElementRecord,
  type LitTemplateDocument,
} from './lit-document.js';
import {definitionReceivers} from './markup-position.js';
import {mapSourcePosition} from './source-map.js';
import {voidElement} from './static-names.js';

/** Unmatched tags can be silently dropped or implicitly closed by the parser. */
function uncertainOffsets(document: LitTemplateDocument) {
  const {elements, virtualText, mappings} = document;
  const offsets = new HtmlScanner(elements).closingTagStarts(virtualText);
  for (const element of elements) {
    if (element.endTagRange) {
      offsets.delete(element.endTagRange.start);
    } else if (missingEndTag(element)) {
      offsets.add(element.startTagRange.start);
    }
  }

  for (const issue of document.issues) {
    if (issue.range && issue.range !== document.templateRange) {
      const position = mapSourcePosition(mappings, issue.range.start);
      if (position) {
        offsets.add(
          position.virtualPosition ?? position.mapping.virtualRange.start
        );
      }
    }
  }

  return [...offsets].sort((a, b) => a - b);
}

function body(
  document: LitTemplateDocument,
  element: LitElementRecord,
  source: string
): SourceRange | undefined {
  const {startTagRange: open, endTagRange: close, tagName} = element;
  const {virtualText: text} = document;
  // A slash can end an unquoted value. A self-closing SVG tag has no
  // explicit close, and a trailing solidus on non-void HTML is a parse error.
  if (
    !close ||
    (!element.namespace && voidElement.test(tagName)) ||
    close.start < open.end ||
    !/^[\t\n\f\r ]*>$/.test(
      text.slice(close.start + 2 + tagName.length, close.end)
    )
  ) {
    return;
  }

  const head = exactTemplateRange(document, {
    start: open.start,
    end: open.start + 1 + tagName.length,
  });
  const delimiter = exactTemplateRange(document, {
    start: open.end - 1,
    end: open.end,
  });
  const tail = exactTemplateRange(document, {
    start: close.start,
    end: close.start + 2 + tagName.length,
  });
  const end = exactTemplateRange(document, {
    start: close.end - 1,
    end: close.end,
  });
  const name = tagName.toLowerCase();
  if (
    !head ||
    !delimiter ||
    !tail ||
    !end ||
    source.slice(head.start, head.end).toLowerCase() !== '<' + name ||
    source[delimiter.start] !== '>' ||
    source.slice(tail.start, tail.end).toLowerCase() !== '</' + name ||
    source[end.start] !== '>'
  ) {
    return;
  }

  return {start: delimiter.end, end: tail.start};
}

/** Project explicit element bodies once while the accepted source and documents are available. */
export function markupFoldingBounds(
  documents: readonly LitTemplateDocument[],
  source: string
): readonly SourceRange[] {
  const bounds: SourceRange[] = [];
  for (const document of documents) {
    if (
      !document.elements.some((item) => item.endTagRange) ||
      document.hasStaticValueUncertainty ||
      document.issues.some((issue) => issue.code !== 'html-parse-error')
    ) {
      continue;
    }

    const confirmed = definitionReceivers(document);
    const uncertain = uncertainOffsets(document);
    // Tree order can differ from source order after recovery in tables.
    const elements = uncertain.length
      ? document.elements.toSorted(
          (a, b) => a.startTagRange.start - b.startTagRange.start
        )
      : document.elements;
    let index = 0;
    for (const element of elements) {
      while (
        index < uncertain.length &&
        uncertain[index]! < element.startTagRange.start
      ) {
        index++;
      }

      if (
        element.endTagRange &&
        (index === uncertain.length ||
          uncertain[index]! >= element.endTagRange.end) &&
        confirmed(element)
      ) {
        const range = body(document, element, source);
        if (range) {
          bounds.push(range);
        }
      }
    }
  }

  return bounds;
}
