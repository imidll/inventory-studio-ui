import type {
  AstExpression,
  BinaryOperator,
  FieldReferenceExpression,
} from '@/features/audit/language/ast';
import { mergeSpans, type AuditDiagnostic } from '@/features/audit/language/diagnostics';
import type { LexerToken } from '@/features/audit/language/lexer';
import type { TextSpan } from '@/features/audit/language/tokens';

export interface TokenCursor {
  tokens: LexerToken[];
  index: number;
  diagnostics: AuditDiagnostic[];
  diagSeq: number;
}

export function peekToken(cursor: TokenCursor, offset = 0): LexerToken {
  const idx = Math.min(cursor.index + offset, cursor.tokens.length - 1);
  return cursor.tokens[idx]!;
}

export function advanceToken(cursor: TokenCursor): LexerToken {
  const tok = peekToken(cursor);
  if (tok.kind !== 'eof') {
    cursor.index += 1;
  }
  return tok;
}

export function addParserDiagnostic(
  cursor: TokenCursor,
  code: string,
  message: string,
  span: TextSpan,
  quickFixes?: AuditDiagnostic['quickFixes']
): void {
  cursor.diagSeq += 1;
  cursor.diagnostics.push({
    id: `parse-${cursor.diagSeq}`,
    code,
    severity: 'error',
    message,
    span,
    quickFixes,
  });
}

const CLAUSE_START_KEYWORDS = new Set([
  'ПРАВИЛО',
  'СВЕРКА',
  'ФОРМУЛА',
  'ИЗ',
  'СОЕДИНИТЬ',
  'ЛЕВОЕ',
  'ПО',
  'ГДЕ',
  'СГРУППИРОВАТЬ',
  'ГРУППИРОВАТЬ',
  'ИМЕЮЩИЕ',
  'ПРОВЕРИТЬ',
  'ВЫЧИСЛИТЬ',
  'ВЫБРАТЬ',
  'ВАЖНОСТЬ',
  'СООБЩЕНИЕ',
  'СОРТИРОВАТЬ',
  'ОГРАНИЧИТЬ',
]);

export function isClauseBoundary(tok: LexerToken): boolean {
  if (tok.kind === 'eof') return true;
  if (tok.kind === 'punctuation' && tok.value === ';') return true;
  if (tok.kind === 'keyword' && CLAUSE_START_KEYWORDS.has(tok.upper)) return true;
  return false;
}

function getInfixBindingPower(tok: LexerToken, nextTok: LexerToken): number {
  if (tok.kind === 'keyword') {
    switch (tok.upper) {
      case 'ИЛИ':
        return 10;
      case 'И':
        return 20;
      case 'ЕСТЬ':
      case 'В':
      case 'МЕЖДУ':
        return 30;
      case 'НЕ':
        if (nextTok.kind === 'keyword' && nextTok.upper === 'В') return 30;
        return 0;
      case 'СОДЕРЖИТ':
        return nextTok.kind === 'punctuation' && nextTok.value === '(' ? 0 : 30;
      default:
        return 0;
    }
  }
  if (tok.kind === 'operator') {
    switch (tok.value) {
      case '=':
      case '!=':
      case '<>':
      case '>':
      case '>=':
      case '<':
      case '<=':
        return 30;
      case '+':
      case '-':
        return 40;
      case '*':
      case '/':
      case '%':
        return 50;
      default:
        return 0;
    }
  }
  return 0;
}

function makeDummyErrorExpr(span: TextSpan): AstExpression {
  return {
    kind: 'Literal',
    valueType: 'null',
    value: null,
    raw: 'NULL',
    span,
  };
}

function parsePrimaryExpression(cursor: TokenCursor): AstExpression {
  const tok = peekToken(cursor);

  if (tok.kind === 'error') {
    advanceToken(cursor);
    return makeDummyErrorExpr(tok.span);
  }

  // Parenthesized expression ( ... )
  if (tok.kind === 'punctuation' && tok.value === '(') {
    const openTok = advanceToken(cursor);
    const inner = parseExpression(cursor, 0);
    const closeTok = peekToken(cursor);
    if (closeTok.kind === 'punctuation' && closeTok.value === ')') {
      advanceToken(cursor);
      return {
        ...inner,
        span: mergeSpans(openTok.span, closeTok.span),
      };
    }
    addParserDiagnostic(
      cursor,
      'SYNTAX_UNCLOSED_PAREN',
      'Ожидается закрывающая круглая скобка «)».',
      closeTok.span,
      [
        {
          label: 'Добавить «)»',
          from: inner.span.to,
          to: inner.span.to,
          replacement: ')',
        },
      ]
    );
    return inner;
  }

  // Unary prefix operators: НЕ, -, +
  if (
    (tok.kind === 'keyword' && tok.upper === 'НЕ') ||
    (tok.kind === 'operator' && (tok.value === '-' || tok.value === '+'))
  ) {
    const opTok = advanceToken(cursor);
    const operator = tok.kind === 'keyword' ? 'НЕ' : (opTok.value as '-' | '+');
    const operand = parseExpression(cursor, 60);
    return {
      kind: 'UnaryExpression',
      operator,
      operand,
      span: mergeSpans(opTok.span, operand.span),
    };
  }

  // Numeric literal
  if (tok.kind === 'number') {
    advanceToken(cursor);
    const numVal = Number(tok.value);
    return {
      kind: 'Literal',
      valueType: 'number',
      value: numVal,
      raw: tok.lexeme,
      span: tok.span,
    };
  }

  // String literal (single quote preferred; double quote also decoded)
  if (tok.kind === 'string') {
    advanceToken(cursor);
    return {
      kind: 'Literal',
      valueType: 'string',
      value: tok.value,
      raw: tok.lexeme,
      span: tok.span,
    };
  }

  // Boolean / NULL literals
  if (tok.kind === 'keyword' && tok.upper === 'ИСТИНА') {
    advanceToken(cursor);
    return {
      kind: 'Literal',
      valueType: 'boolean',
      value: true,
      raw: tok.lexeme,
      span: tok.span,
    };
  }
  if (tok.kind === 'keyword' && tok.upper === 'ЛОЖЬ') {
    advanceToken(cursor);
    return {
      kind: 'Literal',
      valueType: 'boolean',
      value: false,
      raw: tok.lexeme,
      span: tok.span,
    };
  }
  if (tok.kind === 'keyword' && tok.upper === 'NULL') {
    advanceToken(cursor);
    return {
      kind: 'Literal',
      valueType: 'null',
      value: null,
      raw: tok.lexeme,
      span: tok.span,
    };
  }

  // Star literal (e.g. inside КОЛИЧЕСТВО(*))
  if (tok.kind === 'operator' && tok.value === '*') {
    advanceToken(cursor);
    return {
      kind: 'Star',
      span: tok.span,
    };
  }

  // Bare bracketed identifier: [Вычисленное поле] or [Колонка]
  if (tok.kind === 'bracketed') {
    advanceToken(cursor);
    const ref: FieldReferenceExpression = {
      kind: 'FieldReference',
      columnName: tok.value,
      columnSpan: tok.span,
      span: tok.span,
    };
    return ref;
  }

  // Identifier or function-like keyword (e.g., СОДЕРЖИТ(...))
  if (
    tok.kind === 'identifier' ||
    (tok.kind === 'keyword' &&
      tok.upper === 'СОДЕРЖИТ' &&
      peekToken(cursor, 1).kind === 'punctuation' &&
      peekToken(cursor, 1).value === '(')
  ) {
    const idTok = advanceToken(cursor);
    const nextTok = peekToken(cursor);

    // Function call: NAME(...)
    if (nextTok.kind === 'punctuation' && nextTok.value === '(') {
      advanceToken(cursor); // (
      const args: AstExpression[] = [];
      const firstAfterOpen = peekToken(cursor);
      if (!(firstAfterOpen.kind === 'punctuation' && firstAfterOpen.value === ')')) {
        while (peekToken(cursor).kind !== 'eof') {
          args.push(parseExpression(cursor, 0));
          const sep = peekToken(cursor);
          if (sep.kind === 'punctuation' && sep.value === ',') {
            advanceToken(cursor);
            continue;
          }
          break;
        }
      }

      const closeTok = peekToken(cursor);
      let endSpan = args.length > 0 ? args[args.length - 1]!.span : nextTok.span;
      if (closeTok.kind === 'punctuation' && closeTok.value === ')') {
        advanceToken(cursor);
        endSpan = closeTok.span;
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_UNCLOSED_CALL',
          `Ожидается закрывающая скобка «)» после аргументов функции «${idTok.lexeme}».`,
          closeTok.span,
          [
            {
              label: 'Добавить «)»',
              from: endSpan.to,
              to: endSpan.to,
              replacement: ')',
            },
          ]
        );
      }

      return {
        kind: 'FunctionCall',
        name: idTok.lexeme,
        nameUpper: idTok.upper,
        nameSpan: idTok.span,
        args,
        span: mergeSpans(idTok.span, endSpan),
      };
    }

    // Qualified field reference: alias.[Column]
    if (nextTok.kind === 'punctuation' && nextTok.value === '.') {
      const dotTok = advanceToken(cursor);
      const colTok = peekToken(cursor);
      if (colTok.kind === 'bracketed') {
        advanceToken(cursor);
        return {
          kind: 'FieldReference',
          qualifier: idTok.value,
          qualifierSpan: idTok.span,
          columnName: colTok.value,
          columnSpan: colTok.span,
          span: mergeSpans(idTok.span, colTok.span),
        };
      }
      if (colTok.kind === 'identifier') {
        advanceToken(cursor);
        addParserDiagnostic(
          cursor,
          'SYNTAX_BRACKETS_REQUIRED',
          `Имя столбца «${colTok.lexeme}» должно быть заключено в квадратные скобки: [${colTok.lexeme}].`,
          colTok.span,
          [
            {
              label: `Взять в скобки [${colTok.lexeme}]`,
              from: colTok.span.from,
              to: colTok.span.to,
              replacement: `[${colTok.lexeme}]`,
            },
          ]
        );
        return {
          kind: 'FieldReference',
          qualifier: idTok.value,
          qualifierSpan: idTok.span,
          columnName: colTok.value,
          columnSpan: colTok.span,
          span: mergeSpans(idTok.span, colTok.span),
        };
      }
      addParserDiagnostic(
        cursor,
        'SYNTAX_EXPECTED_COLUMN_AFTER_DOT',
        `После «${idTok.lexeme}.» укажите имя столбца в квадратных скобках, например [${'Столбец'}].`,
        dotTok.span
      );
      return {
        kind: 'FieldReference',
        qualifier: idTok.value,
        qualifierSpan: idTok.span,
        columnName: '',
        columnSpan: dotTok.span,
        span: mergeSpans(idTok.span, dotTok.span),
      };
    }

    // Bare identifier without brackets or dot (e.g. typo or incomplete alias)
    return {
      kind: 'FieldReference',
      columnName: idTok.lexeme,
      columnSpan: idTok.span,
      span: idTok.span,
    };
  }

  addParserDiagnostic(
    cursor,
    'SYNTAX_EXPECTED_EXPRESSION',
    isClauseBoundary(tok)
      ? 'Ожидалось выражение.'
      : `Неожиданный фрагмент «${tok.lexeme}» в выражении.`,
    tok.span
  );
  if (!isClauseBoundary(tok)) {
    advanceToken(cursor);
  }
  return makeDummyErrorExpr(tok.span);
}

export function parseExpression(cursor: TokenCursor, minBp = 0): AstExpression {
  let left = parsePrimaryExpression(cursor);

  while (true) {
    const tok = peekToken(cursor);
    const nextTok = peekToken(cursor, 1);
    const bp = getInfixBindingPower(tok, nextTok);
    if (bp === 0 || bp <= minBp) {
      break;
    }

    // Special postfix/ternary predicates at bp = 30
    if (tok.kind === 'keyword' && tok.upper === 'ЕСТЬ') {
      advanceToken(cursor);
      let negated = false;
      if (peekToken(cursor).kind === 'keyword' && peekToken(cursor).upper === 'НЕ') {
        negated = true;
        advanceToken(cursor);
      }
      const nullTok = peekToken(cursor);
      if (nullTok.kind === 'keyword' && nullTok.upper === 'NULL') {
        advanceToken(cursor);
        left = {
          kind: 'IsNull',
          expression: left,
          negated,
          span: mergeSpans(left.span, nullTok.span),
        };
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_NULL',
          'После «ЕСТЬ» ожидается «NULL» или «НЕ NULL».',
          nullTok.span,
          [
            {
              label: 'Вставить «NULL»',
              from: nullTok.span.from,
              to: nullTok.span.from,
              replacement: 'NULL',
            },
          ]
        );
        left = {
          kind: 'IsNull',
          expression: left,
          negated,
          span: mergeSpans(left.span, tok.span),
        };
      }
      continue;
    }

    if (
      (tok.kind === 'keyword' && tok.upper === 'В') ||
      (tok.kind === 'keyword' &&
        tok.upper === 'НЕ' &&
        nextTok.kind === 'keyword' &&
        nextTok.upper === 'В')
    ) {
      let negated = false;
      if (tok.upper === 'НЕ') {
        negated = true;
        advanceToken(cursor);
      }
      const inTok = advanceToken(cursor);
      const openTok = peekToken(cursor);
      const values: AstExpression[] = [];
      let endSpan = inTok.span;

      if (openTok.kind === 'punctuation' && openTok.value === '(') {
        advanceToken(cursor);
        while (peekToken(cursor).kind !== 'eof') {
          if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === ')') {
            break;
          }
          values.push(parseExpression(cursor, 0));
          if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === ',') {
            advanceToken(cursor);
            continue;
          }
          break;
        }
        const closeTok = peekToken(cursor);
        if (closeTok.kind === 'punctuation' && closeTok.value === ')') {
          advanceToken(cursor);
          endSpan = closeTok.span;
        } else {
          addParserDiagnostic(
            cursor,
            'SYNTAX_UNCLOSED_IN_LIST',
            'Ожидается закрывающая скобка «)» после списка значений В (...).',
            closeTok.span
          );
        }
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_IN_LIST',
          'После «В» ожидается список значений в круглых скобках: В (...).',
          openTok.span
        );
      }

      left = {
        kind: 'In',
        expression: left,
        negated,
        values,
        span: mergeSpans(left.span, endSpan),
      };
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'МЕЖДУ') {
      advanceToken(cursor);
      // Parse bounds above logical AND (bp=20) so the separator И is not consumed as logical AND
      const low = parseExpression(cursor, 25);
      const andTok = peekToken(cursor);
      let high: AstExpression;
      if (andTok.kind === 'keyword' && andTok.upper === 'И') {
        advanceToken(cursor);
        high = parseExpression(cursor, 25);
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_AND_IN_BETWEEN',
          'В конструкции «МЕЖДУ ... И ...» ожидается ключевое слово «И».',
          andTok.span
        );
        high = makeDummyErrorExpr(andTok.span);
      }
      left = {
        kind: 'Between',
        expression: left,
        low,
        high,
        span: mergeSpans(left.span, high.span),
      };
      continue;
    }

    const opTok = advanceToken(cursor);
    const operator: BinaryOperator =
      opTok.kind === 'keyword' ? (opTok.upper as BinaryOperator) : (opTok.value as BinaryOperator);
    const right = parseExpression(cursor, bp);
    left = {
      kind: 'BinaryExpression',
      operator,
      left,
      right,
      span: mergeSpans(left.span, right.span),
    };
  }

  return left;
}
