import type { AuditResultColumn, AuditSeverity, AuditValueType } from '@/entities/audit/types';
import {
  formatAuditTypeLabel,
  formatBracketIdentifier,
  resolveColumnInDataset,
  resolveDatasetReference,
  type AuditColumnSchema,
  type AuditDatasetSchema,
  type AuditProjectSchema,
} from '@/features/audit/adapters/sourceSchemaAdapter';
import type {
  AstExpression,
  AuditAst,
  ComputeItemNode,
  FieldReferenceExpression,
  SourceReferenceNode,
} from '@/features/audit/language/ast';
import type { AuditDiagnostic } from '@/features/audit/language/diagnostics';
import { parseAuditDsl } from '@/features/audit/language/parser';
import {
  AUDIT_FUNCTION_MAP,
  AUDIT_SEVERITY_VALUES,
  type TextSpan,
} from '@/features/audit/language/tokens';

export interface ResolvedSourceBinding {
  alias: string;
  aliasLower: string;
  dataset: AuditDatasetSchema;
  node: SourceReferenceNode;
  isLeftJoinTarget: boolean;
}

interface ResolvedComputedField {
  name: string;
  nameLower: string;
  valueType: AuditValueType;
  node: ComputeItemNode;
}

export interface AnalyzedAuditQuery {
  ast: AuditAst | null;
  diagnostics: AuditDiagnostic[];
  hasErrors: boolean;
  sources: ResolvedSourceBinding[];
  sourcesByAliasLower: Map<string, ResolvedSourceBinding>;
  resolvedColumns: WeakMap<FieldReferenceExpression, AuditColumnSchema>;
  resolvedComputedRefs: WeakMap<FieldReferenceExpression, ResolvedComputedField>;
  computedFields: ResolvedComputedField[];
  outputColumns: AuditResultColumn[];
  effectiveSeverity: AuditSeverity;
  usesAggregation: boolean;
}

function expressionContainsAggregate(expr: AstExpression): boolean {
  switch (expr.kind) {
    case 'FunctionCall': {
      const spec = AUDIT_FUNCTION_MAP.get(expr.nameUpper);
      if (spec?.kind === 'aggregate') return true;
      return expr.args.some(expressionContainsAggregate);
    }
    case 'UnaryExpression':
      return expressionContainsAggregate(expr.operand);
    case 'BinaryExpression':
      return expressionContainsAggregate(expr.left) || expressionContainsAggregate(expr.right);
    case 'IsNull':
      return expressionContainsAggregate(expr.expression);
    case 'In':
      return (
        expressionContainsAggregate(expr.expression) ||
        expr.values.some(expressionContainsAggregate)
      );
    case 'Between':
      return (
        expressionContainsAggregate(expr.expression) ||
        expressionContainsAggregate(expr.low) ||
        expressionContainsAggregate(expr.high)
      );
    default:
      return false;
  }
}

function defaultColumnTitleForExpr(expr: AstExpression, idx: number): string {
  switch (expr.kind) {
    case 'FieldReference':
      return expr.columnName || `Столбец_${idx + 1}`;
    case 'FunctionCall':
      return `${expr.name}(...)`;
    default:
      return `Поле_${idx + 1}`;
  }
}

function typesCompatible(a: AuditValueType, b: AuditValueType): boolean {
  if (a === 'unknown' || b === 'unknown') return true;
  return a === b;
}

export function analyzeAuditDsl(
  sourceText: string,
  schema: AuditProjectSchema
): AnalyzedAuditQuery {
  const parsed = parseAuditDsl(sourceText);
  const diagnostics: AuditDiagnostic[] = [...parsed.diagnostics];
  let diagSeq = 1;

  const pushDiag = (
    severity: AuditDiagnostic['severity'],
    code: string,
    message: string,
    span: TextSpan,
    quickFixes?: AuditDiagnostic['quickFixes']
  ) => {
    diagnostics.push({
      id: `sem-${diagSeq++}`,
      code,
      severity,
      message,
      span,
      quickFixes,
    });
  };

  const sources: ResolvedSourceBinding[] = [];
  const sourcesByAliasLower = new Map<string, ResolvedSourceBinding>();
  const resolvedColumns = new WeakMap<FieldReferenceExpression, AuditColumnSchema>();
  const resolvedComputedRefs = new WeakMap<FieldReferenceExpression, ResolvedComputedField>();
  const computedFields: ResolvedComputedField[] = [];
  const computedByNameLower = new Map<string, ResolvedComputedField>();

  const ast = parsed.ast;
  if (!ast) {
    return {
      ast: null,
      diagnostics,
      hasErrors: diagnostics.some((d) => d.severity === 'error'),
      sources,
      sourcesByAliasLower,
      resolvedColumns,
      resolvedComputedRefs,
      computedFields,
      outputColumns: [],
      effectiveSeverity: 'medium',
      usesAggregation: false,
    };
  }

  const resolveSourceNode = (node: SourceReferenceNode, isLeftJoinTarget: boolean) => {
    const res = resolveDatasetReference(schema, node.fileName, node.sheetName);
    let resolvedDataset: AuditDatasetSchema | null = null;

    if (res.ok) {
      resolvedDataset = res.dataset;
    } else if (res.reason === 'missing-file') {
      const quickFixes = schema.datasets.slice(0, 4).map((ds) => ({
        label: `Выбрать ${formatBracketIdentifier(ds.fileName)}.${formatBracketIdentifier(ds.datasetName)}`,
        from: node.fileSpan?.from ?? node.span.from,
        to: node.sheetSpan.to,
        replacement: `${formatBracketIdentifier(ds.fileName)}.${formatBracketIdentifier(ds.datasetName)}`,
      }));
      pushDiag(
        'error',
        'SEM_MISSING_FILE',
        `Файл «${node.fileName ?? node.sheetName}» не найден в источниках проекта.`,
        node.fileSpan ?? node.span,
        quickFixes.length > 0 ? quickFixes : undefined
      );
    } else if (res.reason === 'missing-sheet') {
      const quickFixes = res.candidates.slice(0, 4).map((ds) => ({
        label: `Выбрать лист ${formatBracketIdentifier(ds.datasetName)}`,
        from: node.sheetSpan.from,
        to: node.sheetSpan.to,
        replacement: formatBracketIdentifier(ds.datasetName),
      }));
      pushDiag(
        'error',
        'SEM_MISSING_SHEET',
        node.fileName
          ? `В файле «${node.fileName}» не найден лист «${node.sheetName}».`
          : `Лист «${node.sheetName}» не найден в источниках проекта.`,
        node.sheetSpan,
        quickFixes.length > 0 ? quickFixes : undefined
      );
    } else {
      const quickFixes = res.candidates.slice(0, 4).map((ds) => ({
        label: `Уточнить: ${formatBracketIdentifier(ds.fileName)}.${formatBracketIdentifier(ds.datasetName)}`,
        from: node.span.from,
        to: node.sheetSpan.to,
        replacement: `${formatBracketIdentifier(ds.fileName)}.${formatBracketIdentifier(ds.datasetName)}`,
      }));
      pushDiag(
        'error',
        'SEM_AMBIGUOUS_SHEET',
        `Ссылка на лист «${node.sheetName}» неоднозначна. Укажите имя файла: [Файл].[Лист].`,
        node.sheetSpan,
        quickFixes.length > 0 ? quickFixes : undefined
      );
    }

    if (node.alias) {
      const aliasLower = node.alias.trim().toLowerCase();
      if (sourcesByAliasLower.has(aliasLower)) {
        const used = new Set(sourcesByAliasLower.keys());
        let suffix = 2;
        while (used.has(`${aliasLower}${suffix}`)) suffix += 1;
        const suggestedAlias = `${node.alias}${suffix}`;
        pushDiag(
          'error',
          'SEM_DUPLICATE_ALIAS',
          `Алиас «${node.alias}» уже используется в этом запросе.`,
          node.aliasSpan ?? node.span,
          node.aliasSpan
            ? [
                {
                  label: `Переименовать в «${suggestedAlias}»`,
                  from: node.aliasSpan.from,
                  to: node.aliasSpan.to,
                  replacement: suggestedAlias,
                },
              ]
            : undefined
        );
      } else if (resolvedDataset) {
        const binding: ResolvedSourceBinding = {
          alias: node.alias,
          aliasLower,
          dataset: resolvedDataset,
          node,
          isLeftJoinTarget,
        };
        sources.push(binding);
        sourcesByAliasLower.set(aliasLower, binding);
      }
    }
  };

  if (!ast.from) {
    pushDiag(
      'error',
      'SEM_MISSING_FROM',
      'Укажите основной источник с помощью команды «ИЗ [Файл.xlsx].[Лист] КАК алиас».',
      ast.titleSpan
    );
  } else {
    resolveSourceNode(ast.from, false);
  }

  for (const join of ast.joins) {
    resolveSourceNode(join.source, join.joinType === 'left');
  }

  // Mode-specific structural checks
  if (ast.mode === 'rule') {
    if (ast.joins.length > 0) {
      pushDiag(
        'error',
        'SEM_JOIN_IN_RULE',
        'Режим «ПРАВИЛО» проверяет один источник. Для сопоставления нескольких источников используйте «СВЕРКА».',
        ast.joins[0]!.span,
        [
          {
            label: 'Переключить команду на «СВЕРКА»',
            from: ast.span.from,
            to: ast.span.from + 'ПРАВИЛО'.length,
            replacement: 'СВЕРКА',
          },
        ]
      );
    }
    if (!ast.check) {
      pushDiag(
        'error',
        'SEM_MISSING_CHECK',
        'Для правила обязательно условие «ПРОВЕРИТЬ <логическое выражение>».',
        ast.span
      );
    }
    if (ast.computes.length > 0) {
      pushDiag(
        'error',
        'SEM_COMPUTE_ONLY_IN_FORMULA',
        'Секция «ВЫЧИСЛИТЬ» предназначена для режима «ФОРМУЛА».',
        ast.computes[0]!.span
      );
    }
  } else if (ast.mode === 'reconciliation') {
    if (ast.joins.length === 0 && !ast.groupBy) {
      pushDiag(
        'error',
        'SEM_RECONCILIATION_NEEDS_JOIN',
        'Для сверки добавьте соединение (СОЕДИНИТЬ / ЛЕВОЕ СОЕДИНЕНИЕ ... ПО ...) или группировку СГРУППИРОВАТЬ ПО для поиска дублей.',
        ast.from?.span ?? ast.span
      );
    }
    if (!ast.check) {
      pushDiag(
        'error',
        'SEM_MISSING_CHECK',
        'Для сверки обязательно условие «ПРОВЕРИТЬ <логическое выражение>».',
        ast.span
      );
    }
    if (ast.computes.length > 0) {
      pushDiag(
        'error',
        'SEM_COMPUTE_ONLY_IN_FORMULA',
        'Секция «ВЫЧИСЛИТЬ» предназначена для режима «ФОРМУЛА».',
        ast.computes[0]!.span
      );
    }
  } else if (ast.mode === 'formula') {
    if (ast.computes.length === 0) {
      pushDiag(
        'error',
        'SEM_MISSING_COMPUTE',
        'Для формулы укажите хотя бы одно выражение в секции «ВЫЧИСЛИТЬ <выражение> КАК [Имя]».',
        ast.span
      );
    }
    if (ast.check) {
      pushDiag(
        'error',
        'SEM_CHECK_NOT_ALLOWED_IN_FORMULA',
        'В режиме «ФОРМУЛА» команда «ПРОВЕРИТЬ» не используется: формулы вычисляют значения без создания замечаний.',
        ast.check.span
      );
    }
  }

  if (ast.select.length === 0) {
    pushDiag(
      'error',
      'SEM_MISSING_SELECT',
      'Укажите отображаемые столбцы в секции «ВЫБРАТЬ».',
      ast.span
    );
  }

  // Validate severity value if specified
  let effectiveSeverity: AuditSeverity = 'medium';
  if (ast.severity) {
    if (!ast.severity.parsed) {
      const allowed = AUDIT_SEVERITY_VALUES.map((s) => `'${s.literal}'`).join(', ');
      pushDiag(
        'error',
        'SEM_INVALID_SEVERITY',
        `Недопустимая важность «${ast.severity.raw}». Допустимые значения: ${allowed}.`,
        ast.severity.valueSpan,
        AUDIT_SEVERITY_VALUES.map((s) => ({
          label: `Заменить на '${s.literal}'`,
          from: ast.severity!.valueSpan.from,
          to: ast.severity!.valueSpan.to,
          replacement: `'${s.literal}'`,
        }))
      );
    } else {
      effectiveSeverity = ast.severity.parsed;
    }
  }

  interface EvalContextOptions {
    allowAggregates: boolean;
    allowComputedRefs: boolean;
  }

  const inferExpressionType = (
    expr: AstExpression,
    ctx: EvalContextOptions
  ): AuditValueType => {
    switch (expr.kind) {
      case 'Literal':
        if (expr.valueType === 'number') return 'number';
        if (expr.valueType === 'string') return 'text';
        if (expr.valueType === 'boolean') return 'boolean';
        return 'unknown';

      case 'Star':
        return 'unknown';

      case 'FieldReference': {
        if (expr.qualifier) {
          const binding = sourcesByAliasLower.get(expr.qualifier.toLowerCase());
          if (!binding) {
            const firstBinding = sources[0];
            pushDiag(
              'error',
              'SEM_UNKNOWN_ALIAS',
              `Алиас источника «${expr.qualifier}» не объявлен в ИЗ / СОЕДИНИТЬ.`,
              expr.qualifierSpan ?? expr.span,
              firstBinding && expr.qualifierSpan
                ? [
                    {
                      label: `Использовать «${firstBinding.alias}»`,
                      from: expr.qualifierSpan.from,
                      to: expr.qualifierSpan.to,
                      replacement: firstBinding.alias,
                    },
                  ]
                : undefined
            );
            return 'unknown';
          }

          if (!expr.columnName) {
            return 'unknown';
          }

          const colRes = resolveColumnInDataset(binding.dataset, expr.columnName);
          if (colRes.ok) {
            resolvedColumns.set(expr, colRes.column);
            return colRes.column.valueType;
          }
          if (colRes.reason === 'ambiguous-column') {
            const colsList = colRes.candidates.map((c) => c.excelLetter).join(', ');
            pushDiag(
              'error',
              'SEM_AMBIGUOUS_COLUMN',
              `Название столбца «${expr.columnName}» неоднозначно (столбцы ${colsList}). Укажите столбец с буквой.`,
              expr.columnSpan,
              colRes.candidates.slice(0, 5).map((c) => ({
                label: `Выбрать ${formatBracketIdentifier(c.canonicalBracketName)}`,
                from: expr.columnSpan.from,
                to: expr.columnSpan.to,
                replacement: formatBracketIdentifier(c.canonicalBracketName),
              }))
            );
            return 'unknown';
          }
          const availableFixes = binding.dataset.columns.slice(0, 4).map((c) => ({
            label: `Заменить на ${formatBracketIdentifier(c.canonicalBracketName)}`,
            from: expr.columnSpan.from,
            to: expr.columnSpan.to,
            replacement: formatBracketIdentifier(c.canonicalBracketName),
          }));
          pushDiag(
            'error',
            'SEM_MISSING_COLUMN',
            `В листе «${binding.dataset.datasetName}» нет столбца «${expr.columnName}».`,
            expr.columnSpan,
            availableFixes.length > 0 ? availableFixes : undefined
          );
          return 'unknown';
        }

        // Bare reference without qualifier: check computed fields when allowed
        if (ctx.allowComputedRefs) {
          const computed = computedByNameLower.get(expr.columnName.trim().toLowerCase());
          if (computed) {
            resolvedComputedRefs.set(expr, computed);
            return computed.valueType;
          }
        }

        // Check if user wrote bare column name without alias when sources exist
        if (sources.length === 1 && sources[0]) {
          const singleBinding = sources[0];
          const colRes = resolveColumnInDataset(singleBinding.dataset, expr.columnName);
          if (colRes.ok) {
            pushDiag(
              'error',
              'SEM_UNQUALIFIED_COLUMN',
              `Укажите алиас перед столбцом: ${singleBinding.alias}.${formatBracketIdentifier(colRes.column.canonicalBracketName)}.`,
              expr.span,
              [
                {
                  label: `Добавить алиас ${singleBinding.alias}.`,
                  from: expr.span.from,
                  to: expr.span.to,
                  replacement: `${singleBinding.alias}.${formatBracketIdentifier(colRes.column.canonicalBracketName)}`,
                },
              ]
            );
            return colRes.column.valueType;
          }
        }

        pushDiag(
          'error',
          'SEM_UNKNOWN_IDENTIFIER',
          ctx.allowComputedRefs
            ? `Не найдено поле или вычисляемый столбец «${expr.columnName}».`
            : `Неизвестное поле «${expr.columnName}». Укажите алиас и столбец: алиас.[Столбец].`,
          expr.span
        );
        return 'unknown';
      }

      case 'UnaryExpression': {
        const innerType = inferExpressionType(expr.operand, ctx);
        if (expr.operator === 'НЕ') {
          if (innerType !== 'boolean' && innerType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_NOT',
              `Оператор «НЕ» ожидает логическое выражение, получено «${formatAuditTypeLabel(innerType)}».`,
              expr.span
            );
          }
          return 'boolean';
        }
        if (innerType !== 'number' && innerType !== 'unknown') {
          pushDiag(
            'error',
            'SEM_TYPE_MISMATCH_SIGN',
            `Унарный оператор «${expr.operator}» применим только к числу.`,
            expr.span
          );
        }
        return 'number';
      }

      case 'BinaryExpression': {
        const leftType = inferExpressionType(expr.left, ctx);
        const rightType = inferExpressionType(expr.right, ctx);
        const op = expr.operator;

        if (op === 'И' || op === 'ИЛИ') {
          if (leftType !== 'boolean' && leftType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_LOGIC',
              `Слева от «${op}» ожидается логическое выражение, получено «${formatAuditTypeLabel(leftType)}».`,
              expr.left.span
            );
          }
          if (rightType !== 'boolean' && rightType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_LOGIC',
              `Справа от «${op}» ожидается логическое выражение, получено «${formatAuditTypeLabel(rightType)}».`,
              expr.right.span
            );
          }
          return 'boolean';
        }

        if (op === '+' || op === '-' || op === '*' || op === '/' || op === '%') {
          if (leftType !== 'number' && leftType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_ARITH',
              `Операция «${op}» требует число слева, получено «${formatAuditTypeLabel(leftType)}».`,
              expr.left.span
            );
          }
          if (rightType !== 'number' && rightType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_ARITH',
              `Операция «${op}» требует число справа, получено «${formatAuditTypeLabel(rightType)}».`,
              expr.right.span
            );
          }
          if (
            (op === '/' || op === '%') &&
            expr.right.kind === 'Literal' &&
            expr.right.valueType === 'number' &&
            expr.right.value === 0
          ) {
            pushDiag(
              'error',
              'SEM_DIVISION_BY_ZERO',
              'В формуле обнаружено деление на ноль.',
              expr.right.span
            );
          }
          return 'number';
        }

        if (op === 'СОДЕРЖИТ') {
          if (leftType !== 'text' && leftType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_CONTAINS',
              `Оператор «СОДЕРЖИТ» ожидает текст слева, получено «${formatAuditTypeLabel(leftType)}».`,
              expr.left.span
            );
          }
          if (rightType !== 'text' && rightType !== 'unknown') {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_CONTAINS',
              `Оператор «СОДЕРЖИТ» ожидает текст справа, получено «${formatAuditTypeLabel(rightType)}».`,
              expr.right.span
            );
          }
          return 'boolean';
        }

        // Comparison operators (=, !=, <>, >, >=, <, <=)
        const leftIsNull = expr.left.kind === 'Literal' && expr.left.valueType === 'null';
        const rightIsNull = expr.right.kind === 'Literal' && expr.right.valueType === 'null';
        if (leftIsNull || rightIsNull) {
          pushDiag(
            'warning',
            'SEM_COMPARE_WITH_NULL',
            'Для проверки на пустоту (NULL) используйте «ЕСТЬ NULL» или «ЕСТЬ НЕ NULL».',
            expr.span
          );
          return 'boolean';
        }

        if (!typesCompatible(leftType, rightType)) {
          pushDiag(
            'error',
            'SEM_TYPE_MISMATCH_COMPARE',
            `Нельзя сравнить тип «${formatAuditTypeLabel(leftType)}» со значением типа «${formatAuditTypeLabel(rightType)}».`,
            expr.span
          );
        }
        return 'boolean';
      }

      case 'IsNull':
        inferExpressionType(expr.expression, ctx);
        return 'boolean';

      case 'In': {
        const baseType = inferExpressionType(expr.expression, ctx);
        if (expr.values.length === 0) {
          pushDiag(
            'error',
            'SEM_EMPTY_IN_LIST',
            'Список значений после «В (...)» не должен быть пустым.',
            expr.span
          );
        }
        for (const item of expr.values) {
          const itemType = inferExpressionType(item, ctx);
          if (!typesCompatible(baseType, itemType)) {
            pushDiag(
              'error',
              'SEM_TYPE_MISMATCH_IN',
              `Значение типа «${formatAuditTypeLabel(itemType)}» несовместимо с типом «${formatAuditTypeLabel(baseType)}» в списке В (...).`,
              item.span
            );
          }
        }
        return 'boolean';
      }

      case 'Between': {
        const targetType = inferExpressionType(expr.expression, ctx);
        const lowType = inferExpressionType(expr.low, ctx);
        const highType = inferExpressionType(expr.high, ctx);
        if (!typesCompatible(targetType, lowType)) {
          pushDiag(
            'error',
            'SEM_TYPE_MISMATCH_BETWEEN',
            `Нижняя граница МЕЖДУ имеет несовместимый тип «${formatAuditTypeLabel(lowType)}».`,
            expr.low.span
          );
        }
        if (!typesCompatible(targetType, highType)) {
          pushDiag(
            'error',
            'SEM_TYPE_MISMATCH_BETWEEN',
            `Верхняя граница МЕЖДУ имеет несовместимый тип «${formatAuditTypeLabel(highType)}».`,
            expr.high.span
          );
        }
        return 'boolean';
      }

      case 'FunctionCall': {
        const spec = AUDIT_FUNCTION_MAP.get(expr.nameUpper);
        if (!spec) {
          pushDiag(
            'error',
            'SEM_UNKNOWN_FUNCTION',
            `Неизвестная функция «${expr.name}». Используйте встроенные русские функции (ПУСТО, МОДУЛЬ, ОКРУГЛИТЬ, КОЛИЧЕСТВО и др.).`,
            expr.nameSpan
          );
          for (const arg of expr.args) inferExpressionType(arg, ctx);
          return 'unknown';
        }

        if (spec.kind === 'aggregate' && !ctx.allowAggregates) {
          pushDiag(
            'error',
            'SEM_AGGREGATE_NOT_ALLOWED',
            `Агрегатная функция «${spec.name}» допустима только в секциях ВЫБРАТЬ, ИМЕЮЩИЕ, ПРОВЕРИТЬ (при СГРУППИРОВАТЬ ПО) или СОРТИРОВАТЬ ПО.`,
            expr.nameSpan
          );
        }

        if (expr.args.length < spec.minArgs || expr.args.length > spec.maxArgs) {
          const expected =
            spec.minArgs === spec.maxArgs
              ? `${spec.minArgs}`
              : `от ${spec.minArgs} до ${spec.maxArgs}`;
          pushDiag(
            'error',
            'SEM_WRONG_ARG_COUNT',
            `Функция «${spec.name}» ожидает аргументов: ${expected}, передано: ${expr.args.length}.`,
            expr.span
          );
        }

        const argTypes: AuditValueType[] = [];
        for (let idx = 0; idx < expr.args.length; idx += 1) {
          const arg = expr.args[idx]!;
          if (arg.kind === 'Star') {
            if (spec.name !== 'КОЛИЧЕСТВО') {
              pushDiag(
                'error',
                'SEM_STAR_ONLY_IN_COUNT',
                `Аргумент «*» поддерживается только функцией КОЛИЧЕСТВО(*).`,
                arg.span
              );
            }
            argTypes.push('unknown');
            continue;
          }
          const t = inferExpressionType(arg, ctx);
          argTypes.push(t);
          const paramSpec = spec.params[idx];
          if (
            paramSpec &&
            paramSpec.acceptedTypes !== 'any' &&
            t !== 'unknown' &&
            !paramSpec.acceptedTypes.includes(t)
          ) {
            pushDiag(
              'error',
              'SEM_WRONG_ARG_TYPE',
              `Параметр «${paramSpec.name}» функции «${spec.name}» ожидает тип «${paramSpec.acceptedTypes.map(formatAuditTypeLabel).join(' / ')}», получено «${formatAuditTypeLabel(t)}».`,
              arg.span
            );
          }
        }

        if (spec.returnType === 'same_as_first') {
          return argTypes[0] ?? 'unknown';
        }
        if (spec.returnType === 'coalesce') {
          const first = argTypes[0] ?? 'unknown';
          const second = argTypes[1] ?? 'unknown';
          return first !== 'unknown' ? first : second;
        }
        return spec.returnType;
      }
    }
  };

  // 1. Validate JOIN conditions (cannot use aggregates or computed fields)
  for (const join of ast.joins) {
    if (join.condition) {
      const condType = inferExpressionType(join.condition, {
        allowAggregates: false,
        allowComputedRefs: false,
      });
      if (condType !== 'boolean' && condType !== 'unknown') {
        pushDiag(
          'error',
          'SEM_JOIN_CONDITION_NOT_BOOL',
          'Условие соединения ПО должно возвращать логическое значение (например: лев.[Код] = прав.[Код]).',
          join.condition.span
        );
      }
    }
  }

  // 2. Validate WHERE clause
  if (ast.where) {
    const whereType = inferExpressionType(ast.where.expression, {
      allowAggregates: false,
      allowComputedRefs: false,
    });
    if (whereType !== 'boolean' && whereType !== 'unknown') {
      pushDiag(
        'error',
        'SEM_WHERE_NOT_BOOL',
        'В условии ГДЕ ожидается логическое выражение.',
        ast.where.expression.span
      );
    }
  }

  // 3. Validate GROUP BY
  if (ast.groupBy) {
    for (const expr of ast.groupBy.expressions) {
      if (expressionContainsAggregate(expr)) {
        pushDiag(
          'error',
          'SEM_AGGREGATE_IN_GROUP_BY',
          'В секции «СГРУППИРОВАТЬ ПО» нельзя использовать агрегатные функции.',
          expr.span
        );
      }
      inferExpressionType(expr, {
        allowAggregates: false,
        allowComputedRefs: false,
      });
    }
  }

  // Detect whether query uses aggregation
  const usesAggregation =
    Boolean(ast.groupBy) ||
    Boolean(ast.having) ||
    (ast.check ? expressionContainsAggregate(ast.check.expression) : false) ||
    ast.select.some((item) => expressionContainsAggregate(item.expression));

  // 4. Validate HAVING
  if (ast.having) {
    const havingType = inferExpressionType(ast.having.expression, {
      allowAggregates: true,
      allowComputedRefs: false,
    });
    if (havingType !== 'boolean' && havingType !== 'unknown') {
      pushDiag(
        'error',
        'SEM_HAVING_NOT_BOOL',
        'В условии ИМЕЮЩИЕ ожидается логическое выражение.',
        ast.having.expression.span
      );
    }
  }

  // 5. Validate COMPUTE (ФОРМУЛА)
  for (const computeItem of ast.computes) {
    const itemType = inferExpressionType(computeItem.expression, {
      allowAggregates: usesAggregation,
      allowComputedRefs: true,
    });

    if (!computeItem.alias || !computeItem.alias.trim()) {
      pushDiag(
        'error',
        'SEM_COMPUTE_MISSING_ALIAS',
        'Каждое выражение в «ВЫЧИСЛИТЬ» должно иметь имя: ВЫЧИСЛИТЬ <выражение> КАК [Имя поля].',
        computeItem.span,
        [
          {
            label: 'Добавить «КАК [Вычисление]»',
            from: computeItem.span.to,
            to: computeItem.span.to,
            replacement: ' КАК [Вычисление]',
          },
        ]
      );
    } else {
      const lower = computeItem.alias.trim().toLowerCase();
      if (computedByNameLower.has(lower)) {
        pushDiag(
          'error',
          'SEM_DUPLICATE_COMPUTED_ALIAS',
          `Вычисляемое поле «${computeItem.alias}» уже объявлено выше.`,
          computeItem.aliasSpan ?? computeItem.span
        );
      } else {
        const resolved: ResolvedComputedField = {
          name: computeItem.alias.trim(),
          nameLower: lower,
          valueType: itemType,
          node: computeItem,
        };
        computedFields.push(resolved);
        computedByNameLower.set(lower, resolved);
      }
    }
  }

  // 6. Validate CHECK (ПРОВЕРИТЬ)
  if (ast.check) {
    const checkType = inferExpressionType(ast.check.expression, {
      allowAggregates: usesAggregation,
      allowComputedRefs: false,
    });
    if (checkType !== 'boolean' && checkType !== 'unknown') {
      pushDiag(
        'error',
        'SEM_CHECK_NOT_BOOL',
        'В условии ПРОВЕРИТЬ ожидается логическое выражение.',
        ast.check.expression.span
      );
    }
  }

  // 7. Validate SELECT (ВЫБРАТЬ)
  const outputColumns: AuditResultColumn[] = [];
  const seenOutputNames = new Set<string>();
  ast.select.forEach((proj, idx) => {
    const projType = inferExpressionType(proj.expression, {
      allowAggregates: usesAggregation,
      allowComputedRefs: ast.mode === 'formula' || computedFields.length > 0,
    });
    const label = (proj.alias?.trim() || defaultColumnTitleForExpr(proj.expression, idx)).trim();
    const labelLower = label.toLowerCase();
    if (seenOutputNames.has(labelLower)) {
      pushDiag(
        'error',
        'SEM_DUPLICATE_OUTPUT_COLUMN',
        `Имя выходного столбца «${label}» повторяется в «ВЫБРАТЬ». Задайте уникальный псевдоним через КАК [...].`,
        proj.aliasSpan ?? proj.span
      );
    } else {
      seenOutputNames.add(labelLower);
    }
    outputColumns.push({
      key: `out_${idx}`,
      label,
      type: projType,
    });
  });

  // 8. Validate ORDER BY (СОРТИРОВАТЬ ПО)
  for (const orderItem of ast.orderBy) {
    inferExpressionType(orderItem.expression, {
      allowAggregates: usesAggregation,
      allowComputedRefs: ast.mode === 'formula' || computedFields.length > 0,
    });
  }

  // 9. Validate {alias.[Col]} / {[Computed]} interpolations inside СООБЩЕНИЕ template
  if (ast.message) {
    const msg = ast.message.template;
    const refRegex = /\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = refRegex.exec(msg)) !== null) {
      const inner = (m[1] ?? '').trim();
      const dotMatch = inner.match(/^([^\s.]+)\.\[(.+)\]$/);
      if (dotMatch) {
        const alias = dotMatch[1]!;
        const col = dotMatch[2]!.replace(/\]\]/g, ']');
        const binding = sourcesByAliasLower.get(alias.toLowerCase());
        if (!binding) {
          pushDiag(
            'warning',
            'SEM_MSG_UNKNOWN_ALIAS',
            `В шаблоне СООБЩЕНИЕ указан неизвестный алиас «${alias}».`,
            ast.message.valueSpan
          );
        } else {
          const colRes = resolveColumnInDataset(binding.dataset, col);
          if (!colRes.ok) {
            pushDiag(
              'warning',
              'SEM_MSG_UNKNOWN_COLUMN',
              `В шаблоне СООБЩЕНИЕ столбец «${col}» не найден в источнике «${alias}».`,
              ast.message.valueSpan
            );
          }
        }
      }
    }
  }

  diagnostics.sort((a, b) => a.span.from - b.span.from);

  return {
    ast,
    diagnostics,
    hasErrors: diagnostics.some((d) => d.severity === 'error'),
    sources,
    sourcesByAliasLower,
    resolvedColumns,
    resolvedComputedRefs,
    computedFields,
    outputColumns,
    effectiveSeverity,
    usesAggregation,
  };
}
