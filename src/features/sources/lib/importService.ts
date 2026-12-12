import * as XLSX from 'xlsx';
import {
  DATE_ISO_PREFIX,
  createSourceId,
  type SourceCellValue,
  type SourceColumnDef,
  type SourceDataset,
  type SourceDatasetRow,
  type SourceExtension,
  type SourceFile,
} from '@/entities/source/types';
import {
  analyzeSheetStructure,
  buildColumnsForHeaderRow,
  buildDatasetRowsFromMatrix,
  computeAutoExcludedRowIndices,
  detectSuspiciousRows,
  suggestKeyColumnId,
  type SheetConfidence,
  type SuspiciousRowInfo,
} from '@/features/sources/lib/sheetAnalyzer';

export type ReviewSheetStatus = 'ready' | 'needs-review' | 'error' | 'skipped';

export interface ReviewSheetItem {
  id: string;
  fileDraftId: string;
  sheetName: string;
  sheetIndex: number;
  rawRows: SourceCellValue[][];
  columnCount: number;
  headerRowIndex: number | null;
  keyColumnId: string | null;
  columns: SourceColumnDef[];
  excludedColumnIds: string[];
  excludedRowIndices: number[];
  suspiciousRows: SuspiciousRowInfo[];
  confidence: SheetConfidence;
  confidenceReason: string;
  confirmedByUser: boolean;
  skipped: boolean;
  errorMessage?: string;
}

export interface ReviewFileDraft {
  id: string;
  fileName: string;
  displayName: string;
  extension: SourceExtension | null;
  sizeBytes: number;
  folderIdOverride: string | null | undefined; // undefined means inherit session destination
  status: 'ready' | 'error';
  errorMessage?: string;
  sheets: ReviewSheetItem[];
}

export interface BatchCommitProgress {
  phase: 'preparing' | 'saving' | 'done' | 'cancelled';
  processedSheets: number;
  totalSheets: number;
  currentLabel: string;
}

export interface BatchCommitResult {
  cancelled: boolean;
  savedFileCount: number;
  savedSheetCount: number;
  savedRowCount: number;
  skippedSheetCount: number;
  errorCount: number;
  files: SourceFile[];
  datasets: SourceDataset[];
  rowsByDatasetId: Record<string, SourceDatasetRow[]>;
  errors: string[];
}

const SUPPORTED_EXTENSIONS = new Set<SourceExtension>(['xlsx', 'xls', 'csv']);

export function getReviewSheetStatus(sheet: ReviewSheetItem): ReviewSheetStatus {
  if (sheet.errorMessage) return 'error';
  if (sheet.skipped) return 'skipped';
  if (sheet.columns.length > 0 && sheet.excludedColumnIds.length >= sheet.columns.length) {
    return 'error';
  }
  if (sheet.confidence === 'low' && !sheet.confirmedByUser) return 'needs-review';
  return 'ready';
}

function extractFileExtension(fileName: string): SourceExtension | null {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  if (SUPPORTED_EXTENSIONS.has(ext as SourceExtension)) {
    return ext as SourceExtension;
  }
  return null;
}

function normalizeSheetJsCell(raw: unknown): SourceCellValue {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    // Normalize noon local to avoid UTC midnight shift when displaying ru-RU date
    const safeDate = new Date(
      raw.getFullYear(),
      raw.getMonth(),
      raw.getDate(),
      12,
      0,
      0,
      0
    );
    return `${DATE_ISO_PREFIX}${safeDate.toISOString()}`;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'boolean') {
    return raw;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return String(raw);
}

function decodeCsvBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // UTF-8 BOM check
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1251').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

function sheetToMatrix(sheet: XLSX.WorkSheet): SourceCellValue[][] {
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });

  // Trim trailing completely empty rows
  let lastNonEmptyRow = -1;
  const normalizedRows: SourceCellValue[][] = rawMatrix.map((row, idx) => {
    const cells = Array.isArray(row) ? row.map(normalizeSheetJsCell) : [];
    if (cells.some((c) => c !== null)) {
      lastNonEmptyRow = idx;
    }
    return cells;
  });

  if (lastNonEmptyRow < 0) {
    return [];
  }

  return normalizedRows.slice(0, lastNonEmptyRow + 1);
}

export async function parseLocalFileToReviewDraft(file: File): Promise<ReviewFileDraft> {
  const fileDraftId = createSourceId('draft-file');
  const extension = extractFileExtension(file.name);

  if (!extension) {
    return {
      id: fileDraftId,
      fileName: file.name,
      displayName: file.name,
      extension: null,
      sizeBytes: file.size,
      folderIdOverride: undefined,
      status: 'error',
      errorMessage: 'Неподдерживаемый формат файла. Допустимы только .xlsx, .xls и .csv.',
      sheets: [],
    };
  }

  if (file.size === 0) {
    return {
      id: fileDraftId,
      fileName: file.name,
      displayName: file.name,
      extension,
      sizeBytes: 0,
      folderIdOverride: undefined,
      status: 'error',
      errorMessage: 'Файл пуст (0 байт) и не содержит данных для импорта.',
      sheets: [],
    };
  }

  try {
    const buffer = await file.arrayBuffer();
    let workbook: XLSX.WorkBook;

    if (extension === 'csv') {
      const text = decodeCsvBuffer(buffer);
      if (!text.trim()) {
        return {
          id: fileDraftId,
          fileName: file.name,
          displayName: file.name,
          extension,
          sizeBytes: file.size,
          folderIdOverride: undefined,
          status: 'error',
          errorMessage: 'CSV-файл не содержит текстовых строк.',
          sheets: [],
        };
      }
      workbook = XLSX.read(text, {
        type: 'string',
        cellDates: true,
        raw: false,
      });
    } else {
      if (extension === 'xlsx') {
        const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
        const isZip = head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b;
        const isOle2 =
          head.length >= 4 &&
          head[0] === 0xd0 &&
          head[1] === 0xcf &&
          head[2] === 0x11 &&
          head[3] === 0xe0;
        if (!isZip && !isOle2) {
          return {
            id: fileDraftId,
            fileName: file.name,
            displayName: file.name,
            extension,
            sizeBytes: file.size,
            folderIdOverride: undefined,
            status: 'error',
            errorMessage: 'Файл повреждён или не является корректной книгой Excel (.xlsx).',
            sheets: [],
          };
        }
      }
      workbook = XLSX.read(buffer, {
        type: 'array',
        cellDates: true,
      });
    }

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return {
        id: fileDraftId,
        fileName: file.name,
        displayName: file.name,
        extension,
        sizeBytes: file.size,
        folderIdOverride: undefined,
        status: 'error',
        errorMessage: 'В книге не найдено ни одного листа.',
        sheets: [],
      };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const sheets: ReviewSheetItem[] = workbook.SheetNames.map((rawSheetName, index) => {
      const sheetName = extension === 'csv' ? baseName || rawSheetName : rawSheetName;
      const ws = workbook.Sheets[rawSheetName];
      const sheetId = createSourceId('draft-sheet');

      if (!ws) {
        return {
          id: sheetId,
          fileDraftId,
          sheetName,
          sheetIndex: index,
          rawRows: [],
          columnCount: 0,
          headerRowIndex: null,
          keyColumnId: null,
          columns: [],
          excludedColumnIds: [],
          excludedRowIndices: [],
          suspiciousRows: [],
          confidence: 'low',
          confidenceReason: 'Не удалось прочитать лист из книги.',
          confirmedByUser: false,
          skipped: false,
          errorMessage: 'Лист отсутствует или повреждён в структуре книги.',
        };
      }

      const matrix = sheetToMatrix(ws);
      if (matrix.length === 0) {
        return {
          id: sheetId,
          fileDraftId,
          sheetName,
          sheetIndex: index,
          rawRows: [],
          columnCount: 0,
          headerRowIndex: null,
          keyColumnId: null,
          columns: [],
          excludedColumnIds: [],
          excludedRowIndices: [],
          suspiciousRows: [],
          confidence: 'low',
          confidenceReason: 'Лист пуст.',
          confirmedByUser: false,
          skipped: false,
          errorMessage: 'Лист пуст и не содержит непустых ячеек.',
        };
      }

      const analysis = analyzeSheetStructure(matrix);
      return {
        id: sheetId,
        fileDraftId,
        sheetName,
        sheetIndex: index,
        rawRows: matrix,
        columnCount: analysis.columnCount,
        headerRowIndex: analysis.recommendedHeaderRowIndex,
        keyColumnId: analysis.suggestedKeyColumnId,
        columns: analysis.columns,
        excludedColumnIds: [],
        excludedRowIndices: analysis.autoExcludedRowIndices,
        suspiciousRows: analysis.suspiciousRows,
        confidence: analysis.confidence,
        confidenceReason: analysis.reason,
        confirmedByUser: analysis.confidence === 'high',
        skipped: false,
      };
    });

    const hasAnyValidSheet = sheets.some((s) => !s.errorMessage);
    return {
      id: fileDraftId,
      fileName: file.name,
      displayName: file.name,
      extension,
      sizeBytes: file.size,
      folderIdOverride: undefined,
      status: hasAnyValidSheet ? 'ready' : 'error',
      errorMessage: hasAnyValidSheet
        ? undefined
        : 'Все листы файла пусты или не могут быть прочитаны.',
      sheets,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? `Ошибка разбора файла: ${err.message}`
        : 'Файл повреждён или имеет некорректную структуру.';
    return {
      id: fileDraftId,
      fileName: file.name,
      displayName: file.name,
      extension,
      sizeBytes: file.size,
      folderIdOverride: undefined,
      status: 'error',
      errorMessage: message,
      sheets: [],
    };
  }
}

export function updateSheetHeaderRow(
  sheet: ReviewSheetItem,
  nextHeaderRowIndex: number | null
): ReviewSheetItem {
  const columns = buildColumnsForHeaderRow(sheet.rawRows, nextHeaderRowIndex, sheet.columnCount);
  const validExcluded = sheet.excludedColumnIds.filter((id) =>
    columns.some((c) => c.id === id)
  );
  const excludedSet = new Set(validExcluded);
  const activeCols = columns.filter((c) => !excludedSet.has(c.id));
  const autoExcluded = computeAutoExcludedRowIndices(sheet.rawRows, nextHeaderRowIndex);
  const suspiciousRows = detectSuspiciousRows(sheet.rawRows, activeCols, nextHeaderRowIndex);
  const keyStillExists =
    sheet.keyColumnId !== null && activeCols.some((c) => c.id === sheet.keyColumnId);
  const suggestedKey = keyStillExists
    ? sheet.keyColumnId
    : suggestKeyColumnId(sheet.rawRows, activeCols, nextHeaderRowIndex);

  return {
    ...sheet,
    headerRowIndex: nextHeaderRowIndex,
    columns,
    excludedColumnIds: validExcluded,
    excludedRowIndices: autoExcluded,
    suspiciousRows,
    keyColumnId: suggestedKey,
    confirmedByUser: true,
  };
}

export function analyzeKeyColumnIssues(sheet: ReviewSheetItem): {
  emptyCount: number;
  duplicateCount: number;
} {
  if (!sheet.keyColumnId || sheet.excludedColumnIds.includes(sheet.keyColumnId)) {
    return { emptyCount: 0, duplicateCount: 0 };
  }
  const keyCol = sheet.columns.find((c) => c.id === sheet.keyColumnId);
  if (!keyCol) {
    return { emptyCount: 0, duplicateCount: 0 };
  }

  const startRow = sheet.headerRowIndex === null ? 0 : sheet.headerRowIndex + 1;
  const excludedSet = new Set(sheet.excludedRowIndices);
  const seen = new Set<string>();
  let emptyCount = 0;
  let duplicateCount = 0;

  for (let r = startRow; r < sheet.rawRows.length; r += 1) {
    if (excludedSet.has(r)) continue;
    const val = sheet.rawRows[r]?.[keyCol.index] ?? null;
    if (val === null || val === undefined || (typeof val === 'string' && val.trim() === '')) {
      emptyCount += 1;
      continue;
    }
    const normalized = String(val).trim().toLowerCase();
    if (seen.has(normalized)) {
      duplicateCount += 1;
    } else {
      seen.add(normalized);
    }
  }

  return { emptyCount, duplicateCount };
}

function yieldToUiThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

export async function prepareBatchImportPayload(params: {
  projectId: string;
  sessionFolderId: string | null;
  fileDrafts: ReviewFileDraft[];
  signal?: AbortSignal;
  onProgress?: (progress: BatchCommitProgress) => void;
}): Promise<BatchCommitResult> {
  const { projectId, sessionFolderId, fileDrafts, signal, onProgress } = params;
  const now = new Date().toISOString();

  const readySheetsTotal = fileDrafts.reduce(
    (sum, draft) =>
      sum + draft.sheets.filter((s) => getReviewSheetStatus(s) === 'ready').length,
    0
  );

  const files: SourceFile[] = [];
  const datasets: SourceDataset[] = [];
  const rowsByDatasetId: Record<string, SourceDatasetRow[]> = {};
  const errors: string[] = [];

  let processedSheets = 0;
  let skippedSheetCount = 0;
  let errorCount = 0;
  let savedRowCount = 0;

  for (const draft of fileDrafts) {
    if (signal?.aborted) {
      return {
        cancelled: true,
        savedFileCount: 0,
        savedSheetCount: 0,
        savedRowCount: 0,
        skippedSheetCount,
        errorCount,
        files: [],
        datasets: [],
        rowsByDatasetId: {},
        errors,
      };
    }

    if (draft.status === 'error' || !draft.extension) {
      errorCount += 1;
      errors.push(`${draft.fileName}: ${draft.errorMessage ?? 'Ошибка чтения файла'}`);
      continue;
    }

    const fileId = createSourceId('file');
    const fileDatasetIds: string[] = [];

    for (const sheet of draft.sheets) {
      if (signal?.aborted) {
        return {
          cancelled: true,
          savedFileCount: 0,
          savedSheetCount: 0,
          savedRowCount: 0,
          skippedSheetCount,
          errorCount,
          files: [],
          datasets: [],
          rowsByDatasetId: {},
          errors,
        };
      }

      const status = getReviewSheetStatus(sheet);
      if (status === 'error') {
        errorCount += 1;
        errors.push(`${draft.fileName} / ${sheet.sheetName}: ${sheet.errorMessage}`);
        continue;
      }
      if (status === 'skipped') {
        skippedSheetCount += 1;
        continue;
      }
      if (status !== 'ready') {
        continue;
      }

      onProgress?.({
        phase: 'preparing',
        processedSheets,
        totalSheets: readySheetsTotal,
        currentLabel: `${draft.displayName} · ${sheet.sheetName}`,
      });

      const excludedColSet = new Set(sheet.excludedColumnIds);
      const includedColumns = sheet.columns.filter((c) => !excludedColSet.has(c.id));
      if (includedColumns.length === 0) {
        errorCount += 1;
        errors.push(`${draft.fileName} / ${sheet.sheetName}: Не выбрано ни одного столбца.`);
        continue;
      }

      const excludedSet = new Set(sheet.excludedRowIndices);
      const rows = buildDatasetRowsFromMatrix(
        sheet.rawRows,
        includedColumns,
        sheet.headerRowIndex,
        excludedSet
      );

      if (rows.length === 0) {
        errorCount += 1;
        errors.push(
          `${draft.fileName} / ${sheet.sheetName}: После исключения строк не осталось данных.`
        );
        continue;
      }

      const datasetId = createSourceId('ds');
      const startRow = sheet.headerRowIndex === null ? 0 : sheet.headerRowIndex + 1;
      const totalDataCandidateRows = Math.max(0, sheet.rawRows.length - startRow);
      const validKeyColId =
        sheet.keyColumnId && includedColumns.some((c) => c.id === sheet.keyColumnId)
          ? sheet.keyColumnId
          : null;

      datasets.push({
        id: datasetId,
        projectId,
        fileId,
        name: sheet.sheetName,
        sheetIndex: sheet.sheetIndex,
        rowCount: rows.length,
        columnCount: includedColumns.length,
        headerRowIndex: sheet.headerRowIndex,
        keyColumnId: validKeyColId,
        columns: includedColumns,
        excludedRowCount: Math.max(0, totalDataCandidateRows - rows.length),
        importedAt: now,
      });

      rowsByDatasetId[datasetId] = rows;
      fileDatasetIds.push(datasetId);
      savedRowCount += rows.length;
      processedSheets += 1;

      await yieldToUiThread();
    }

    if (fileDatasetIds.length > 0) {
      const targetFolderId =
        draft.folderIdOverride !== undefined ? draft.folderIdOverride : sessionFolderId;

      files.push({
        id: fileId,
        projectId,
        folderId: targetFolderId,
        name: draft.displayName.trim() || draft.fileName,
        originalName: draft.fileName,
        extension: draft.extension,
        sizeBytes: draft.sizeBytes,
        importedAt: now,
        sheetIds: fileDatasetIds,
        status: 'ready',
      });
    }
  }

  onProgress?.({
    phase: 'saving',
    processedSheets,
    totalSheets: readySheetsTotal,
    currentLabel: 'Сохранение в IndexedDB...',
  });

  return {
    cancelled: false,
    savedFileCount: files.length,
    savedSheetCount: datasets.length,
    savedRowCount,
    skippedSheetCount,
    errorCount,
    files,
    datasets,
    rowsByDatasetId,
    errors,
  };
}
