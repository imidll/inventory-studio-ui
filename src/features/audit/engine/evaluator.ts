import type { AuditCellValue, AuditSourceRowRef } from '@/entities/audit/types';
import { DATE_ISO_PREFIX, type SourceDatasetRow } from '@/entities/source/types';
import { AuditRuntimeError } from '@/features/audit/engine/executionLimits';
import type { AstExpression } from '@/features/audit/language/ast';
import type {
  AnalyzedAuditQuery,
  ResolvedSourceBinding,
} from '@/features/audit/language/semanticAnalyzer';

export interface JoinedSourceSlot {
  binding: ResolvedSourceBinding;
  row: SourceDatasetRow | null;
}

export interface EvaluationRowContext {
  slotsByAliasLower: Map<string, JoinedSourceSlot>;
  sourceRefs: AuditSourceRowRef[];
  computedByNameLower?: Map<string, AuditCellValue>;
  groupRows?: EvaluationRowContext[];
}

function tryParseDateMs(value: AuditCellValue | undefined): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith(DATE_ISO_PREFIX)) {
    const iso = trimmed.slice(DATE_ISO_PREFIX.length);
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : null;
  }

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }

  // RU DD.MM.YYYY
  const ruMatch = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (ruMatch) {
    const day = Number(ruMatch[1]);
    const month = Number(ruMatch[2]);
    const year = Number(ruMatch[3]);
    const dt = Date.UTC(year, month - 1, day);
    return Number.isFinite(dt) ? dt : null;
  }

  return null;
}

function isValueEmpty(value: AuditCellValue | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
}

function normalizeTextForCompare(value: AuditCellValue | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    if (value.startsWith(DATE_ISO_PREFIX)) {
      return value.slice(DATE_ISO_PREFIX.length).slice(0, 10);
    }
    return value;
  }
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'ИСТИНА' : 'ЛОЖЬ';
  return null;
}

function compareValues(a: AuditCellValue | undefined, b: AuditCellValue | undefined): number | null {
  if (a === null || a === undefined || b === null || b === undefined) {
    return null;
  }

  if (typeof a === 'number' && typeof b === 'number') {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return a === b ? 0 : a < b ? -1 : 1;
  }

  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a === b ? 0 : a ? 1 : -1;
  }

  const dateA = tryParseDateMs(a);
  const dateB = tryParseDateMs(b);
  if (dateA !== null && dateB !== null) {
    // Compare by UTC calendar day when comparing dates unless exact time differs
    return dateA === dateB ? 0 : dateA < dateB ? -1 : 1;
  }

  const strA = normalizeTextForCompare(a);
  const strB = normalizeTextForCompare(b);
  if (strA === null || strB === null) return null;
  if (strA === strB) return 0;
  return strA < strB ? -1 : 1;
}

export function compareForSort(
  a: AuditCellValue | undefined,
  b: AuditCellValue | undefined
): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;

  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  const dateA = tryParseDateMs(a);
  const dateB = tryParseDateMs(b);
  if (dateA !== null && dateB !== null) {
    return dateA - dateB;
  }
  return String(a).localeCompare(String(b), 'ru');
}

function toNumeric(value: AuditCellValue | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

export function evaluateExpression(
  expr: AstExpression,
  ctx: EvaluationRowContext,
  analysis: AnalyzedAuditQuery
): AuditCellValue {
  switch (expr.kind) {
    case 'Literal':
      return expr.value;

    case 'Star':
      return 1;

    case 'FieldReference': {
      if (expr.qualifier) {
        const slot = ctx.slotsByAliasLower.get(expr.qualifier.toLowerCase());
        if (!slot || !slot.row) return null;
        const resolvedCol = analysis.resolvedColumns.get(expr);
        if (!resolvedCol) return null;
        const raw = slot.row.cells[resolvedCol.key];
        return raw === undefined ? null : raw;
      }

      if (ctx.computedByNameLower) {
        const keyLower = expr.columnName.trim().toLowerCase();
        if (ctx.computedByNameLower.has(keyLower)) {
          return ctx.computedByNameLower.get(keyLower) ?? null;
        }
      }
      return null;
    }

    case 'UnaryExpression': {
      const val = evaluateExpression(expr.operand, ctx, analysis);
      if (expr.operator === 'НЕ') {
        if (val === null) return null;
        return !val;
      }
      const num = toNumeric(val);
      if (num === null) return null;
      return expr.operator === '-' ? -num : num;
    }

    case 'IsNull': {
      const val = evaluateExpression(expr.expression, ctx, analysis);
      const isNull = val === null || val === undefined;
      return expr.negated ? !isNull : isNull;
    }

    case 'In': {
      const left = evaluateExpression(expr.expression, ctx, analysis);
      if (left === null || left === undefined) return null;
      let hasNullInList = false;
      for (const item of expr.values) {
        const candidate = evaluateExpression(item, ctx, analysis);
        if (candidate === null || candidate === undefined) {
          hasNullInList = true;
          continue;
        }
        const cmp = compareValues(left, candidate);
        if (cmp === 0) {
          return expr.negated ? false : true;
        }
      }
      if (hasNullInList) return null;
      return expr.negated ? true : false;
    }

    case 'Between': {
      const target = evaluateExpression(expr.expression, ctx, analysis);
      const low = evaluateExpression(expr.low, ctx, analysis);
      const high = evaluateExpression(expr.high, ctx, analysis);
      const cmpLow = compareValues(target, low);
      const cmpHigh = compareValues(target, high);
      if (cmpLow === null || cmpHigh === null) return null;
      return cmpLow >= 0 && cmpHigh <= 0;
    }

    case 'BinaryExpression': {
      const op = expr.operator;
      if (op === 'И') {
        const left = evaluateExpression(expr.left, ctx, analysis);
        if (left === false) return false;
        const right = evaluateExpression(expr.right, ctx, analysis);
        if (right === false) return false;
        if (left === true && right === true) return true;
        return null;
      }

      if (op === 'ИЛИ') {
        const left = evaluateExpression(expr.left, ctx, analysis);
        if (left === true) return true;
        const right = evaluateExpression(expr.right, ctx, analysis);
        if (right === true) return true;
        if (left === false && right === false) return false;
        return null;
      }

      const left = evaluateExpression(expr.left, ctx, analysis);
      const right = evaluateExpression(expr.right, ctx, analysis);

      if (op === 'СОДЕРЖИТ') {
        if (left === null || right === null) return false;
        return String(left).toLowerCase().includes(String(right).toLowerCase());
      }

      if (op === '+' || op === '-' || op === '*' || op === '/' || op === '%') {
        const a = toNumeric(left);
        const b = toNumeric(right);
        if (a === null || b === null) return null;
        if (op === '+') return a + b;
        if (op === '-') return a - b;
        if (op === '*') return a * b;
        if (b === 0) {
          throw new AuditRuntimeError('Деление на ноль при расчёте выражения.');
        }
        return op === '/' ? a / b : a % b;
      }

      const cmp = compareValues(left, right);
      if (cmp === null) return null;
      switch (op) {
        case '=':
          return cmp === 0;
        case '!=':
        case '<>':
          return cmp !== 0;
        case '>':
          return cmp > 0;
        case '>=':
          return cmp >= 0;
        case '<':
          return cmp < 0;
        case '<=':
          return cmp <= 0;
      }
      return null;
    }

    case 'FunctionCall': {
      const fn = expr.nameUpper;

      // Aggregate functions over ctx.groupRows
      if (
        fn === 'КОЛИЧЕСТВО' ||
        fn === 'СУММА' ||
        fn === 'СРЕДНЕЕ' ||
        fn === 'МИНИМУМ' ||
        fn === 'МАКСИМУМ'
      ) {
        const rows = ctx.groupRows ?? [ctx];
        const arg = expr.args[0];

        if (fn === 'КОЛИЧЕСТВО') {
          if (!arg || arg.kind === 'Star') {
            return rows.length;
          }
          let count = 0;
          for (const rowCtx of rows) {
            const val = evaluateExpression(arg, rowCtx, analysis);
            if (val !== null && val !== undefined) count += 1;
          }
          return count;
        }

        if (!arg) return null;

        if (fn === 'СУММА' || fn === 'СРЕДНЕЕ') {
          let sum = 0;
          let count = 0;
          for (const rowCtx of rows) {
            const val = toNumeric(evaluateExpression(arg, rowCtx, analysis));
            if (val !== null) {
              sum += val;
              count += 1;
            }
          }
          if (count === 0) return null;
          return fn === 'СУММА' ? sum : sum / count;
        }

        // МИНИМУМ / МАКСИМУМ
        let best: AuditCellValue = null;
        for (const rowCtx of rows) {
          const val = evaluateExpression(arg, rowCtx, analysis);
          if (val === null || val === undefined) continue;
          if (best === null) {
            best = val;
            continue;
          }
          const cmp = compareValues(val, best);
          if (cmp !== null) {
            if ((fn === 'МИНИМУМ' && cmp < 0) || (fn === 'МАКСИМУМ' && cmp > 0)) {
              best = val;
            }
          }
        }
        return best;
      }

      // Scalar functions
      switch (fn) {
        case 'ПУСТО': {
          const v = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          return isValueEmpty(v);
        }
        case 'ЕСЛИПУСТО': {
          const first = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          if (!isValueEmpty(first)) return first;
          return expr.args[1] ? evaluateExpression(expr.args[1], ctx, analysis) : null;
        }
        case 'МОДУЛЬ': {
          const num = toNumeric(
            expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null
          );
          return num === null ? null : Math.abs(num);
        }
        case 'ОКРУГЛИТЬ': {
          const num = toNumeric(
            expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null
          );
          if (num === null) return null;
          const digitsRaw = expr.args[1]
            ? toNumeric(evaluateExpression(expr.args[1], ctx, analysis))
            : 0;
          const digits = digitsRaw === null ? 0 : Math.max(0, Math.min(10, Math.trunc(digitsRaw)));
          const factor = 10 ** digits;
          return Math.round((num + Number.EPSILON) * factor) / factor;
        }
        case 'НИЖНИЙРЕГИСТР': {
          const v = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          return v === null ? null : String(v).toLowerCase();
        }
        case 'ВЕРХНИЙРЕГИСТР': {
          const v = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          return v === null ? null : String(v).toUpperCase();
        }
        case 'СОКРАТИТЬПРОБЕЛЫ': {
          const v = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          return v === null ? null : String(v).trim().replace(/\s+/g, ' ');
        }
        case 'ДЛИНА': {
          const v = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          return v === null ? null : String(v).length;
        }
        case 'СОДЕРЖИТ': {
          const text = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          const sub = expr.args[1] ? evaluateExpression(expr.args[1], ctx, analysis) : null;
          if (text === null || sub === null) return false;
          return String(text).toLowerCase().includes(String(sub).toLowerCase());
        }
        case 'НАЧИНАЕТСЯС': {
          const text = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          const prefix = expr.args[1] ? evaluateExpression(expr.args[1], ctx, analysis) : null;
          if (text === null || prefix === null) return false;
          return String(text).toLowerCase().startsWith(String(prefix).toLowerCase());
        }
        case 'ЗАКАНЧИВАЕТСЯНА': {
          const text = expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null;
          const suffix = expr.args[1] ? evaluateExpression(expr.args[1], ctx, analysis) : null;
          if (text === null || suffix === null) return false;
          return String(text).toLowerCase().endsWith(String(suffix).toLowerCase());
        }
        case 'ДАТА': {
          const year = toNumeric(
            expr.args[0] ? evaluateExpression(expr.args[0], ctx, analysis) : null
          );
          const month = toNumeric(
            expr.args[1] ? evaluateExpression(expr.args[1], ctx, analysis) : null
          );
          const day = toNumeric(
            expr.args[2] ? evaluateExpression(expr.args[2], ctx, analysis) : null
          );
          if (year === null || month === null || day === null) return null;
          const y = Math.trunc(year);
          const m = Math.trunc(month);
          const d = Math.trunc(day);
          const dt = new Date(Date.UTC(y, m - 1, d));
          if (
            dt.getUTCFullYear() !== y ||
            dt.getUTCMonth() !== m - 1 ||
            dt.getUTCDate() !== d
          ) {
            throw new AuditRuntimeError(`Некорректная дата: ДАТА(${y}, ${m}, ${d}).`);
          }
          return `${DATE_ISO_PREFIX}${dt.toISOString()}`;
        }
        default:
          throw new AuditRuntimeError(`Функция «${expr.name}» не поддерживается в выполнении.`);
      }
    }
  }
}

export function formatDisplayCellValue(value: AuditCellValue | undefined): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 'ИСТИНА' : 'ЛОЖЬ';
  if (typeof value === 'number') {
    return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 }).format(value);
  }
  if (typeof value === 'string' && value.startsWith(DATE_ISO_PREFIX)) {
    const ms = Date.parse(value.slice(DATE_ISO_PREFIX.length));
    if (Number.isFinite(ms)) {
      return new Intl.DateTimeFormat('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(ms));
    }
  }
  return String(value);
}

export function renderAuditMessageTemplate(
  template: string | undefined,
  ctx: EvaluationRowContext,
  analysis: AnalyzedAuditQuery
): string {
  if (!template) return '';
  return template.replace(/\{([^{}]+)\}/g, (full, rawInner: string) => {
    const inner = rawInner.trim();
    const dotMatch = inner.match(/^([^\s.]+)\.\[(.+)\]$/);
    if (dotMatch) {
      const aliasLower = dotMatch[1]!.toLowerCase();
      const colName = dotMatch[2]!.replace(/\]\]/g, ']').toLowerCase();
      const slot = ctx.slotsByAliasLower.get(aliasLower);
      if (!slot) return full;
      if (!slot.row) return 'NULL';
      const col = slot.binding.dataset.columns.find(
        (c) =>
          c.canonicalBracketName.toLowerCase() === colName ||
          c.originalHeader.toLowerCase() === colName
      );
      if (!col) return full;
      return formatDisplayCellValue(slot.row.cells[col.key] ?? null);
    }

    if (inner.startsWith('[') && inner.endsWith(']') && ctx.computedByNameLower) {
      const key = inner.slice(1, -1).replace(/\]\]/g, ']').trim().toLowerCase();
      if (ctx.computedByNameLower.has(key)) {
        return formatDisplayCellValue(ctx.computedByNameLower.get(key));
      }
    }

    // Also try matching output column alias
    for (const proj of analysis.ast?.select ?? []) {
      const label = proj.alias?.trim();
      if (label && label.toLowerCase() === inner.toLowerCase()) {
        return formatDisplayCellValue(evaluateExpression(proj.expression, ctx, analysis));
      }
    }
    return full;
  });
}
