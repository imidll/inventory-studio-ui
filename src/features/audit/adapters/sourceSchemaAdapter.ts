import type { AuditValueType } from '@/entities/audit/types';
import type {
  SourceColumnDef,
  SourceColumnType,
  SourceDataset,
  SourceFile,
} from '@/entities/source/types';

export interface AuditColumnSchema {
  columnId: string;
  key: string;
  index: number;
  excelLetter: string;
  originalHeader: string;
  isEmptyHeader: boolean;
  isDuplicateHeader: boolean;
  /** Canonical name inserted inside brackets: e.g. "Количество" or "Количество (столбец D)" or "Столбец без названия (C)" */
  canonicalBracketName: string;
  /** Human-readable display title in autocomplete/tooltips */
  displayLabel: string;
  valueType: AuditValueType;
  sourceDetectedType: SourceColumnType;
}

export interface AuditDatasetSchema {
  fileId: string;
  fileName: string;
  datasetId: string;
  datasetName: string;
  sheetIndex: number;
  rowCount: number;
  columns: AuditColumnSchema[];
}

export interface AuditProjectSchema {
  datasets: AuditDatasetSchema[];
  byFileAndSheetKey: Map<string, AuditDatasetSchema[]>;
  bySheetOnlyKey: Map<string, AuditDatasetSchema[]>;
  byDatasetId: Map<string, AuditDatasetSchema>;
  byFileId: Map<string, SourceFile>;
}

function columnIndexToExcelLetter(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let result = '';
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

function mapSourceTypeToAuditType(type: SourceColumnType): AuditValueType {
  switch (type) {
    case 'number':
      return 'number';
    case 'date':
      return 'date';
    case 'text':
      return 'text';
    case 'empty':
    default:
      return 'unknown';
  }
}

export function formatAuditTypeLabel(type: AuditValueType): string {
  switch (type) {
    case 'number':
      return 'Число';
    case 'text':
      return 'Текст';
    case 'date':
      return 'Дата';
    case 'boolean':
      return 'Логическое';
    case 'unknown':
    default:
      return 'Неизвестный';
  }
}

function escapeBracketIdentifier(name: string): string {
  return name.replace(/\]/g, ']]');
}

export function formatBracketIdentifier(name: string): string {
  return `[${escapeBracketIdentifier(name)}]`;
}

function normalizeLookupName(value: string): string {
  return value.trim().toLowerCase();
}

function buildColumnsForDataset(columns: SourceColumnDef[]): AuditColumnSchema[] {
  const headerCounts = new Map<string, number>();
  for (const col of columns) {
    const raw = (col.originalHeader || col.label || '').trim();
    if (raw) {
      const key = normalizeLookupName(raw);
      headerCounts.set(key, (headerCounts.get(key) ?? 0) + 1);
    }
  }

  return columns.map((col) => {
    const excelLetter = columnIndexToExcelLetter(col.index);
    const rawHeader = (col.originalHeader || col.label || '').trim();
    const isEmptyHeader = rawHeader.length === 0;
    const isDuplicateHeader =
      !isEmptyHeader && (headerCounts.get(normalizeLookupName(rawHeader)) ?? 0) > 1;

    const canonicalBracketName = isEmptyHeader
      ? `Столбец без названия (${excelLetter})`
      : isDuplicateHeader
        ? `${rawHeader} (столбец ${excelLetter})`
        : rawHeader;

    const displayLabel = isEmptyHeader
      ? `Столбец без названия (${excelLetter})`
      : isDuplicateHeader
        ? `${rawHeader} (столбец ${excelLetter})`
        : rawHeader;

    return {
      columnId: col.id,
      key: col.key,
      index: col.index,
      excelLetter,
      originalHeader: rawHeader,
      isEmptyHeader,
      isDuplicateHeader,
      canonicalBracketName,
      displayLabel,
      valueType: mapSourceTypeToAuditType(col.detectedType),
      sourceDetectedType: col.detectedType,
    };
  });
}

export function buildAuditProjectSchema(
  files: SourceFile[],
  datasets: SourceDataset[]
): AuditProjectSchema {
  const byFileId = new Map<string, SourceFile>();
  for (const file of files) {
    byFileId.set(file.id, file);
  }

  const datasetSchemas: AuditDatasetSchema[] = [];
  const byFileAndSheetKey = new Map<string, AuditDatasetSchema[]>();
  const bySheetOnlyKey = new Map<string, AuditDatasetSchema[]>();
  const byDatasetId = new Map<string, AuditDatasetSchema>();

  for (const ds of datasets) {
    const file = byFileId.get(ds.fileId);
    if (!file || file.status === 'error') continue;

    const schema: AuditDatasetSchema = {
      fileId: file.id,
      fileName: file.name,
      datasetId: ds.id,
      datasetName: ds.name,
      sheetIndex: ds.sheetIndex,
      rowCount: ds.rowCount,
      columns: buildColumnsForDataset(ds.columns),
    };

    datasetSchemas.push(schema);
    byDatasetId.set(schema.datasetId, schema);

    const compositeKey = `${normalizeLookupName(file.name)}::${normalizeLookupName(ds.name)}`;
    const existingComposite = byFileAndSheetKey.get(compositeKey) ?? [];
    existingComposite.push(schema);
    byFileAndSheetKey.set(compositeKey, existingComposite);

    const sheetKey = normalizeLookupName(ds.name);
    const existingSheet = bySheetOnlyKey.get(sheetKey) ?? [];
    existingSheet.push(schema);
    bySheetOnlyKey.set(sheetKey, existingSheet);
  }

  datasetSchemas.sort((a, b) => {
    const fileCmp = a.fileName.localeCompare(b.fileName, 'ru');
    if (fileCmp !== 0) return fileCmp;
    return a.sheetIndex - b.sheetIndex;
  });

  return {
    datasets: datasetSchemas,
    byFileAndSheetKey,
    bySheetOnlyKey,
    byDatasetId,
    byFileId,
  };
}

export type SourceResolutionResult =
  | { ok: true; dataset: AuditDatasetSchema }
  | {
      ok: false;
      reason: 'missing-file' | 'missing-sheet' | 'ambiguous-sheet';
      candidates: AuditDatasetSchema[];
    };

export function resolveDatasetReference(
  schema: AuditProjectSchema,
  fileName: string | undefined,
  sheetName: string
): SourceResolutionResult {
  const normalizedSheet = normalizeLookupName(sheetName);

  if (fileName !== undefined) {
    const normalizedFile = normalizeLookupName(fileName);
    const matchingFiles = schema.datasets.filter(
      (ds) => normalizeLookupName(ds.fileName) === normalizedFile
    );
    if (matchingFiles.length === 0) {
      return { ok: false, reason: 'missing-file', candidates: [] };
    }
    const exactMatches =
      schema.byFileAndSheetKey.get(`${normalizedFile}::${normalizedSheet}`) ?? [];
    if (exactMatches.length === 1 && exactMatches[0]) {
      return { ok: true, dataset: exactMatches[0] };
    }
    if (exactMatches.length > 1) {
      return { ok: false, reason: 'ambiguous-sheet', candidates: exactMatches };
    }
    return { ok: false, reason: 'missing-sheet', candidates: matchingFiles };
  }

  const sheetMatches = schema.bySheetOnlyKey.get(normalizedSheet) ?? [];
  if (sheetMatches.length === 1 && sheetMatches[0]) {
    return { ok: true, dataset: sheetMatches[0] };
  }
  if (sheetMatches.length > 1) {
    return { ok: false, reason: 'ambiguous-sheet', candidates: sheetMatches };
  }
  return { ok: false, reason: 'missing-sheet', candidates: [] };
}

export type ColumnResolutionResult =
  | { ok: true; column: AuditColumnSchema }
  | {
      ok: false;
      reason: 'missing-column' | 'ambiguous-column';
      candidates: AuditColumnSchema[];
    };

export function resolveColumnInDataset(
  dataset: AuditDatasetSchema,
  rawColumnName: string
): ColumnResolutionResult {
  const normalized = normalizeLookupName(rawColumnName);

  // 1. Exact canonical match (handles disambiguated "(столбец D)" and "Столбец без названия (C)")
  const exactCanonical = dataset.columns.filter(
    (col) => normalizeLookupName(col.canonicalBracketName) === normalized
  );
  if (exactCanonical.length === 1 && exactCanonical[0]) {
    return { ok: true, column: exactCanonical[0] };
  }

  // 2. Match by raw originalHeader
  const byHeader = dataset.columns.filter(
    (col) => !col.isEmptyHeader && normalizeLookupName(col.originalHeader) === normalized
  );
  if (byHeader.length === 1 && byHeader[0]) {
    return { ok: true, column: byHeader[0] };
  }
  if (byHeader.length > 1) {
    return { ok: false, reason: 'ambiguous-column', candidates: byHeader };
  }

  return { ok: false, reason: 'missing-column', candidates: [] };
}
