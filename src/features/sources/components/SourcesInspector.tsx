import { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Folder,
  KeyRound,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import {
  buildFolderPathLabels,
  formatBytes,
  formatSourceCellDisplay,
  formatSourceTimestamp,
  isCellValueEmpty,
  type SourceColumnType,
} from '@/entities/source/types';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { useSourcesStore } from '@/store/sourcesStore';

const COLUMN_TYPE_LABELS: Record<SourceColumnType, string> = {
  text: 'Текст',
  number: 'Число',
  date: 'Дата',
  empty: 'Пусто',
};

export function SourcesInspector() {
  const folders = useSourcesStore((state) => state.folders);
  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const rowsCache = useSourcesStore((state) => state.rowsCache);
  const selection = useSourcesStore((state) => state.selection);
  const activeTabId = useSourcesStore((state) => state.activeTabId);
  const selectedRowNumbers = useSourcesStore((state) => state.selectedRowNumbers);
  const focusedRowNumber = useSourcesStore((state) => state.focusedRowNumber);
  const filteredRowNumbers = useSourcesStore((state) => state.filteredRowNumbers);

  const navigateFocusedRow = useSourcesStore((state) => state.navigateFocusedRow);
  const setRowSelection = useSourcesStore((state) => state.setRowSelection);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);

  const activeDataset = useMemo(() => {
    if (activeTabId) {
      const ds = datasets.find((d) => d.id === activeTabId);
      if (ds) return ds;
    }
    if (selection.type === 'dataset') {
      return datasets.find((d) => d.id === selection.datasetId) ?? null;
    }
    return null;
  }, [activeTabId, datasets, selection]);

  const focusedRow = useMemo(() => {
    if (!activeDataset || focusedRowNumber === null) return null;
    const rows = rowsCache[activeDataset.id];
    if (!rows) return null;
    return rows.find((r) => r.rowNumber === focusedRowNumber) ?? null;
  }, [activeDataset, focusedRowNumber, rowsCache]);

  const selectedFile = useMemo(() => {
    if (selection.type === 'file') {
      return files.find((f) => f.id === selection.fileId) ?? null;
    }
    return null;
  }, [selection, files]);

  const selectedFolder = useMemo(() => {
    if (selection.type === 'folder') {
      return folders.find((f) => f.id === selection.folderId) ?? null;
    }
    return null;
  }, [selection, folders]);

  // 1. Selected table row inspector (with Prev/Next across filtered order & full unwrapped values)
  if (activeDataset && focusedRow) {
    const sourceFile = files.find((f) => f.id === activeDataset.fileId);
    const filteredIdx = filteredRowNumbers.indexOf(focusedRow.rowNumber);
    const totalFiltered = filteredRowNumbers.length;
    const canPrev = filteredIdx > 0;
    const canNext = filteredIdx >= 0 && filteredIdx < totalFiltered - 1;

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 space-y-2 border-b border-border-subtle px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-text-bright tabular-nums">
                Запись #{focusedRow.rowNumber}
              </div>
              <div className="truncate text-[11px] text-text-muted">
                {sourceFile?.name ?? 'Источник'} · {activeDataset.name}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <IconButton
                size="xs"
                variant="secondary"
                disabled={!canPrev}
                label="Предыдущая запись"
                icon={<ChevronLeft className="h-3.5 w-3.5" />}
                onClick={() => navigateFocusedRow('prev')}
              />
              <span className="min-w-[48px] text-center font-mono text-[11px] tabular-nums text-text-secondary">
                {filteredIdx >= 0 ? `${filteredIdx + 1}/${totalFiltered}` : '—'}
              </span>
              <IconButton
                size="xs"
                variant="secondary"
                disabled={!canNext}
                label="Следующая запись"
                icon={<ChevronRight className="h-3.5 w-3.5" />}
                onClick={() => navigateFocusedRow('next')}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-secondary tabular-nums">
              {selectedRowNumbers.length > 1
                ? `Выбрано строк: ${selectedRowNumbers.length}`
                : `Исходная строка листа: ${focusedRow.originalRowIndex + 1}`}
            </span>
            <button
              type="button"
              onClick={() => setRowSelection([], null)}
              className="focus-ring cursor-pointer text-[11px] font-medium text-accent hover:underline"
            >
              Свойства листа
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border-subtle">
          {activeDataset.columns.map((col) => {
            const rawVal = focusedRow.cells[col.key] ?? null;
            const displayVal = formatSourceCellDisplay(rawVal, col.detectedType);
            const isEmpty = isCellValueEmpty(rawVal);
            const isKey = activeDataset.keyColumnId === col.id;

            return (
              <div key={col.id} className="px-3 py-2 space-y-1">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span
                    className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-text-secondary"
                    title={col.originalHeader || col.label}
                  >
                    {isKey && <KeyRound className="h-3 w-3 shrink-0 text-accent" />}
                    <span className="truncate">{col.label}</span>
                  </span>
                  <span className="shrink-0 text-[10px] text-text-muted">
                    {COLUMN_TYPE_LABELS[col.detectedType]}
                  </span>
                </div>
                <div
                  className={cn(
                    'text-xs leading-relaxed whitespace-pre-wrap break-words',
                    isEmpty ? 'text-text-muted' : 'text-text-primary',
                    (col.detectedType === 'number' || col.detectedType === 'date') && 'tabular-nums'
                  )}
                >
                  {displayVal}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. Selected file inspector (explicit file selection takes precedence when no row focused)
  if (selectedFile) {
    const fileDatasets = datasets.filter((d) => d.fileId === selectedFile.id);
    const totalRows = fileDatasets.reduce((sum, d) => sum + d.rowCount, 0);
    const pathChain = buildFolderPathLabels(selectedFile.folderId, folders).join(' / ');

    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle text-accent">
            {selectedFile.extension === 'csv' ? (
              <FileText className="h-4 w-4" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-text-bright break-words">
              {selectedFile.name}
            </div>
            <div className="mt-0.5 text-[11px] text-text-muted">
              Файл {selectedFile.extension.toUpperCase()}
            </div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Размер</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">
              {formatBytes(selectedFile.sizeBytes)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Листов / наборов</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">
              {fileDatasets.length}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Всего строк</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">
              {totalRows.toLocaleString('ru-RU')}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Добавлен</dt>
            <dd className="text-right text-[11px] tabular-nums text-text-primary">
              {formatSourceTimestamp(selectedFile.importedAt)}
            </dd>
          </div>
          <div className="space-y-0.5 border-t border-border-subtle pt-1.5">
            <dt className="text-[11px] text-text-muted">Расположение</dt>
            <dd className="text-[11px] text-text-primary break-words">{pathChain}</dd>
          </div>
        </dl>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-text-muted uppercase tracking-wide">
            Связанные листы
          </div>
          <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
            {fileDatasets.map((ds) => (
              <div
                key={ds.id}
                className="flex h-9 items-center justify-between gap-2 bg-panel px-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-text-primary">{ds.name}</div>
                  <div className="text-[10px] tabular-nums text-text-muted">
                    {ds.rowCount.toLocaleString('ru-RU')} строк · {ds.columnCount} стлб
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => openDatasetTab(ds.id)}
                >
                  Открыть
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 3. Selected folder inspector
  if (selectedFolder) {
    const childFolders = folders.filter((f) => f.parentId === selectedFolder.id).length;
    const childFiles = files.filter((f) => f.folderId === selectedFolder.id).length;
    const pathChain = buildFolderPathLabels(selectedFolder.id, folders).join(' / ');

    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle text-text-secondary">
            <Folder className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-text-bright break-words">
              {selectedFolder.name}
            </div>
            <div className="mt-0.5 text-[11px] text-text-muted">Папка источников</div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Подпапок</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">{childFolders}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Файлов в папке</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">{childFiles}</dd>
          </div>
          <div className="space-y-0.5 border-t border-border-subtle pt-1.5">
            <dt className="text-[11px] text-text-muted">Путь</dt>
            <dd className="text-[11px] text-text-primary break-words">{pathChain}</dd>
          </div>
        </dl>
      </div>
    );
  }

  // 4. Active / selected dataset metadata inspector
  if (activeDataset) {
    const sourceFile = files.find((f) => f.id === activeDataset.fileId);
    const keyCol = activeDataset.columns.find((c) => c.id === activeDataset.keyColumnId);

    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle text-accent">
            <Table2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-text-bright break-words">
              {activeDataset.name}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-text-muted">
              {sourceFile?.name ?? 'Источник'}
            </div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Строк</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">
              {activeDataset.rowCount.toLocaleString('ru-RU')}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Столбцов</dt>
            <dd className="font-mono text-[11px] tabular-nums text-text-primary">
              {activeDataset.columnCount}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Заголовки</dt>
            <dd className="text-[11px] tabular-nums text-text-primary">
              {activeDataset.headerRowIndex === null
                ? 'Без заголовков'
                : `Строка ${activeDataset.headerRowIndex + 1}`}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Ключевой столбец</dt>
            <dd className="truncate text-[11px] text-text-primary">
              {keyCol ? keyCol.label : 'Не выбран'}
            </dd>
          </div>
          {activeDataset.excludedRowCount > 0 && (
            <div className="flex justify-between gap-2">
              <dt className="text-text-muted">Исключено при импорте</dt>
              <dd className="font-mono text-[11px] tabular-nums text-text-primary">
                {activeDataset.excludedRowCount}
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Импортирован</dt>
            <dd className="text-[11px] tabular-nums text-text-primary">
              {formatSourceTimestamp(activeDataset.importedAt)}
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-text-muted uppercase tracking-wide">
            Поля ({activeDataset.columns.length})
          </div>
          <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
            {activeDataset.columns.map((col) => {
              const isKey = col.id === activeDataset.keyColumnId;
              return (
                <div
                  key={col.id}
                  className="flex h-8 items-center justify-between gap-2 bg-panel px-2.5 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {isKey && <KeyRound className="h-3 w-3 shrink-0 text-accent" />}
                    <span className="truncate text-text-primary" title={col.originalHeader || col.label}>
                      {col.label}
                    </span>
                  </span>
                  <span className="shrink-0 text-[10px] text-text-muted">
                    {COLUMN_TYPE_LABELS[col.detectedType]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 5. Empty inspector state
  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto px-4 py-5 text-center">
      <div className="m-auto flex flex-col items-center">
        <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
          <SlidersHorizontal className="h-[18px] w-[18px]" />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-text-secondary">
          Выберите папку, файл, лист или строку таблицы, чтобы просмотреть свойства и полные
          значения полей.
        </p>
      </div>
    </div>
  );
}
