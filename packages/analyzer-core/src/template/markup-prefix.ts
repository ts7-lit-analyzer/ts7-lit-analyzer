/** A nonempty run of characters that can extend a markup name or static value. */
export function isMarkupCompletionContinuation(text: string): boolean {
  return /^[\p{L}\d_:.$-]+$/u.test(text);
}

/** Check a bare name, a single initial character, or a run of continuation
 * characters. The binding modifier is outside the completion range. */
export function isMarkupCompletionName(
  text: string,
  part: 'initial' | 'continuation' | 'name' = 'name'
): boolean {
  if (part === 'initial') {
    return /^[\p{L}_$]$/u.test(text);
  }

  if (part === 'continuation') {
    return isMarkupCompletionContinuation(text);
  }

  return /^[\p{L}_$][\p{L}\d_:.$-]*$/u.test(text);
}

export interface MarkupCompletionPrefix {
  kind: 'attribute' | 'property' | 'event' | 'toggle' | 'value';
  /** UTF-16 column to track, excluding any modifier. */
  start: number;
}

function ordinaryAssignment(line: string, start: number) {
  const match = /(?:^|\s)([^\s=]+)\s*=(?:\s*["'])?$/u.exec(
    line.slice(0, start)
  );
  return !!match && isMarkupCompletionName(match[1]!);
}

function emptyValue(line: string, start: number, delimiter: string) {
  if (delimiter === '=') {
    // Whitespace can separate the assignment from the next attribute.
    return /^(?:$|\s|\/?>)/.test(line.slice(start));
  }

  return line[start] === delimiter || /^[\t ]*$/.test(line.slice(start));
}

/**
 * Recognize a single inserted character in the updated line at [start, end),
 * or an empty assignment at a caret when end equals start. Both columns use
 * UTF-16. Only a current markup query can supply candidates or an edit range.
 */
export function markupCompletionPrefix(
  line: string,
  start: number,
  end = start
): MarkupCompletionPrefix | undefined {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    end > line.length
  ) {
    return;
  }

  const prior = line[start - 1];
  const afterDelimiter = prior === '=' || prior === '"' || prior === "'";
  if (start === end && !afterDelimiter) {
    return;
  }

  const inserted = line.slice(start, end);
  if ((inserted && !/^.$/u.test(inserted)) || /[\r\n]/.test(line)) {
    return;
  }

  if (afterDelimiter) {
    const supported = inserted
      ? isMarkupCompletionContinuation(inserted)
      : emptyValue(line, start, prior);

    return supported && ordinaryAssignment(line, start)
      ? {kind: 'value', start}
      : undefined;
  }

  const boundary = start === 0 || /\s/.test(prior!);
  if (inserted === '?' && boundary) {
    return {kind: 'toggle', start: end};
  }

  if (!isMarkupCompletionName(inserted, 'initial')) {
    return;
  }

  if (boundary) {
    return {kind: 'attribute', start};
  }

  if (prior === '@') {
    return {kind: 'event', start};
  }

  if (prior === '?') {
    return {kind: 'toggle', start};
  }

  // The dot in a growing event name belongs to the existing prefix.
  if (prior === '.' && (start === 1 || /\s/.test(line[start - 2]!))) {
    return {kind: 'property', start};
  }

  return undefined;
}
