import {skipTrivia} from 'typescript/ast/scanner';
import {validTag} from './semantics/declarations.js';

/** Admission only. Declarations and markup must still match the active program. */
export function possibleTagRename(text: string, offset: number) {
  if (!Number.isInteger(offset) || offset <= 0 || offset >= text.length) {
    return false;
  }

  let start = offset;
  let end = offset;
  const part = /[\w.-]|[^\p{ASCII}]/u;
  while (start && part.test(text[start - 1]!)) {
    start--;
  }

  while (end < text.length && part.test(text[end]!)) {
    end++;
  }

  if (!validTag(text.slice(start, end))) {
    return false;
  }

  const before = text[start - 1];
  if (before === '<' || (before === '/' && text[start - 2] === '<')) {
    // This request already identifies a plausible tag name. A lexical scan
    // of earlier code can mistake a regex character for a template delimiter.
    return text.lastIndexOf('`', start) >= 0;
  }

  if ((before !== "'" && before !== '"') || text[end] !== before) {
    return false;
  }

  // Skip comments with the SDK. Only the leased AST can establish the
  // callee, decorator alias or enclosing interface.
  const next = text[skipTrivia(text, end + 1)];
  if (next === ':') {
    return text.lastIndexOf('HTMLElementTagNameMap', start) >= 0;
  }

  return (
    (next === ',' && text.lastIndexOf('customElements', start) >= 0) ||
    ((next === ')' || next === ',') && text.lastIndexOf('@', start) >= 0)
  );
}
