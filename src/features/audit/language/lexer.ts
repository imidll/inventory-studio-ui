import { AUDIT_KEYWORD_MAP, type TextSpan } from '@/features/audit/language/tokens';

type LexerTokenKind =
  | 'keyword'
  | 'identifier'
  | 'bracketed'
  | 'string'
  | 'number'
  | 'operator'
  | 'punctuation'
  | 'comment'
  | 'error'
  | 'eof';

export interface LexerToken {
  kind: LexerTokenKind;
  lexeme: string;
  value: string;
  upper: string;
  span: TextSpan;
  errorMessage?: string;
}

export interface LexResult {
  tokens: LexerToken[];
  comments: LexerToken[];
  errors: LexerToken[];
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentifierStart(ch: string): boolean {
  if (!ch) return false;
  if (ch === '_') return true;
  if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) return true;
  const code = ch.charCodeAt(0);
  // Cyrillic block including Ё (0x0401) and ё (0x0451)
  return (code >= 0x0400 && code <= 0x04ff);
}

function isIdentifierPart(ch: string): boolean {
  return isIdentifierStart(ch) || isDigit(ch);
}

export function tokenizeAuditDsl(input: string): LexResult {
  const tokens: LexerToken[] = [];
  const comments: LexerToken[] = [];
  const errors: LexerToken[] = [];

  let i = 0;
  let line = 1;
  let column = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < input.length; k += 1) {
      const ch = input[i];
      i += 1;
      if (ch === '\n') {
        line += 1;
        column = 1;
      } else {
        column += 1;
      }
    }
  };

  while (i < input.length) {
    const ch = input[i]!;

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance(1);
      continue;
    }

    const startFrom = i;
    const startLine = line;
    const startCol = column;

    // Line comment -- ...
    if (ch === '-' && input[i + 1] === '-') {
      advance(2);
      const commentBodyStart = i;
      while (i < input.length && input[i] !== '\n') {
        advance(1);
      }
      const lexeme = input.slice(startFrom, i);
      const commentToken: LexerToken = {
        kind: 'comment',
        lexeme,
        value: input.slice(commentBodyStart, i),
        upper: '',
        span: {
          from: startFrom,
          to: i,
          line: startLine,
          column: startCol,
          endLine: line,
          endColumn: column,
        },
      };
      comments.push(commentToken);
      continue;
    }

    // Bracketed identifier [...] with ]] escape
    if (ch === '[') {
      advance(1);
      let decoded = '';
      let closed = false;
      while (i < input.length) {
        const cur = input[i]!;
        if (cur === '\n' || cur === '\r') {
          break;
        }
        if (cur === ']') {
          if (input[i + 1] === ']') {
            decoded += ']';
            advance(2);
            continue;
          }
          advance(1);
          closed = true;
          break;
        }
        decoded += cur;
        advance(1);
      }

      const lexeme = input.slice(startFrom, i);
      const span: TextSpan = {
        from: startFrom,
        to: i,
        line: startLine,
        column: startCol,
        endLine: line,
        endColumn: column,
      };
      if (!closed) {
        const errTok: LexerToken = {
          kind: 'error',
          lexeme,
          value: decoded,
          upper: decoded.toUpperCase(),
          span,
          errorMessage: 'Незакрытая квадратная скобка «]».',
        };
        errors.push(errTok);
        tokens.push(errTok);
      } else {
        tokens.push({
          kind: 'bracketed',
          lexeme,
          value: decoded,
          upper: decoded.toUpperCase(),
          span,
        });
      }
      continue;
    }

    // Single-quoted or double-quoted string literal ('...' or "...")
    if (ch === "'" || ch === '"') {
      const quote = ch;
      advance(1);
      let decoded = '';
      let closed = false;
      while (i < input.length) {
        const cur = input[i]!;
        if (cur === quote) {
          if (input[i + 1] === quote) {
            decoded += quote;
            advance(2);
            continue;
          }
          advance(1);
          closed = true;
          break;
        }
        if (cur === '\n') {
          // Single-line string literals stop before newline to localize unclosed string error
          break;
        }
        decoded += cur;
        advance(1);
      }

      const lexeme = input.slice(startFrom, i);
      const span: TextSpan = {
        from: startFrom,
        to: i,
        line: startLine,
        column: startCol,
        endLine: line,
        endColumn: column,
      };

      if (!closed) {
        const errTok: LexerToken = {
          kind: 'error',
          lexeme,
          value: decoded,
          upper: '',
          span,
          errorMessage:
            quote === "'"
              ? "Незакрытый строковый литерал (ожидается «'»)."
              : 'Незакрытая строка названия (ожидается «"»).',
        };
        errors.push(errTok);
        tokens.push(errTok);
      } else {
        tokens.push({
          kind: 'string',
          lexeme,
          value: decoded,
          upper: decoded.toUpperCase(),
          span,
        });
      }
      continue;
    }

    // Number literal (integer or decimal with dot)
    if (isDigit(ch)) {
      while (i < input.length && isDigit(input[i]!)) {
        advance(1);
      }
      if (input[i] === '.' && isDigit(input[i + 1] ?? '')) {
        advance(1);
        while (i < input.length && isDigit(input[i]!)) {
          advance(1);
        }
      }
      const lexeme = input.slice(startFrom, i);
      tokens.push({
        kind: 'number',
        lexeme,
        value: lexeme,
        upper: lexeme,
        span: {
          from: startFrom,
          to: i,
          line: startLine,
          column: startCol,
          endLine: line,
          endColumn: column,
        },
      });
      continue;
    }

    // Two-char comparison operators
    const twoChars = input.slice(i, i + 2);
    if (twoChars === '<>' || twoChars === '!=' || twoChars === '<=' || twoChars === '>=') {
      advance(2);
      tokens.push({
        kind: 'operator',
        lexeme: twoChars,
        value: twoChars,
        upper: twoChars,
        span: {
          from: startFrom,
          to: i,
          line: startLine,
          column: startCol,
          endLine: line,
          endColumn: column,
        },
      });
      continue;
    }

    // Single-char operators
    if (
      ch === '=' ||
      ch === '<' ||
      ch === '>' ||
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '%'
    ) {
      advance(1);
      tokens.push({
        kind: 'operator',
        lexeme: ch,
        value: ch,
        upper: ch,
        span: {
          from: startFrom,
          to: i,
          line: startLine,
          column: startCol,
          endLine: line,
          endColumn: column,
        },
      });
      continue;
    }

    // Punctuation
    if (ch === '(' || ch === ')' || ch === ',' || ch === '.' || ch === ';') {
      advance(1);
      tokens.push({
        kind: 'punctuation',
        lexeme: ch,
        value: ch,
        upper: ch,
        span: {
          from: startFrom,
          to: i,
          line: startLine,
          column: startCol,
          endLine: line,
          endColumn: column,
        },
      });
      continue;
    }

    // Identifier or Keyword
    if (isIdentifierStart(ch)) {
      while (i < input.length && isIdentifierPart(input[i]!)) {
        advance(1);
      }
      const lexeme = input.slice(startFrom, i);
      const upper = lexeme.toUpperCase();
      const isKeyword = AUDIT_KEYWORD_MAP.has(upper);
      tokens.push({
        kind: isKeyword ? 'keyword' : 'identifier',
        lexeme,
        value: lexeme,
        upper,
        span: {
          from: startFrom,
          to: i,
          line: startLine,
          column: startCol,
          endLine: line,
          endColumn: column,
        },
      });
      continue;
    }

    // Unexpected character
    advance(1);
    const errTok: LexerToken = {
      kind: 'error',
      lexeme: ch,
      value: ch,
      upper: ch.toUpperCase(),
      span: {
        from: startFrom,
        to: i,
        line: startLine,
        column: startCol,
        endLine: line,
        endColumn: column,
      },
      errorMessage: `Неожиданный символ «${ch}».`,
    };
    errors.push(errTok);
    tokens.push(errTok);
  }

  tokens.push({
    kind: 'eof',
    lexeme: '',
    value: '',
    upper: '',
    span: {
      from: i,
      to: i,
      line,
      column,
      endLine: line,
      endColumn: column,
    },
  });

  return { tokens, comments, errors };
}
