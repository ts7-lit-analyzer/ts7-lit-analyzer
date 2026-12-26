import type {SourceRange} from '../contracts.js';
import type {TemplateAnalysisResult} from './analysis.js';
import {
  exactTemplateRange,
  physicalBreakEnd,
  projectTemplateEdits,
  splitCharacter,
  type TemplateEdit,
} from './edit-projection.js';
import {HtmlScanner} from './html-scanner.js';
import type {LitElementRecord, LitTemplateDocument} from './lit-document.js';
import {mapSourcePosition, mapVirtualPosition} from './source-map.js';
import {rawText, voidElement} from './static-names.js';

export interface HtmlFormattingOptions {
  tabSize: number;
  insertSpaces: boolean;
  /** Both the complete prefix and the following token start must be selected. */
  range?: SourceRange;
  /** Other edits applied simultaneously in original source coordinates. */
  concurrentEdits?: readonly TemplateEdit[];
}

// Budget the whole request, including indentation that turns out to be unchanged.
const maxIndentation = 1_048_576;

function validRange(source: string, {start, end}: SourceRange) {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    start <= end &&
    end <= source.length &&
    !splitCharacter(source, start) &&
    !splitCharacter(source, end)
  );
}

interface Token {
  offset: number;
  depth: number;
}

/** Use the parser's raw bodies when checking recovery. A literal tag in
 * noscript or iframe can otherwise change the scanner's state for siblings. */
function structuralText({elements, virtualText}: LitTemplateDocument) {
  const parts: string[] = [];
  let cursor = 0;
  for (const {
    tagName,
    namespace,
    mathML,
    startTagRange,
    endTagRange,
  } of elements) {
    if (!namespace && !mathML && rawText.test(tagName) && endTagRange) {
      const {end} = startTagRange;
      const {start} = endTagRange;
      if (end < cursor || start < end) {
        return;
      }

      parts.push(virtualText.slice(cursor, end), ' '.repeat(start - end));
      cursor = start;
    }
  }

  if (!parts.length) {
    return virtualText;
  }

  parts.push(virtualText.slice(cursor));
  return parts.join('');
}

/** Require explicit source-order nesting. The HTML parser can drop or move tags
 * and synthesize parents without reporting a parse error. */
function structuralTokens(document: LitTemplateDocument) {
  const {elements, mappings} = document;
  const text = structuralText(document);
  if (
    !text ||
    document.issues.length ||
    document.hasStaticValueUncertainty ||
    document.hasUnfinishedMarkup ||
    mappings.some(
      ({kind, virtualRange}) =>
        kind === 'static-name' ||
        (kind === 'interpolation' && text[virtualRange.start - 1] === '<')
    )
  ) {
    return;
  }

  const openings = new HtmlScanner(elements).openingTagStarts(text);
  const closings = new HtmlScanner(elements).closingTagStarts(text);
  const parents: LitElementRecord[] = [];
  const tokens: Token[] = [];
  const depths = new Map<string, number>();
  let protectedUntil = 0;
  let previous = -1;
  for (const element of elements) {
    const {tagName, startTagRange: open, endTagRange: close} = element;
    while (parents.length && parents.at(-1)!.range.end <= open.start) {
      parents.pop();
    }

    const parent = parents.at(-1);
    const depth = parents.length + 1;
    if (
      open.start <= previous ||
      !openings.delete(open.start) ||
      (parent && element.range.end > parent.endTagRange!.start) ||
      (element.parentId && element.parentId !== parent?.elementId) ||
      !exactTemplateRange(document, {
        start: open.start,
        end: open.start + 1 + tagName.length,
      }) ||
      !exactTemplateRange(document, {start: open.end - 1, end: open.end}) ||
      (!close && !element.selfClosing && !voidElement.test(tagName))
    ) {
      return;
    }

    previous = open.start;
    if (close) {
      if (
        close.start < open.end ||
        !exactTemplateRange(document, {
          start: close.start,
          end: close.start + 2 + tagName.length,
        }) ||
        !exactTemplateRange(document, {start: close.end - 1, end: close.end})
      ) {
        return;
      }

      closings.delete(close.start);
      parents.push(element);
    }

    if (
      element.namespace ||
      element.mathML ||
      rawText.test(tagName) ||
      /^(pre|code|listing)$/.test(tagName)
    ) {
      protectedUntil = Math.max(protectedUntil, element.range.end);
    }

    if (open.start >= protectedUntil) {
      depths.set(element.elementId, depth);
      tokens.push({offset: open.start, depth});
      // In an unquoted value ending with "/>", the slash can itself be
      // the entire value. Its indentation belongs to the attribute.
      const slash =
        text[open.end - 2] === '/' &&
        !/=[\t\n\f\r ]*$/.test(text.slice(open.start, open.end - 2));
      const offset = open.end - (slash ? 2 : 1);
      tokens.push({offset, depth});
      if (close) {
        tokens.push({offset: close.start, depth});
      }
    }
  }

  if (openings.size || closings.size) {
    return;
  }

  for (const binding of document.bindings) {
    const {kind, nameRange, elementId} = binding;
    const owner = elementId && depths.get(elementId);
    if (!nameRange || !owner || kind === 'element') {
      continue;
    }

    const start = mapSourcePosition(mappings, nameRange.start)?.virtualPosition;
    if (start !== undefined) {
      const offset = kind === 'attribute' ? start : start - 1;
      if (exactTemplateRange(document, {start: offset, end: start + 1})) {
        tokens.push({offset, depth: owner + 1});
      }
    }
  }

  if (elements.length) {
    tokens.push({offset: text.length, depth: 0});
  }

  return tokens;
}

function prefix(
  document: LitTemplateDocument,
  source: string,
  offset: number,
  selection: SourceRange
) {
  let start = offset;
  while (start && /[ \t]/.test(document.virtualText[start - 1]!)) {
    start--;
  }

  const line = physicalBreakEnd(document, source, start);
  if (line === undefined || line < selection.start) {
    return;
  }

  const range = {start, end: offset};
  const mapped = exactTemplateRange(document, range, source);
  // A line continuation can lie between the last space and the token,
  // leaving the spaces themselves exactly mapped on a different line.
  const token =
    offset === document.virtualText.length
      ? document.templateRange.end - 1
      : mapVirtualPosition(document.mappings, offset)?.sourcePosition;
  if (
    mapped?.start === line &&
    mapped.end === token &&
    mapped.end < selection.end
  ) {
    return range;
  }

  return;
}

/** Walk script lines and simultaneous edits once, in source order. */
function scriptIndentation(source: string, edits: readonly TemplateEdit[]) {
  let cursor = 0;
  let line = 0;
  let index = 0;
  let indent = '';
  let first = -1;
  return (tick: number, previous: TemplateEdit | undefined) => {
    const oldLine = line;
    while (cursor < tick) {
      if (source[cursor] === '\n' || source[cursor] === '\r') {
        line = cursor + 1;
      }
      cursor++;
    }

    if (line !== oldLine || first === -1) {
      first = line;
      while (first < tick && /[ \t]/.test(source[first]!)) {
        first++;
      }

      indent =
        previous?.range.start === line
          ? previous.newText
          : source.slice(line, first);
    }

    const parts: string[] = [];
    let unchanged = line;
    while (index < edits.length && edits[index]!.range.start <= tick) {
      const {
        range: {start, end},
        newText,
      } = edits[index++]!;
      if (end < line) {
        continue;
      }

      if (
        start < line ||
        end > tick ||
        /[^ \t]/.test(newText) ||
        /[^ \t]/.test(source.slice(start, end))
      ) {
        return;
      }

      if (start <= first) {
        parts.push(source.slice(unchanged, start), newText);
        unchanged = end;
      }
    }

    if (parts.length) {
      parts.push(source.slice(unchanged, first));
      indent = parts.join('');
    }

    return indent;
  };
}

/** A script formatter can adjust trivia between the delimiters and the
 * expression's trimmed AST span. Neither delimiter is part of that trivia. */
function insideInterpolation(
  document: LitTemplateDocument,
  source: string,
  {range: {start, end}, newText}: TemplateEdit
) {
  const mapping = mapSourcePosition(document.mappings, start)?.mapping;
  if (mapping?.kind !== 'interpolation' || !mapping.expressionRange) {
    return false;
  }

  const {sourceRange, expressionRange} = mapping;
  if (
    start < sourceRange.start + 2 ||
    end > sourceRange.end - 1 ||
    !source.startsWith('${', sourceRange.start) ||
    source[sourceRange.end - 1] !== '}'
  ) {
    return false;
  }

  return (
    (start >= expressionRange.start && end <= expressionRange.end) ||
    (!/\S/.test(newText) && !/\S/.test(source.slice(start, end)))
  );
}

export function formatHtml(
  result: TemplateAnalysisResult,
  source: string,
  options: HtmlFormattingOptions
): readonly TemplateEdit[] {
  const {
    tabSize,
    insertSpaces,
    range = {start: 0, end: source.length},
  } = options;
  if (
    !Number.isInteger(tabSize) ||
    tabSize < 1 ||
    tabSize > 16 ||
    typeof insertSpaces !== 'boolean' ||
    !validRange(source, range)
  ) {
    return [];
  }

  const concurrent = (options.concurrentEdits ?? []).toSorted(
    (a, b) => a.range.start - b.range.start
  );
  let previous: SourceRange | undefined;
  for (const edit of concurrent) {
    if (
      !validRange(source, edit.range) ||
      typeof edit.newText !== 'string' ||
      (previous &&
        (previous.end > edit.range.start ||
          previous.start === edit.range.start))
    ) {
      return [];
    }

    previous = edit.range;
  }

  const documents = [
    ...result.documents,
    ...result.cssDocuments.filter((item) => item.origin === 'tag'),
  ].sort((a, b) => a.templateRange.start - b.templateRange.start);
  const indentation = scriptIndentation(source, concurrent);
  const unit = insertSpaces ? ' '.repeat(tabSize) : '\t';
  const edits: TemplateEdit[] = [];
  let budget = maxIndentation;
  let outerEnd = 0;
  let other = 0;
  for (const document of documents) {
    const {start, end} = document.templateRange;
    if (start < outerEnd) {
      continue;
    }

    outerEnd = end;
    const head = document.mappings[0];
    if (
      !('elements' in document) ||
      document.svgFragment ||
      !head ||
      start >= range.end ||
      end <= range.start ||
      document.mappings.at(-1)?.sourceRange.end !== end - 1 ||
      source[end - 1] !== '`'
    ) {
      continue;
    }

    const tick = head.sourceRange.start - 1;
    if (tick < start || source[tick] !== '`') {
      continue;
    }

    const tokens = structuralTokens(document);
    if (!tokens) {
      continue;
    }

    const base = indentation(tick, edits.at(-1));
    if (base === undefined) {
      return [];
    }

    // Script formatting within an expression is independent. Changes to static
    // markup or its delimiters would invalidate the layout we just inspected.
    while (other < concurrent.length && concurrent[other]!.range.start < end) {
      const edit = concurrent[other++]!;
      if (
        edit.range.end > tick &&
        !insideInterpolation(document, source, edit)
      ) {
        return [];
      }
    }

    const batch: TemplateEdit[] = [];
    for (const {offset, depth} of tokens) {
      const target = prefix(document, source, offset, range);
      if (!target) {
        continue;
      }

      budget -= base.length + unit.length * depth;
      if (budget < 0) {
        return [];
      }

      const newText = base + unit.repeat(depth);
      if (newText !== document.virtualText.slice(target.start, target.end)) {
        batch.push({range: target, newText});
      }
    }

    if (batch.length) {
      const projection = projectTemplateEdits(document, batch, source);
      if (projection.ok) {
        for (const edit of projection.edits) {
          edits.push(edit);
        }
      }
    }
  }

  return edits;
}
