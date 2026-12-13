export type SourceExtension = 'xlsx' | 'xls' | 'csv';

export type SourceColumnType = 'text' | 'number' | 'date' | 'empty';

export type SourceCellValue = string | number | boolean | null;

export interface SourceColumnDef {
  id: string;
  key: string;
  label: string;
  originalHeader: string;
  index: number;
  detectedType: SourceColumnType;
}

export interface SourceDatasetRow {
  rowNumber: number;
  originalRowIndex: number;
  cells: Record<string, SourceCellValue>;
}

export interface SourceFolder {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourceFile {
  id: string;
  projectId: string;
  folderId: string | null;
  name: string;
  originalName: string;
  extension: SourceExtension;
  sizeBytes: number;
  importedAt: string;
  sheetIds: string[];
  status: 'ready' | 'error';
  errorMessage?: string;
}

export interface SourceDataset {
  id: string;
  projectId: string;
  fileId: string;
  name: string;
  sheetIndex: number;
  rowCount: number;
  columnCount: number;
  headerRowIndex: number | null;
  keyColumnId: string | null;
  columns: SourceColumnDef[];
  excludedRowCount: number;
  importedAt: string;
}

export interface SourceProjectSnapshot {
  folders: SourceFolder[];
  files: SourceFile[];
  datasets: SourceDataset[];
}

export interface OpenSourceTab {
  datasetId: string;
  projectId: string;
  title: string;
  fileName: string;
  fileId: string;
  pinned?: boolean;
}

export interface SourceEditorGroup {
  id: string;
  tabs: OpenSourceTab[];
  activeTabId: string | null;
}

export interface StoredProjectSourcesUiState {
  openTabs: OpenSourceTab[];
  activeTabId: string | null;
  editorGroups?: SourceEditorGroup[];
  activeGroupId?: string | null;
  expandedFolderIds: Record<string, boolean>;
  expandedFileIds: Record<string, boolean>;
}

export type SourcesSelection =
  | { type: 'none' }
  | { type: 'folder'; folderId: string }
  | { type: 'file'; fileId: string }
  | { type: 'dataset'; datasetId: string };

export type SourcesFeedbackLevel = 'info' | 'success' | 'warning' | 'error';

export interface SourcesFeedbackEntry {
  id: string;
  projectId: string;
  level: SourcesFeedbackLevel;
  title: string;
  details?: string;
  createdAt: string;
}

export const DATE_ISO_PREFIX = '__ISODATE__:';

export function createSourceId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function isIsoDateCellValue(value: SourceCellValue): value is string {
  return typeof value === 'string' && value.startsWith(DATE_ISO_PREFIX);
}

function extractDateFromCellValue(value: SourceCellValue): Date | null {
  if (!isIsoDateCellValue(value)) return null;
  const iso = value.slice(DATE_ISO_PREFIX.length);
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatSourceCellDisplay(value: SourceCellValue, columnType?: SourceColumnType): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Да' : 'Нет';
  }
  if (isIsoDateCellValue(value)) {
    const dt = extractDateFromCellValue(value);
    if (!dt) return value.slice(DATE_ISO_PREFIX.length);
    return dt.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return String(value);
    if (columnType === 'number' || Number.isInteger(value)) {
      return value.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
    }
    return value.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
  }
  return String(value);
}

export function isCellValueEmpty(value: SourceCellValue): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
}

export function formatSourceCellForEdit(value: SourceCellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  if (isIsoDateCellValue(value)) {
    const dt = extractDateFromCellValue(value);
    if (!dt) return value.slice(DATE_ISO_PREFIX.length);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }
  return String(value);
}

export function parseEditedSourceCellValue(
  rawInput: string,
  columnType?: SourceColumnType
): SourceCellValue {
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) return null;

  if (columnType === 'number') {
    const normalized = trimmed.replace(/\s+/g, '').replace(',', '.');
    const num = Number(normalized);
    if (Number.isFinite(num) && /^[-+]?\d+(\.\d+)?$/.test(normalized)) {
      return num;
    }
  }

  if (columnType === 'date') {
    const ruMatch = trimmed.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (ruMatch) {
      const [, dd, mm, yyyy] = ruMatch;
      const dt = new Date(`${yyyy}-${mm}-${dd}T00:00:00.000Z`);
      if (!Number.isNaN(dt.getTime()) && dt.getUTCMonth() + 1 === Number(mm)) {
        return `${DATE_ISO_PREFIX}${dt.toISOString()}`;
      }
    }
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const dt = new Date(`${trimmed}T00:00:00.000Z`);
      if (!Number.isNaN(dt.getTime())) {
        return `${DATE_ISO_PREFIX}${dt.toISOString()}`;
      }
    }
  }

  return trimmed;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${bytes} Б`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} КБ`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} МБ`;
}

export function formatSourceTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildFolderPathLabels(
  folderId: string | null,
  folders: SourceFolder[]
): string[] {
  if (!folderId) return ['Корень проекта'];
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const chain: string[] = [];
  const visited = new Set<string>();
  let currentId: string | null = folderId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder = byId.get(currentId);
    if (!folder) break;
    chain.unshift(folder.name);
    currentId = folder.parentId;
  }

  return ['Корень проекта', ...chain];
}
