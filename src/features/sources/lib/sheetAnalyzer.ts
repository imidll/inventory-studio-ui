import {
  DATE_ISO_PREFIX,
  isCellValueEmpty,
  isIsoDateCellValue,
  type SourceCellValue,
  type SourceColumnDef,
  type SourceColumnType,
  type SourceDatasetRow,
} from '@/entities/source/types';

export type SheetConfidence = 'high' | 'low';

export interface SuspiciousRowInfo {
  rowIndex: number;
  reason: 'summary' | 'repeated-header' | 'divider';
}

export interface AnalyzedSheetDraft {
  recommendedHeaderRowIndex: number | null;
  confidence: SheetConfidence;
  reason: string;
  totalRows: number;
  columnCount: number;
  autoExcludedRowIndices: number[];
  suspiciousRows: SuspiciousRowInfo[];
  suggestedKeyColumnId: string | null;
  columns: SourceColumnDef[];
}

const SUMMARY_ROW_PATTERN =
  /^(итого|всего|подитог|общий\s+итог|итого\s+по|total|subtotal|grand\s+total)(?:$|[\s:;.,\-–—()])/i;

const KEY_COLUMN_HINT_PATTERN =
  /(инвентар|инв\.?\s*№|артикул|код\s*объекта|sku|серийн|штрих|номенклатур|(?:^|[\s_-])id(?:$|[\s_-]))/i;

const HEADER_KEYWORD_PATTERN =
  /(инвентар|наименован|объект|мол|участ|количеств|отклонен|стоимост|сумм|дат|статус|качеств|примечан|артикул|код|номер|единиц|категор|склад)/i;

function isRowCompletelyEmpty(row: SourceCellValue[]): boolean {
  return row.every((cell) => isCellValueEmpty(cell));
}

function isLikelySummaryRow(row: SourceCellValue[]): boolean {
  const nonEmpty = row.filter((cell) => !isCellValueEmpty(cell));
  if (nonEmpty.length === 0) return false;
  const firstTwo = nonEmpty.slice(0, 2);
  return firstTwo.some((cell) => {
    if (typeof cell !== 'string') return false;
    return SUMMARY_ROW_PATTERN.test(cell.trim());
  });
}

function isDividerRow(row: SourceCellValue[]): boolean {
  const nonEmpty = row.filter((cell) => !isCellValueEmpty(cell));
  if (nonEmpty.length === 0) return false;
  return nonEmpty.every((cell) => {
    if (typeof cell !== 'string') return false;
    const trimmed = cell.trim();
    return /^[-=_*—–.\s]{2,}$/.test(trimmed);
  });
}

function isRepeatedHeaderRow(
  row: SourceCellValue[],
  columns: SourceColumnDef[],
  headerRowIndex: number | null
): boolean {
  if (headerRowIndex === null || columns.length === 0) return false;
  const namedCols = columns.filter((c) => c.originalHeader.trim().length > 0);
  if (namedCols.length < 2) return false;
  let matches = 0;
  for (const col of namedCols) {
    const val = normalizeCellText(row[col.index] ?? null).toLowerCase();
    if (val && val === col.originalHeader.trim().toLowerCase()) {
      matches += 1;
    }
  }
  return matches / namedCols.length >= 0.75;
}

function normalizeCellText(value: SourceCellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    if (value.startsWith(DATE_ISO_PREFIX)) {
      return value.slice(DATE_ISO_PREFIX.length, DATE_ISO_PREFIX.length + 10);
    }
    return value.trim();
  }
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  return String(value);
}

function isTextHeaderCandidate(value: SourceCellValue): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || isIsoDateCellValue(trimmed)) return false;
  // Pure numeric strings shouldn't score well as headers
  if (/^[-+]?\d+([.,]\d+)?$/.test(trimmed)) return false;
  return true;
}

function getColumnCount(rows: SourceCellValue[][]): number {
  let maxCols = 0;
  for (const row of rows) {
    let lastNonEmpty = -1;
    for (let i = row.length - 1; i >= 0; i -= 1) {
      if (!isCellValueEmpty(row[i] ?? null)) {
        lastNonEmpty = i;
        break;
      }
    }
    if (lastNonEmpty + 1 > maxCols) {
      maxCols = lastNonEmpty + 1;
    }
  }
  return maxCols;
}

function detectColumnType(
  rows: SourceCellValue[][],
  colIndex: number,
  startRowIndex: number
): SourceColumnType {
  let numberCount = 0;
  let dateCount = 0;
  let textCount = 0;

  const limit = Math.min(rows.length, startRowIndex + 200);
  for (let r = startRowIndex; r < limit; r += 1) {
    const val = rows[r]?.[colIndex] ?? null;
    if (isCellValueEmpty(val)) continue;
    if (isIsoDateCellValue(val)) {
      dateCount += 1;
    } else if (typeof val === 'number') {
      numberCount += 1;
    } else {
      textCount += 1;
    }
  }

  const total = numberCount + dateCount + textCount;
  if (total === 0) return 'empty';
  if (dateCount / total >= 0.7) return 'date';
  if (numberCount / total >= 0.7) return 'number';
  return 'text';
}

export function buildColumnsForHeaderRow(
  rows: SourceCellValue[][],
  headerRowIndex: number | null,
  explicitColumnCount?: number
): SourceColumnDef[] {
  const columnCount = Math.max(1, explicitColumnCount ?? getColumnCount(rows));
  const dataStartIndex = headerRowIndex === null ? 0 : headerRowIndex + 1;

  if (headerRowIndex === null) {
    return Array.from({ length: columnCount }, (_, colIndex) => ({
      id: `col_${colIndex}`,
      key: `col_${colIndex}`,
      label: `Столбец ${colIndex + 1}`,
      originalHeader: '',
      index: colIndex,
      detectedType: detectColumnType(rows, colIndex, 0),
    }));
  }

  const headerRow = rows[headerRowIndex] ?? [];
  const countsByNormalized = new Map<string, number>();
  const columns: SourceColumnDef[] = [];

  for (let colIndex = 0; colIndex < columnCount; colIndex += 1) {
    const rawHeader = normalizeCellText(headerRow[colIndex] ?? null);
    let label = rawHeader || `Столбец ${colIndex + 1}`;

    if (rawHeader) {
      const key = rawHeader.toLowerCase();
      const seen = (countsByNormalized.get(key) ?? 0) + 1;
      countsByNormalized.set(key, seen);
      if (seen > 1) {
        label = `${rawHeader} (${seen})`;
      }
    }

    columns.push({
      id: `col_${colIndex}`,
      key: `col_${colIndex}`,
      label,
      originalHeader: rawHeader,
      index: colIndex,
      detectedType: detectColumnType(rows, colIndex, dataStartIndex),
    });
  }

  return columns;
}

export function computeAutoExcludedRowIndices(
  rows: SourceCellValue[][],
  headerRowIndex: number | null
): number[] {
  const startRow = headerRowIndex === null ? 0 : headerRowIndex + 1;
  const excluded: number[] = [];

  for (let r = startRow; r < rows.length; r += 1) {
    const row = rows[r] ?? [];
    if (isRowCompletelyEmpty(row)) {
      excluded.push(r);
    }
  }
  return excluded;
}

export function detectSuspiciousRows(
  rows: SourceCellValue[][],
  columns: SourceColumnDef[],
  headerRowIndex: number | null
): SuspiciousRowInfo[] {
  const startRow = headerRowIndex === null ? 0 : headerRowIndex + 1;
  const result: SuspiciousRowInfo[] = [];

  for (let r = startRow; r < rows.length; r += 1) {
    const row = rows[r] ?? [];
    if (isRowCompletelyEmpty(row)) continue;
    if (isDividerRow(row)) {
      result.push({ rowIndex: r, reason: 'divider' });
    } else if (isRepeatedHeaderRow(row, columns, headerRowIndex)) {
      result.push({ rowIndex: r, reason: 'repeated-header' });
    } else if (isLikelySummaryRow(row)) {
      result.push({ rowIndex: r, reason: 'summary' });
    }
  }

  return result;
}

export function suggestKeyColumnId(
  rows: SourceCellValue[][],
  columns: SourceColumnDef[],
  headerRowIndex: number | null
): string | null {
  if (columns.length === 0) return null;
  const startRow = headerRowIndex === null ? 0 : headerRowIndex + 1;
  const sampleEnd = Math.min(rows.length, startRow + 150);

  let bestCol: { id: string; score: number } | null = null;

  for (const col of columns) {
    const headerText = `${col.label} ${col.originalHeader}`.trim();
    const matchesKeyword = KEY_COLUMN_HINT_PATTERN.test(headerText);
    if (!matchesKeyword) continue;

    let nonEmptyCount = 0;
    const seen = new Set<string>();
    for (let r = startRow; r < sampleEnd; r += 1) {
      const val = rows[r]?.[col.index] ?? null;
      if (isCellValueEmpty(val)) continue;
      nonEmptyCount += 1;
      seen.add(normalizeCellText(val).toLowerCase());
    }

    if (nonEmptyCount === 0) continue;
    const uniqueness = seen.size / nonEmptyCount;
    if (uniqueness >= 0.75) {
      const score = uniqueness * 10 + (col.index === 0 ? 1 : 0);
      if (!bestCol || score > bestCol.score) {
        bestCol = { id: col.id, score };
      }
    }
  }

  return bestCol?.id ?? null;
}

export function analyzeSheetStructure(rows: SourceCellValue[][]): AnalyzedSheetDraft {
  const columnCount = getColumnCount(rows);
  if (rows.length === 0 || columnCount === 0) {
    return {
      recommendedHeaderRowIndex: null,
      confidence: 'low',
      reason: 'Лист не содержит непустых ячеек.',
      totalRows: 0,
      columnCount: 0,
      autoExcludedRowIndices: [],
      suspiciousRows: [],
      suggestedKeyColumnId: null,
      columns: [],
    };
  }

  const scanLimit = Math.min(rows.length, 20);
  const candidates: Array<{
    rowIndex: number;
    score: number;
    fillRatio: number;
    textRatio: number;
    uniqueRatio: number;
    keywordHits: number;
    hasDataBelow: boolean;
  }> = [];

  for (let r = 0; r < scanLimit; r += 1) {
    const row = rows[r] ?? [];
    if (isRowCompletelyEmpty(row)) continue;

    let nonEmpty = 0;
    let textCandidates = 0;
    let keywordHits = 0;
    const uniqueValues = new Set<string>();

    for (let c = 0; c < columnCount; c += 1) {
      const cell = row[c] ?? null;
      if (isCellValueEmpty(cell)) continue;
      nonEmpty += 1;
      const text = normalizeCellText(cell);
      uniqueValues.add(text.toLowerCase());
      if (isTextHeaderCandidate(cell)) {
        textCandidates += 1;
        if (HEADER_KEYWORD_PATTERN.test(text)) {
          keywordHits += 1;
        }
      }
    }

    if (nonEmpty === 0) continue;

    const fillRatio = nonEmpty / columnCount;
    const textRatio = textCandidates / nonEmpty;
    const uniqueRatio = uniqueValues.size / nonEmpty;

    let nextNonEmptyRow: SourceCellValue[] | null = null;
    for (let nr = r + 1; nr < Math.min(rows.length, r + 4); nr += 1) {
      const candidateNext = rows[nr] ?? [];
      if (!isRowCompletelyEmpty(candidateNext)) {
        nextNonEmptyRow = candidateNext;
        break;
      }
    }

    const hasDataBelow = nextNonEmptyRow !== null;
    let nextRowHasNumericOrDate = false;
    if (nextNonEmptyRow) {
      nextRowHasNumericOrDate = nextNonEmptyRow.some(
        (val) => typeof val === 'number' || isIsoDateCellValue(val)
      );
    }

    let score = 0;
    score += fillRatio * 3.5;
    score += textRatio * 3.0;
    score += uniqueRatio * 2.0;
    score += Math.min(keywordHits, 4) * 0.9;
    if (hasDataBelow) score += 1.2;
    if (nextRowHasNumericOrDate) score += 1.5;
    if (isLikelySummaryRow(row)) score -= 4.0;
    if (columnCount >= 3 && nonEmpty === 1) score -= 3.5; // Banner / title row above real table
    if (r === 0) score += 0.35;

    candidates.push({
      rowIndex: r,
      score,
      fillRatio,
      textRatio,
      uniqueRatio,
      keywordHits,
      hasDataBelow,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const runnerUp = candidates[1];

  if (!top) {
    const columns = buildColumnsForHeaderRow(rows, null, columnCount);
    return {
      recommendedHeaderRowIndex: null,
      confidence: 'low',
      reason: 'Не удалось распознать заголовки — проверьте начало таблицы.',
      totalRows: rows.length,
      columnCount,
      autoExcludedRowIndices: computeAutoExcludedRowIndices(rows, null),
      suspiciousRows: detectSuspiciousRows(rows, columns, null),
      suggestedKeyColumnId: null,
      columns,
    };
  }

  // Determine confidence conservatively so ambiguous/shifted headers ask for user review
  const hasMultipleNonEmptyRows = rows.filter((r) => !isRowCompletelyEmpty(r)).length >= 2;
  const margin = runnerUp ? top.score - runnerUp.score : 3.0;
  const headerIsShifted = top.rowIndex > 0;
  const strongShape =
    top.fillRatio >= 0.65 &&
    top.textRatio >= 0.7 &&
    top.uniqueRatio >= 0.85 &&
    top.hasDataBelow &&
    hasMultipleNonEmptyRows;

  // Confident when header is at row 0 with clear shape OR at row >= 1 only if very decisive banner skip AND clear keywords
  let confidence: SheetConfidence;
  let reason: string;

  if (!hasMultipleNonEmptyRows) {
    confidence = 'low';
    reason = 'В листе недостаточно строк для уверенного распознавания структуры.';
  } else if (top.textRatio < 0.5) {
    confidence = 'low';
    reason = 'Первая строка похожа на данные, а не на заголовки — проверьте режим «Без заголовков».';
  } else if (headerIsShifted) {
    confidence = 'low';
    reason = `Заголовки обнаружены со смещением (строка ${top.rowIndex + 1}) — подтвердите положение маркера.`;
  } else if (!strongShape || (margin < 0.8 && top.keywordHits < 2)) {
    confidence = 'low';
    reason = 'Структура заголовков неоднозначна — проверьте маркер строки заголовков.';
  } else {
    confidence = 'high';
    reason = 'Заголовки распознаны автоматически в 1-й строке.';
  }

  const headerRowIndex = top.textRatio < 0.35 ? null : top.rowIndex;
  const columns = buildColumnsForHeaderRow(rows, headerRowIndex, columnCount);
  const autoExcludedRowIndices = computeAutoExcludedRowIndices(rows, headerRowIndex);
  const suspiciousRows = detectSuspiciousRows(rows, columns, headerRowIndex);
  const suggestedKeyColumnId = suggestKeyColumnId(rows, columns, headerRowIndex);

  return {
    recommendedHeaderRowIndex: headerRowIndex,
    confidence,
    reason,
    totalRows: rows.length,
    columnCount,
    autoExcludedRowIndices,
    suspiciousRows,
    suggestedKeyColumnId,
    columns,
  };
}

export function buildDatasetRowsFromMatrix(
  rows: SourceCellValue[][],
  columns: SourceColumnDef[],
  headerRowIndex: number | null,
  excludedRowIndices: Set<number>
): SourceDatasetRow[] {
  const startRow = headerRowIndex === null ? 0 : headerRowIndex + 1;
  const result: SourceDatasetRow[] = [];
  let rowCounter = 1;

  for (let r = startRow; r < rows.length; r += 1) {
    if (excludedRowIndices.has(r)) continue;
    const rawRow = rows[r] ?? [];
    const cells: Record<string, SourceCellValue> = {};
    for (const col of columns) {
      cells[col.key] = rawRow[col.index] ?? null;
    }
    result.push({
      rowNumber: rowCounter,
      originalRowIndex: r,
      cells,
    });
    rowCounter += 1;
  }

  return result;
}
