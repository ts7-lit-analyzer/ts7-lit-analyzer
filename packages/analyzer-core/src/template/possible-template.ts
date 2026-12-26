import {SyntaxKind as Kind} from 'typescript/ast';
import {createScanner} from 'typescript/ast/scanner';

/**
 * Whether a UTF-16 position may be in template text while analysis starts.
 * This lexical hint does not establish a Lit tag or authorize a feature.
 */
export function possibleTemplate(text: string, offset: number): boolean {
  if (
    !Number.isInteger(offset) ||
    offset <= 0 ||
    offset > text.length ||
    text.lastIndexOf('`', offset - 1) < 0
  ) {
    return false;
  }

  const scanner = createScanner(true, undefined, text);
  const stack: {braces: number}[] = [];
  while (scanner.getTokenEnd() < offset) {
    let token = scanner.scan();
    if (token === Kind.EndOfFile || scanner.getTokenStart() >= offset) {
      return false;
    }

    const frame = stack.at(-1);
    if (frame && token === Kind.OpenBraceToken) {
      frame.braces++;
    } else if (frame && token === Kind.CloseBraceToken) {
      if (frame.braces) {
        frame.braces--;
        continue;
      }

      stack.pop();
      token = scanner.reScanTemplateToken(true);
    }

    const head = token === Kind.TemplateHead || token === Kind.TemplateMiddle;
    if (
      !head &&
      token !== Kind.NoSubstitutionTemplateLiteral &&
      token !== Kind.TemplateTail
    ) {
      continue;
    }

    const end =
      scanner.getTokenEnd() - (scanner.isUnterminated() ? 0 : head ? 2 : 1);
    if (offset <= end) {
      return true;
    }

    if (head) {
      stack.push({braces: 0});
    }
  }

  return false;
}
