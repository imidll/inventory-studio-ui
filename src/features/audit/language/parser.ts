import type { AuditScenarioMode } from '@/entities/audit/types';
import type {
  AuditAst,
  ComputeItemNode,
  JoinClauseNode,
  OrderByItemNode,
  ProjectionItemNode,
  SourceReferenceNode,
} from '@/features/audit/language/ast';
import { mergeSpans, type AuditDiagnostic } from '@/features/audit/language/diagnostics';
import {
  addParserDiagnostic,
  advanceToken,
  isClauseBoundary,
  parseExpression,
  peekToken,
  type TokenCursor,
} from '@/features/audit/language/expressionParser';
import { tokenizeAuditDsl, type LexerToken } from '@/features/audit/language/lexer';
import { parseRussianSeverity } from '@/entities/audit/types';
import type { TextSpan } from '@/features/audit/language/tokens';

export interface ParseAuditResult {
  ast: AuditAst | null;
  tokens: LexerToken[];
  comments: LexerToken[];
  diagnostics: AuditDiagnostic[];
}

function parseSourceReference(cursor: TokenCursor): SourceReferenceNode | null {
  const firstTok = peekToken(cursor);
  if (isClauseBoundary(firstTok)) {
    addParserDiagnostic(
      cursor,
      'SYNTAX_EXPECTED_SOURCE',
      'Ожидалась ссылка на источник в формате [Имя файла].[Имя листа] КАК алиас.',
      firstTok.span
    );
    return null;
  }

  if (firstTok.kind !== 'bracketed') {
    addParserDiagnostic(
      cursor,
      'SYNTAX_SOURCE_BRACKETS',
      'Имя файла и листа должно быть указано в квадратных скобках: [Файл.xlsx].[Лист].',
      firstTok.span
    );
    advanceToken(cursor);
    return null;
  }

  advanceToken(cursor);
  let fileName: string | undefined;
  let fileSpan: TextSpan | undefined;
  let sheetName = firstTok.value;
  let sheetSpan = firstTok.span;
  let endSpan = firstTok.span;

  if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === '.') {
    advanceToken(cursor); // .
    const secondTok = peekToken(cursor);
    if (secondTok.kind === 'bracketed') {
      advanceToken(cursor);
      fileName = firstTok.value;
      fileSpan = firstTok.span;
      sheetName = secondTok.value;
      sheetSpan = secondTok.span;
      endSpan = secondTok.span;
    } else {
      addParserDiagnostic(
        cursor,
        'SYNTAX_EXPECTED_SHEET',
        'После имени файла и точки укажите имя листа в квадратных скобках: [Имя листа].',
        secondTok.span
      );
    }
  }

  let alias: string | undefined;
  let aliasSpan: TextSpan | undefined;
  const maybeAs = peekToken(cursor);
  if (maybeAs.kind === 'keyword' && maybeAs.upper === 'КАК') {
    advanceToken(cursor);
    const aliasTok = peekToken(cursor);
    if (aliasTok.kind === 'identifier' || aliasTok.kind === 'bracketed') {
      advanceToken(cursor);
      alias = aliasTok.value;
      aliasSpan = aliasTok.span;
      endSpan = aliasTok.span;
    } else {
      addParserDiagnostic(
        cursor,
        'SYNTAX_EXPECTED_ALIAS',
        'После «КАК» укажите краткий алиас источника, например: КАК ОС.',
        aliasTok.span
      );
    }
  } else {
    addParserDiagnostic(
      cursor,
      'SYNTAX_MISSING_AS_ALIAS',
      'Укажите псевдоним источника после «КАК», например: КАК ОС.',
      endSpan,
      [
        {
          label: 'Добавить «КАК источник»',
          from: endSpan.to,
          to: endSpan.to,
          replacement: ' КАК источник',
        },
      ]
    );
  }

  return {
    kind: 'SourceReference',
    fileName,
    fileSpan,
    sheetName,
    sheetSpan,
    alias,
    aliasSpan,
    span: mergeSpans(firstTok.span, endSpan),
  };
}

function parseOptionalAlias(cursor: TokenCursor): { alias?: string; aliasSpan?: TextSpan } {
  const maybeAs = peekToken(cursor);
  if (maybeAs.kind === 'keyword' && maybeAs.upper === 'КАК') {
    advanceToken(cursor);
    const aliasTok = peekToken(cursor);
    if (aliasTok.kind === 'bracketed' || aliasTok.kind === 'identifier') {
      advanceToken(cursor);
      return { alias: aliasTok.value, aliasSpan: aliasTok.span };
    }
    addParserDiagnostic(
      cursor,
      'SYNTAX_EXPECTED_FIELD_ALIAS',
      'После «КАК» укажите имя вычисляемого столбца, например: КАК [Отклонение].',
      aliasTok.span
    );
  }
  return {};
}

export function parseAuditDsl(sourceText: string): ParseAuditResult {
  const lexResult = tokenizeAuditDsl(sourceText);
  const cursor: TokenCursor = {
    tokens: lexResult.tokens,
    index: 0,
    diagnostics: [],
    diagSeq: 0,
  };

  for (const errTok of lexResult.errors) {
    cursor.diagSeq += 1;
    const fixes: AuditDiagnostic['quickFixes'] = [];
    if (errTok.lexeme.startsWith('[')) {
      fixes.push({
        label: 'Закрыть скобку «]»',
        from: errTok.span.to,
        to: errTok.span.to,
        replacement: ']',
      });
    } else if (errTok.lexeme.startsWith("'")) {
      fixes.push({
        label: "Закрыть кавычку «'»",
        from: errTok.span.to,
        to: errTok.span.to,
        replacement: "'",
      });
    } else if (errTok.lexeme.startsWith('"')) {
      fixes.push({
        label: 'Закрыть кавычку «"»',
        from: errTok.span.to,
        to: errTok.span.to,
        replacement: '"',
      });
    }
    cursor.diagnostics.push({
      id: `lex-${cursor.diagSeq}`,
      code: 'LEX_ERROR',
      severity: 'error',
      message: errTok.errorMessage ?? 'Лексическая ошибка.',
      span: errTok.span,
      quickFixes: fixes.length > 0 ? fixes : undefined,
    });
  }

  const firstTok = peekToken(cursor);
  if (firstTok.kind === 'eof') {
    addParserDiagnostic(
      cursor,
      'SYNTAX_EMPTY_QUERY',
      'Запрос пуст. Начните с ПРАВИЛО, СВЕРКА или ФОРМУЛА.',
      firstTok.span
    );
    return {
      ast: null,
      tokens: lexResult.tokens,
      comments: lexResult.comments,
      diagnostics: cursor.diagnostics,
    };
  }

  let mode: AuditScenarioMode = 'rule';
  let declTok = firstTok;
  if (
    firstTok.kind === 'keyword' &&
    (firstTok.upper === 'ПРАВИЛО' ||
      firstTok.upper === 'СВЕРКА' ||
      firstTok.upper === 'ФОРМУЛА')
  ) {
    declTok = advanceToken(cursor);
    mode =
      declTok.upper === 'СВЕРКА'
        ? 'reconciliation'
        : declTok.upper === 'ФОРМУЛА'
          ? 'formula'
          : 'rule';
  } else {
    addParserDiagnostic(
      cursor,
      'SYNTAX_EXPECTED_DECLARATION',
      'Запрос должен начинаться с ключевого слова «ПРАВИЛО», «СВЕРКА» или «ФОРМУЛА».',
      firstTok.span,
      [
        {
          label: 'Добавить «ПРАВИЛО "Новая проверка"»',
          from: 0,
          to: 0,
          replacement: 'ПРАВИЛО "Новая проверка"\n',
        },
      ]
    );
  }

  let title = '';
  let titleSpan = declTok.span;
  const maybeTitle = peekToken(cursor);
  if (maybeTitle.kind === 'string') {
    advanceToken(cursor);
    title = maybeTitle.value;
    titleSpan = maybeTitle.span;
    if (!title.trim()) {
      addParserDiagnostic(
        cursor,
        'SYNTAX_EMPTY_TITLE',
        'Укажите непустое название проверки в кавычках.',
        maybeTitle.span
      );
    }
  } else if (maybeTitle.kind !== 'error') {
    addParserDiagnostic(
      cursor,
      'SYNTAX_EXPECTED_TITLE',
      'Укажите название проверки в двойных кавычках, например: "Проверка остатков".',
      maybeTitle.span
    );
  } else {
    advanceToken(cursor);
  }

  let fromNode: SourceReferenceNode | undefined;
  const joins: JoinClauseNode[] = [];
  let whereClause: { expression: ReturnType<typeof parseExpression>; span: TextSpan } | undefined;
  let groupByClause:
    | { expressions: ReturnType<typeof parseExpression>[]; span: TextSpan }
    | undefined;
  let havingClause: { expression: ReturnType<typeof parseExpression>; span: TextSpan } | undefined;
  let checkClause: { expression: ReturnType<typeof parseExpression>; span: TextSpan } | undefined;
  const computes: ComputeItemNode[] = [];
  const select: ProjectionItemNode[] = [];
  let selectSpan: TextSpan | undefined;
  let severityClause:
    | {
        raw: string;
        parsed: ReturnType<typeof parseRussianSeverity>;
        valueSpan: TextSpan;
        span: TextSpan;
      }
    | undefined;
  let messageClause:
    | { template: string; valueSpan: TextSpan; span: TextSpan }
    | undefined;
  const orderBy: OrderByItemNode[] = [];
  let limitClause: { value: number; valueSpan: TextSpan; span: TextSpan } | undefined;
  let hasSemicolon = false;
  let lastMeaningfulSpan = titleSpan;

  while (peekToken(cursor).kind !== 'eof') {
    const tok = peekToken(cursor);
    if (tok.kind === 'punctuation' && tok.value === ';') {
      advanceToken(cursor);
      hasSemicolon = true;
      lastMeaningfulSpan = tok.span;
      // Ignore extra trailing semicolons, warn if another statement follows
      if (peekToken(cursor).kind !== 'eof') {
        addParserDiagnostic(
          cursor,
          'SYNTAX_SINGLE_STATEMENT',
          'В одном файле поддерживается только один запрос аудита.',
          peekToken(cursor).span
        );
        break;
      }
      break;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ИЗ') {
      const kwTok = advanceToken(cursor);
      const src = parseSourceReference(cursor);
      if (src) {
        if (fromNode) {
          addParserDiagnostic(
            cursor,
            'SYNTAX_DUPLICATE_FROM',
            'Секция «ИЗ» может быть указана только один раз. Для второго источника используйте «СОЕДИНИТЬ» или «ЛЕВОЕ СОЕДИНЕНИЕ».',
            kwTok.span
          );
        } else {
          fromNode = src;
        }
        lastMeaningfulSpan = src.span;
      } else {
        lastMeaningfulSpan = kwTok.span;
      }
      continue;
    }

    if (
      tok.kind === 'keyword' &&
      (tok.upper === 'СОЕДИНИТЬ' || tok.upper === 'ЛЕВОЕ')
    ) {
      let joinType: 'inner' | 'left' = 'inner';
      const startTok = advanceToken(cursor);
      if (startTok.upper === 'ЛЕВОЕ') {
        joinType = 'left';
        const secondTok = peekToken(cursor);
        if (
          secondTok.kind === 'keyword' &&
          (secondTok.upper === 'СОЕДИНЕНИЕ' || secondTok.upper === 'СОЕДИНИТЬ')
        ) {
          advanceToken(cursor);
        } else {
          addParserDiagnostic(
            cursor,
            'SYNTAX_EXPECTED_JOIN_KEYWORD',
            'После «ЛЕВОЕ» ожидается «СОЕДИНЕНИЕ».',
            secondTok.span,
            [
              {
                label: 'Вставить «СОЕДИНЕНИЕ»',
                from: startTok.span.to,
                to: startTok.span.to,
                replacement: ' СОЕДИНЕНИЕ',
              },
            ]
          );
        }
      }

      const joinSource = parseSourceReference(cursor);
      let condition: ReturnType<typeof parseExpression> | undefined;
      let hasOnKeyword = false;
      let endSpan = joinSource?.span ?? startTok.span;

      const maybeOn = peekToken(cursor);
      if (maybeOn.kind === 'keyword' && maybeOn.upper === 'ПО') {
        hasOnKeyword = true;
        advanceToken(cursor);
        condition = parseExpression(cursor, 0);
        endSpan = condition.span;
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_JOIN_MISSING_ON',
          'Для соединения источников обязательно условие «ПО», например: ПО лев.[Код] = прав.[Код].',
          endSpan,
          [
            {
              label: 'Добавить «ПО»',
              from: endSpan.to,
              to: endSpan.to,
              replacement: '\n    ПО ',
            },
          ]
        );
      }

      if (joinSource) {
        joins.push({
          kind: 'JoinClause',
          joinType,
          source: joinSource,
          condition,
          hasOnKeyword,
          span: mergeSpans(startTok.span, endSpan),
        });
      }
      lastMeaningfulSpan = endSpan;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ГДЕ') {
      const kwTok = advanceToken(cursor);
      const expr = parseExpression(cursor, 0);
      whereClause = { expression: expr, span: mergeSpans(kwTok.span, expr.span) };
      lastMeaningfulSpan = expr.span;
      continue;
    }

    if (
      tok.kind === 'keyword' &&
      (tok.upper === 'СГРУППИРОВАТЬ' || tok.upper === 'ГРУППИРОВАТЬ')
    ) {
      const kwTok = advanceToken(cursor);
      if (peekToken(cursor).kind === 'keyword' && peekToken(cursor).upper === 'ПО') {
        advanceToken(cursor);
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_BY_IN_GROUP',
          'После «СГРУППИРОВАТЬ» ожидается «ПО».',
          peekToken(cursor).span
        );
      }
      const expressions = [];
      let endSpan = kwTok.span;
      while (peekToken(cursor).kind !== 'eof') {
        const expr = parseExpression(cursor, 0);
        expressions.push(expr);
        endSpan = expr.span;
        if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === ',') {
          advanceToken(cursor);
          continue;
        }
        break;
      }
      groupByClause = { expressions, span: mergeSpans(kwTok.span, endSpan) };
      lastMeaningfulSpan = endSpan;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ИМЕЮЩИЕ') {
      const kwTok = advanceToken(cursor);
      const expr = parseExpression(cursor, 0);
      havingClause = { expression: expr, span: mergeSpans(kwTok.span, expr.span) };
      lastMeaningfulSpan = expr.span;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ПРОВЕРИТЬ') {
      const kwTok = advanceToken(cursor);
      const expr = parseExpression(cursor, 0);
      checkClause = { expression: expr, span: mergeSpans(kwTok.span, expr.span) };
      lastMeaningfulSpan = expr.span;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ВЫЧИСЛИТЬ') {
      const kwTok = advanceToken(cursor);
      let endSpan = kwTok.span;
      while (peekToken(cursor).kind !== 'eof') {
        const expr = parseExpression(cursor, 0);
        const { alias, aliasSpan } = parseOptionalAlias(cursor);
        const itemEnd = aliasSpan ?? expr.span;
        computes.push({
          kind: 'ComputeItem',
          expression: expr,
          alias,
          aliasSpan,
          span: mergeSpans(expr.span, itemEnd),
        });
        endSpan = itemEnd;
        if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === ',') {
          advanceToken(cursor);
          continue;
        }
        break;
      }
      lastMeaningfulSpan = endSpan;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ВЫБРАТЬ') {
      const kwTok = advanceToken(cursor);
      let endSpan = kwTok.span;
      while (peekToken(cursor).kind !== 'eof') {
        const expr = parseExpression(cursor, 0);
        const { alias, aliasSpan } = parseOptionalAlias(cursor);
        const itemEnd = aliasSpan ?? expr.span;
        select.push({
          kind: 'Projection',
          expression: expr,
          alias,
          aliasSpan,
          span: mergeSpans(expr.span, itemEnd),
        });
        endSpan = itemEnd;
        if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === ',') {
          advanceToken(cursor);
          continue;
        }
        break;
      }
      selectSpan = mergeSpans(kwTok.span, endSpan);
      lastMeaningfulSpan = endSpan;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ВАЖНОСТЬ') {
      const kwTok = advanceToken(cursor);
      const valTok = peekToken(cursor);
      if (valTok.kind === 'string') {
        advanceToken(cursor);
        severityClause = {
          raw: valTok.value,
          parsed: parseRussianSeverity(valTok.value),
          valueSpan: valTok.span,
          span: mergeSpans(kwTok.span, valTok.span),
        };
        lastMeaningfulSpan = valTok.span;
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_SEVERITY_STRING',
          "После «ВАЖНОСТЬ» укажите строку: 'Критическая', 'Высокая', 'Средняя' или 'Низкая'.",
          valTok.span,
          [
            {
              label: "Указать 'Высокая'",
              from: kwTok.span.to,
              to: kwTok.span.to,
              replacement: " 'Высокая'",
            },
          ]
        );
        lastMeaningfulSpan = kwTok.span;
      }
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'СООБЩЕНИЕ') {
      const kwTok = advanceToken(cursor);
      const valTok = peekToken(cursor);
      if (valTok.kind === 'string') {
        advanceToken(cursor);
        messageClause = {
          template: valTok.value,
          valueSpan: valTok.span,
          span: mergeSpans(kwTok.span, valTok.span),
        };
        lastMeaningfulSpan = valTok.span;
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_MESSAGE_STRING',
          "После «СООБЩЕНИЕ» укажите текст пояснения в одинарных кавычках, например: 'Нарушение'.",
          valTok.span
        );
        lastMeaningfulSpan = kwTok.span;
      }
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'СОРТИРОВАТЬ') {
      const kwTok = advanceToken(cursor);
      if (peekToken(cursor).kind === 'keyword' && peekToken(cursor).upper === 'ПО') {
        advanceToken(cursor);
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_BY_IN_ORDER',
          'После «СОРТИРОВАТЬ» ожидается «ПО».',
          peekToken(cursor).span
        );
      }

      let endSpan = kwTok.span;
      while (peekToken(cursor).kind !== 'eof') {
        const expr = parseExpression(cursor, 0);
        let direction: 'asc' | 'desc' = 'asc';
        let itemEnd = expr.span;

        if (peekToken(cursor).kind === 'keyword' && peekToken(cursor).upper === 'ПО') {
          const poTok = advanceToken(cursor);
          const dirTok = peekToken(cursor);
          if (dirTok.kind === 'keyword' && dirTok.upper === 'ВОЗРАСТАНИЮ') {
            advanceToken(cursor);
            direction = 'asc';
            itemEnd = dirTok.span;
          } else if (dirTok.kind === 'keyword' && dirTok.upper === 'УБЫВАНИЮ') {
            advanceToken(cursor);
            direction = 'desc';
            itemEnd = dirTok.span;
          } else {
            addParserDiagnostic(
              cursor,
              'SYNTAX_EXPECTED_SORT_DIRECTION',
              'После «ПО» укажите «ВОЗРАСТАНИЮ» или «УБЫВАНИЮ».',
              poTok.span
            );
          }
        } else if (
          peekToken(cursor).kind === 'keyword' &&
          (peekToken(cursor).upper === 'ВОЗРАСТАНИЮ' || peekToken(cursor).upper === 'УБЫВАНИЮ')
        ) {
          const dirTok = advanceToken(cursor);
          direction = dirTok.upper === 'УБЫВАНИЮ' ? 'desc' : 'asc';
          itemEnd = dirTok.span;
        }

        orderBy.push({
          kind: 'OrderByItem',
          expression: expr,
          direction,
          span: mergeSpans(expr.span, itemEnd),
        });
        endSpan = itemEnd;

        if (peekToken(cursor).kind === 'punctuation' && peekToken(cursor).value === ',') {
          advanceToken(cursor);
          continue;
        }
        break;
      }
      lastMeaningfulSpan = endSpan;
      continue;
    }

    if (tok.kind === 'keyword' && tok.upper === 'ОГРАНИЧИТЬ') {
      const kwTok = advanceToken(cursor);
      const valTok = peekToken(cursor);
      if (valTok.kind === 'number') {
        advanceToken(cursor);
        const parsed = Number(valTok.value);
        if (!Number.isInteger(parsed) || parsed <= 0) {
          addParserDiagnostic(
            cursor,
            'SYNTAX_INVALID_LIMIT',
            'После «ОГРАНИЧИТЬ» укажите целое положительное число строк.',
            valTok.span
          );
        }
        limitClause = {
          value: parsed,
          valueSpan: valTok.span,
          span: mergeSpans(kwTok.span, valTok.span),
        };
        lastMeaningfulSpan = valTok.span;
      } else {
        addParserDiagnostic(
          cursor,
          'SYNTAX_EXPECTED_LIMIT_NUMBER',
          'После «ОГРАНИЧИТЬ» укажите максимальное число строк, например: 500.',
          valTok.span
        );
        lastMeaningfulSpan = kwTok.span;
      }
      continue;
    }

    // Unexpected token at clause level — recover cleanly
    addParserDiagnostic(
      cursor,
      'SYNTAX_UNEXPECTED_TOKEN',
      `Неожиданное слово или символ «${tok.lexeme}». Ожидалась команда секции (ИЗ, ГДЕ, ПРОВЕРИТЬ, ВЫБРАТЬ и др.).`,
      tok.span
    );
    advanceToken(cursor);
  }

  if (!hasSemicolon) {
    addParserDiagnostic(
      cursor,
      'SYNTAX_MISSING_SEMICOLON',
      'Отсутствует точка с запятой «;» в конце запроса.',
      {
        from: lastMeaningfulSpan.to,
        to: lastMeaningfulSpan.to,
        line: lastMeaningfulSpan.endLine,
        column: lastMeaningfulSpan.endColumn,
        endLine: lastMeaningfulSpan.endLine,
        endColumn: lastMeaningfulSpan.endColumn,
      },
      [
        {
          label: 'Добавить «;» в конец',
          from: lastMeaningfulSpan.to,
          to: lastMeaningfulSpan.to,
          replacement: ';',
        },
      ]
    );
  }

  const fullSpan = mergeSpans(declTok.span, lastMeaningfulSpan);
  const base = {
    mode,
    title,
    titleSpan,
    from: fromNode,
    joins,
    where: whereClause,
    groupBy: groupByClause,
    having: havingClause,
    check: checkClause,
    computes,
    select,
    selectSpan,
    severity: severityClause,
    message: messageClause,
    orderBy,
    limit: limitClause,
    hasSemicolon,
    span: fullSpan,
  };

  const ast: AuditAst =
    mode === 'reconciliation'
      ? { ...base, kind: 'ReconciliationDeclaration', mode: 'reconciliation' }
      : mode === 'formula'
        ? { ...base, kind: 'FormulaDeclaration', mode: 'formula' }
        : { ...base, kind: 'RuleDeclaration', mode: 'rule' };

  return {
    ast,
    tokens: lexResult.tokens,
    comments: lexResult.comments,
    diagnostics: cursor.diagnostics,
  };
}
