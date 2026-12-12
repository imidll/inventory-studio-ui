import {
  DATE_ISO_PREFIX,
  formatSourceCellDisplay,
  isCellValueEmpty,
  isIsoDateCellValue,
  type SourceCellValue,
  type SourceColumnDef,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceFile,
} from '@/entities/source/types';

export type CellIssueSeverity = 'danger' | 'warning';

export interface CellIssue {
  severity: CellIssueSeverity;
  code: 'missing' | 'duplicate-key' | 'placeholder' | 'date-format' | 'number-format' | 'whitespace';
  label: string;
}

export interface DatasetDiagnosticsIndex {
  duplicateKeyValues: Set<string>;
  nonEmptyFractionByKey: Record<string, number>;
}

const MISSING_PLACEHOLDER_PATTERN =
  /^(?:—\s*не\s+задан\s*—|не\s+задан|н\/д|n\/a|null|undefined)$/i;

const RU_DATE_PATTERN = /^\d{2}\.\d{2}\.\d{4}$/;

export function buildDatasetDiagnosticsIndex(
  dataset: SourceDataset,
  rows: SourceDatasetRow[]
): DatasetDiagnosticsIndex {
  const duplicateKeyValues = new Set<string>();
  const keyCol = dataset.columns.find((c) => c.id === dataset.keyColumnId);

  if (keyCol) {
    const keyCounts = new Map<string, number>();
    for (const row of rows) {
      const val = row.cells[keyCol.key] ?? null;
      if (isCellValueEmpty(val)) continue;
      const normalized = String(val).trim().toLowerCase();
      keyCounts.set(normalized, (keyCounts.get(normalized) ?? 0) + 1);
    }
    for (const [k, count] of keyCounts.entries()) {
      if (count > 1) {
        duplicateKeyValues.add(k);
      }
    }
  }

  const nonEmptyFractionByKey: Record<string, number> = {};
  if (rows.length > 0) {
    for (const col of dataset.columns) {
      let nonEmptyCount = 0;
      for (const row of rows) {
        if (!isCellValueEmpty(row.cells[col.key] ?? null)) {
          nonEmptyCount += 1;
        }
      }
      nonEmptyFractionByKey[col.key] = nonEmptyCount / rows.length;
    }
  }

  return {
    duplicateKeyValues,
    nonEmptyFractionByKey,
  };
}

export function inspectDatasetCell(
  col: SourceColumnDef,
  rawValue: SourceCellValue,
  dataset: SourceDataset,
  index: DatasetDiagnosticsIndex
): CellIssue | null {
  const isKey = col.id === dataset.keyColumnId;
  const isEmpty = isCellValueEmpty(rawValue);

  if (isEmpty) {
    if (isKey) {
      return {
        severity: 'danger',
        code: 'missing',
        label: 'Пропущено ключевое значение',
      };
    }
    const nonEmptyFrac = index.nonEmptyFractionByKey[col.key] ?? 0;
    if (col.detectedType !== 'empty' && nonEmptyFrac >= 0.5) {
      return {
        severity: 'danger',
        code: 'missing',
        label: 'Пропущено значение',
      };
    }
    return null;
  }

  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (MISSING_PLACEHOLDER_PATTERN.test(trimmed)) {
      return {
        severity: 'danger',
        code: 'placeholder',
        label: `Не заполнено («${trimmed}»)`,
      };
    }
  }

  if (isKey) {
    const normalizedKey = String(rawValue).trim().toLowerCase();
    if (index.duplicateKeyValues.has(normalizedKey)) {
      return {
        severity: 'danger',
        code: 'duplicate-key',
        label: 'Дубликат ключевого значения',
      };
    }
  }

  if (col.detectedType === 'date' && !isIsoDateCellValue(rawValue)) {
    const str = String(rawValue).trim();
    if (!RU_DATE_PATTERN.test(str)) {
      return {
        severity: 'warning',
        code: 'date-format',
        label: `Нестандартный формат даты («${str}»)`,
      };
    }
  }

  if (col.detectedType === 'number' && typeof rawValue !== 'number') {
    return {
      severity: 'warning',
      code: 'number-format',
      label: `Нечисловое значение («${String(rawValue).trim()}»)`,
    };
  }

  if (typeof rawValue === 'string' && !rawValue.startsWith(DATE_ISO_PREFIX)) {
    if (rawValue !== rawValue.trim() || /\s{2,}/.test(rawValue)) {
      return {
        severity: 'warning',
        code: 'whitespace',
        label: 'Лишние пробелы в значении',
      };
    }
  }

  return null;
}

export function getDatasetRowSeverity(
  dataset: SourceDataset,
  row: SourceDatasetRow,
  index: DatasetDiagnosticsIndex,
  columnSeverityMap?: Map<string, CellIssueSeverity>
): CellIssueSeverity | null {
  let rowSeverity: CellIssueSeverity | null = null;
  for (const col of dataset.columns) {
    const rawVal = row.cells[col.key] ?? null;
    const issue = inspectDatasetCell(col, rawVal, dataset, index);
    if (!issue) continue;
    if (issue.severity === 'danger') {
      rowSeverity = 'danger';
      if (!columnSeverityMap) {
        return 'danger';
      }
    } else if (rowSeverity === null) {
      rowSeverity = 'warning';
    }
    if (columnSeverityMap) {
      const prevSeverity = columnSeverityMap.get(col.id);
      if (issue.severity === 'danger' || !prevSeverity) {
        columnSeverityMap.set(col.id, issue.severity);
      }
    }
  }
  return rowSeverity;
}

interface ProjectDiagnosticItem {
  id: string;
  datasetId: string;
  datasetName: string;
  fileName: string;
  rowNumber: number;
  columnId: string;
  columnLabel: string;
  severity: CellIssueSeverity;
  label: string;
  cellDisplay: string;
}

interface ProjectDiagnosticsSummary {
  errorCount: number;
  warningCount: number;
  items: ProjectDiagnosticItem[];
  truncated: boolean;
}

const MAX_DIAGNOSTIC_ITEMS = 300;

export function collectProjectDiagnostics(
  datasets: SourceDataset[],
  files: SourceFile[],
  rowsCache: Record<string, SourceDatasetRow[]>
): ProjectDiagnosticsSummary {
  const fileNameById = new Map(files.map((f) => [f.id, f.name]));
  const errorItems: ProjectDiagnosticItem[] = [];
  const warningItems: ProjectDiagnosticItem[] = [];
  let errorCount = 0;
  let warningCount = 0;

  for (const dataset of datasets) {
    const rows = rowsCache[dataset.id];
    if (!rows || rows.length === 0) continue;

    const index = buildDatasetDiagnosticsIndex(dataset, rows);
    const fileName = fileNameById.get(dataset.fileId) ?? 'Источник';

    for (const row of rows) {
      for (const col of dataset.columns) {
        const rawVal = row.cells[col.key] ?? null;
        const issue = inspectDatasetCell(col, rawVal, dataset, index);
        if (!issue) continue;

        if (issue.severity === 'danger') {
          errorCount += 1;
          if (errorItems.length < MAX_DIAGNOSTIC_ITEMS) {
            errorItems.push({
              id: `${dataset.id}:${row.rowNumber}:${col.id}`,
              datasetId: dataset.id,
              datasetName: dataset.name,
              fileName,
              rowNumber: row.rowNumber,
              columnId: col.id,
              columnLabel: col.label,
              severity: issue.severity,
              label: issue.label,
              cellDisplay: isCellValueEmpty(rawVal)
                ? '(пусто)'
                : formatSourceCellDisplay(rawVal, col.detectedType),
            });
          }
        } else {
          warningCount += 1;
          if (warningItems.length < MAX_DIAGNOSTIC_ITEMS) {
            warningItems.push({
              id: `${dataset.id}:${row.rowNumber}:${col.id}`,
              datasetId: dataset.id,
              datasetName: dataset.name,
              fileName,
              rowNumber: row.rowNumber,
              columnId: col.id,
              columnLabel: col.label,
              severity: issue.severity,
              label: issue.label,
              cellDisplay: isCellValueEmpty(rawVal)
                ? '(пусто)'
                : formatSourceCellDisplay(rawVal, col.detectedType),
            });
          }
        }
      }
    }
  }

  const combined = [...errorItems, ...warningItems].slice(0, MAX_DIAGNOSTIC_ITEMS);
  return {
    errorCount,
    warningCount,
    items: combined,
    truncated: errorCount + warningCount > combined.length,
  };
}

