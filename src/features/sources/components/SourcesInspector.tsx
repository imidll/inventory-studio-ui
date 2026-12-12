import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileSpreadsheet,
  FileText,
  Folder,
  KeyRound,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import {
  buildFolderPathLabels,
  formatBytes,
  formatSourceCellDisplay,
  formatSourceCellForEdit,
  formatSourceTimestamp,
  isCellValueEmpty,
  parseEditedSourceCellValue,
  type SourceColumnType,
} from '@/entities/source/types';
import {
  buildDatasetDiagnosticsIndex,
  inspectDatasetCell,
  type CellIssue,
} from '@/features/sources/lib/cellDiagnostics';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

const COLUMN_TYPE_LABELS: Record<SourceColumnType, string> = {
  text: 'Текст',
  number: 'Число',
  date: 'Дата',
  empty: 'Пусто',
};

interface SourcesInspectorProps {
  onCloseInspector?: () => void;
}

export function SourcesInspector({ onCloseInspector }: SourcesInspectorProps) {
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
  const setFocusedRow = useSourcesStore((state) => state.setFocusedRow);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);
  const updateDatasetCell = useSourcesStore((state) => state.updateDatasetCell);
  const wordWrap = useWorkspaceStore((state) => state.wordWrap);

  const [editingTarget, setEditingTarget] = useState<{
    datasetId: string;
    rowNumber: number;
    colKey: string;
  } | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [draftRecordInput, setDraftRecordInput] = useState<{
    forIdx: number;
    value: string;
  } | null>(null);
  const fieldInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingTarget) {
      fieldInputRef.current?.focus();
      fieldInputRef.current?.select();
    }
  }, [editingTarget]);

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

  const activeRows = useMemo(
    () => (activeDataset ? rowsCache[activeDataset.id] ?? [] : []),
    [activeDataset, rowsCache]
  );

  const diagnosticsIndex = useMemo(
    () => (activeDataset ? buildDatasetDiagnosticsIndex(activeDataset, activeRows) : null),
    [activeDataset, activeRows]
  );

  const focusedRow = useMemo(() => {
    if (!activeDataset || focusedRowNumber === null) return null;
    return activeRows.find((r) => r.rowNumber === focusedRowNumber) ?? null;
  }, [activeDataset, focusedRowNumber, activeRows]);

  const filteredIdx = useMemo(() => {
    if (!focusedRow) return -1;
    return filteredRowNumbers.indexOf(focusedRow.rowNumber);
  }, [focusedRow, filteredRowNumbers]);

  const recordInputValue =
    draftRecordInput && draftRecordInput.forIdx === filteredIdx
      ? draftRecordInput.value
      : filteredIdx >= 0
        ? String(filteredIdx + 1)
        : '1';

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

  // 1. Compact selected table row inspector with pagination-style record bar & diagnostics
  if (activeDataset && focusedRow && diagnosticsIndex) {
    const sourceFile = files.find((f) => f.id === activeDataset.fileId);
    const totalFiltered = filteredRowNumbers.length;
    const canPrev = filteredIdx > 0;
    const canNext = filteredIdx >= 0 && filteredIdx < totalFiltered - 1;

    const jumpToFilteredPosition = (oneBasedPosition: number) => {
      if (totalFiltered === 0) return;
      const clamped = Math.max(1, Math.min(totalFiltered, oneBasedPosition));
      const targetRowNum = filteredRowNumbers[clamped - 1];
      setDraftRecordInput(null);
      if (targetRowNum !== undefined) {
        setFocusedRow(targetRowNum);
      }
    };

    const commitRecordInput = () => {
      const parsed = Number.parseInt(recordInputValue.trim(), 10);
      if (!Number.isFinite(parsed) || totalFiltered === 0) {
        setDraftRecordInput(null);
        return;
      }
      jumpToFilteredPosition(parsed);
    };

    const commitFieldEdit = (colKey: string, colType: SourceColumnType) => {
      const parsed = parseEditedSourceCellValue(editingValue, colType);
      updateDatasetCell(activeDataset.id, focusedRow.rowNumber, colKey, parsed);
      setEditingTarget(null);
    };

    const rowIssues: Array<{ colLabel: string; issue: CellIssue }> = [];
    for (const col of activeDataset.columns) {
      const rawVal = focusedRow.cells[col.key] ?? null;
      const issue = inspectDatasetCell(col, rawVal, activeDataset, diagnosticsIndex);
      if (issue) {
        rowIssues.push({ colLabel: col.label, issue });
      }
    }

    const headerIssueSeverity = rowIssues.some((entry) => entry.issue.severity === 'danger')
      ? 'danger'
      : rowIssues.length > 0
        ? 'warning'
        : null;

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Top single-line record header with subtle issue gradient */}
        <div
          className={cn(
            'flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-3',
            headerIssueSeverity === 'danger' &&
              'bg-[linear-gradient(90deg,var(--status-danger-bg)_0%,transparent_75%)]',
            headerIssueSeverity === 'warning' &&
              'bg-[linear-gradient(90deg,var(--status-warning-bg)_0%,transparent_75%)]'
          )}
        >
          <div
            className="flex min-w-0 flex-1 items-center gap-1.5"
            title={`${sourceFile?.name ?? 'Источник'} · лист «${activeDataset.name}» (строка файла ${focusedRow.originalRowIndex + 1})`}
          >
            <span className="shrink-0 text-xs text-text-primary tabular-nums">
              Запись #{focusedRow.rowNumber}
            </span>
            {selectedRowNumbers.length > 1 && (
              <span className="shrink-0 text-[0.6875rem] tabular-nums text-text-muted">
                · выбр. {selectedRowNumbers.length}
              </span>
            )}
            <span className="min-w-0 truncate text-[0.6875rem] text-text-muted">
              · «{activeDataset.name}» · стр. {focusedRow.originalRowIndex + 1}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton
              size="xs"
              variant="ghost"
              label="Свойства листа"
              icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
              onClick={() => setFocusedRow(null)}
            />
            {onCloseInspector && (
              <IconButton
                size="xs"
                variant="ghost"
                label="Скрыть инспектор"
                icon={<X className="h-3.5 w-3.5" />}
                onClick={onCloseInspector}
              />
            )}
          </div>
        </div>

        {/* Pagination-style record switcher bar */}
        <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-panel-subtle px-3">
          <div className="flex items-center gap-1 text-xs text-text-secondary">
            <IconButton
              size="xs"
              variant="ghost"
              disabled={!canPrev}
              label="Первая запись"
              icon={<ChevronsLeft className="h-3.5 w-3.5" />}
              onClick={() => jumpToFilteredPosition(1)}
            />
            <IconButton
              size="xs"
              variant="ghost"
              disabled={!canPrev}
              label="Предыдущая запись"
              icon={<ChevronLeft className="h-3.5 w-3.5" />}
              onClick={() => navigateFocusedRow('prev')}
            />
            <input
              type="text"
              inputMode="numeric"
              aria-label="Номер записи"
              value={recordInputValue}
              onChange={(e) =>
                setDraftRecordInput({ forIdx: filteredIdx, value: e.target.value })
              }
              onBlur={commitRecordInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRecordInput();
                } else if (e.key === 'Escape') {
                  setDraftRecordInput(null);
                }
              }}
              className="focus-ring h-7 w-11 rounded-[var(--radius-sm)] border border-border-default bg-panel px-1.5 text-center font-mono text-xs tabular-nums text-text-primary"
            />
            <span className="px-1 text-xs tabular-nums text-text-muted">
              из {totalFiltered.toLocaleString('ru-RU')}
            </span>
            <IconButton
              size="xs"
              variant="ghost"
              disabled={!canNext}
              label="Следующая запись"
              icon={<ChevronRight className="h-3.5 w-3.5" />}
              onClick={() => navigateFocusedRow('next')}
            />
            <IconButton
              size="xs"
              variant="ghost"
              disabled={!canNext}
              label="Последняя запись"
              icon={<ChevronsRight className="h-3.5 w-3.5" />}
              onClick={() => jumpToFilteredPosition(totalFiltered)}
            />
          </div>
        </div>

        {/* Fields & row diagnostics */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
          <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle bg-panel">
            {activeDataset.columns.map((col) => {
              const rawVal = focusedRow.cells[col.key] ?? null;
              const displayVal = formatSourceCellDisplay(rawVal, col.detectedType);
              const isEmpty = isCellValueEmpty(rawVal);
              const isKey = activeDataset.keyColumnId === col.id;
              const issue = inspectDatasetCell(col, rawVal, activeDataset, diagnosticsIndex);
              const isEditing =
                editingTarget?.datasetId === activeDataset.id &&
                editingTarget.rowNumber === focusedRow.rowNumber &&
                editingTarget.colKey === col.key;

              const shownValue =
                isEmpty && issue?.code === 'missing' ? '(пусто)' : displayVal;

              return (
                <div
                  key={col.id}
                  className={cn(
                    'grid grid-cols-[minmax(90px,46%)_1fr] gap-2 px-2.5 py-2 text-xs',
                    wordWrap ? 'items-start' : 'items-baseline'
                  )}
                >
                  <div
                    className={cn(
                      'flex min-w-0 gap-1 text-xs text-text-secondary',
                      wordWrap ? 'items-start' : 'items-center'
                    )}
                    title={`${col.originalHeader || col.label} · ${COLUMN_TYPE_LABELS[col.detectedType]}`}
                  >
                    {isKey && (
                      <KeyRound
                        className={cn(
                          'h-3 w-3 shrink-0 text-accent',
                          wordWrap && 'mt-0.5'
                        )}
                      />
                    )}
                    <span
                      className={
                        wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
                      }
                    >
                      {col.label}
                    </span>
                  </div>

                  <div className="min-w-0 flex justify-end">
                    {isEditing ? (
                      <input
                        ref={fieldInputRef}
                        data-cell-editor="true"
                        type="text"
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        onBlur={() => commitFieldEdit(col.key, col.detectedType)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitFieldEdit(col.key, col.detectedType);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingTarget(null);
                          }
                        }}
                        className={cn(
                          'h-6 w-full rounded-[var(--radius-xs)] border border-accent bg-panel px-1.5 text-right text-xs text-text-primary outline-none',
                          (col.detectedType === 'number' ||
                            col.detectedType === 'date' ||
                            isKey) &&
                            'font-mono tabular-nums'
                        )}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTarget({
                            datasetId: activeDataset.id,
                            rowNumber: focusedRow.rowNumber,
                            colKey: col.key,
                          });
                          setEditingValue(formatSourceCellForEdit(rawVal));
                        }}
                        title={
                          issue
                            ? `${issue.label} — нажмите, чтобы изменить`
                            : 'Нажмите, чтобы изменить значение'
                        }
                        className={cn(
                          'focus-ring max-w-full cursor-text rounded-[var(--radius-xs)] px-1 py-0.5 text-right text-xs leading-snug hover:bg-surface/60',
                          wordWrap ? 'whitespace-pre-wrap break-words' : 'truncate',
                          issue?.severity === 'danger'
                            ? 'text-[var(--status-danger-text)]'
                            : issue?.severity === 'warning'
                              ? 'text-[var(--status-warning-text)]'
                              : isEmpty
                                ? 'text-text-muted'
                                : 'text-text-primary',
                          (col.detectedType === 'number' ||
                            col.detectedType === 'date' ||
                            isKey) &&
                            'font-mono tabular-nums'
                        )}
                      >
                        {shownValue}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 space-y-1.5">
            <div className="text-[0.6875rem] text-text-secondary">
              Диагностика качества строки
            </div>
            {rowIssues.length === 0 ? (
              <div className="text-[0.6875rem] text-text-muted">Замечаний не обнаружено</div>
            ) : (
              <ul className="space-y-1">
                {rowIssues.map(({ colLabel, issue }, idx) => (
                  <li
                    key={`${colLabel}-${idx}`}
                    className="flex items-start gap-1.5 text-[0.6875rem] leading-snug"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                        issue.severity === 'danger'
                          ? 'bg-[var(--status-danger-text)]'
                          : 'bg-[var(--status-warning-text)]'
                      )}
                    />
                    <span
                      className={cn(
                        'min-w-0 text-text-secondary',
                        wordWrap ? 'whitespace-normal break-words' : 'truncate'
                      )}
                    >
                      <span className="text-text-primary">{colLabel}:</span>{' '}
                      {issue.label.toLowerCase()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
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
            <div
              className={cn(
                'text-xs text-text-primary',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
              title={selectedFile.name}
            >
              {selectedFile.name}
            </div>
            <div className="mt-0.5 text-[0.6875rem] text-text-muted">
              Файл {selectedFile.extension.toUpperCase()}
            </div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Размер</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {formatBytes(selectedFile.sizeBytes)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Листов / наборов</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {fileDatasets.length}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Всего строк</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {totalRows.toLocaleString('ru-RU')}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Добавлен</dt>
            <dd className="text-right text-[0.6875rem] tabular-nums text-text-primary">
              {formatSourceTimestamp(selectedFile.importedAt)}
            </dd>
          </div>
          <div className="space-y-0.5 border-t border-border-subtle pt-1.5">
            <dt className="text-[0.6875rem] text-text-muted">Расположение</dt>
            <dd
              className={cn(
                'text-[0.6875rem] text-text-primary',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
              title={pathChain}
            >
              {pathChain}
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5">
          <div className="text-[0.6875rem] text-text-muted uppercase tracking-wide">
            Связанные листы
          </div>
          <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
            {fileDatasets.map((ds) => (
              <div
                key={ds.id}
                className={cn(
                  'flex items-center justify-between gap-2 bg-panel px-2.5',
                  wordWrap ? 'min-h-9 py-1.5' : 'h-9'
                )}
              >
                <div className="min-w-0">
                  <div
                    className={cn(
                      'text-xs text-text-primary',
                      wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
                    )}
                    title={ds.name}
                  >
                    {ds.name}
                  </div>
                  <div className="text-[0.625rem] tabular-nums text-text-muted">
                    {ds.rowCount.toLocaleString('ru-RU')} строк · {ds.columnCount} стлб
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-6 px-2 text-[0.6875rem]"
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
            <div
              className={cn(
                'text-xs text-text-primary',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
              title={selectedFolder.name}
            >
              {selectedFolder.name}
            </div>
            <div className="mt-0.5 text-[0.6875rem] text-text-muted">Папка источников</div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Подпапок</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">{childFolders}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Файлов в папке</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">{childFiles}</dd>
          </div>
          <div className="space-y-0.5 border-t border-border-subtle pt-1.5">
            <dt className="text-[0.6875rem] text-text-muted">Путь</dt>
            <dd
              className={cn(
                'text-[0.6875rem] text-text-primary',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
              title={pathChain}
            >
              {pathChain}
            </dd>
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
            <div
              className={cn(
                'text-xs text-text-primary',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
              title={activeDataset.name}
            >
              {activeDataset.name}
            </div>
            <div
              className={cn(
                'mt-0.5 text-[0.6875rem] text-text-muted',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
              title={sourceFile?.name ?? 'Источник'}
            >
              {sourceFile?.name ?? 'Источник'}
            </div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Строк</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {activeDataset.rowCount.toLocaleString('ru-RU')}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Столбцов</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {activeDataset.columnCount}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Заголовки</dt>
            <dd className="text-[0.6875rem] tabular-nums text-text-primary">
              {activeDataset.headerRowIndex === null
                ? 'Без заголовков'
                : `Строка ${activeDataset.headerRowIndex + 1}`}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Ключевой столбец</dt>
            <dd
              className={cn(
                'text-right text-[0.6875rem] text-text-primary',
                wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
              )}
            >
              {keyCol ? keyCol.label : 'Не выбран'}
            </dd>
          </div>
          {activeDataset.excludedRowCount > 0 && (
            <div className="flex justify-between gap-2">
              <dt className="text-text-muted">Исключено при импорте</dt>
              <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
                {activeDataset.excludedRowCount}
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Импортирован</dt>
            <dd className="text-[0.6875rem] tabular-nums text-text-primary">
              {formatSourceTimestamp(activeDataset.importedAt)}
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5">
          <div className="text-[0.6875rem] text-text-muted uppercase tracking-wide">
            Поля ({activeDataset.columns.length})
          </div>
          <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
            {activeDataset.columns.map((col) => {
              const isKey = col.id === activeDataset.keyColumnId;
              return (
                <div
                  key={col.id}
                  className={cn(
                    'flex items-center justify-between gap-2 bg-panel px-2.5 text-xs',
                    wordWrap ? 'min-h-8 py-1.5' : 'h-8'
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {isKey && <KeyRound className="h-3 w-3 shrink-0 text-accent" />}
                    <span
                      className={cn(
                        'text-text-primary',
                        wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
                      )}
                      title={col.originalHeader || col.label}
                    >
                      {col.label}
                    </span>
                  </span>
                  <span className="shrink-0 text-[0.625rem] text-text-muted">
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
          <SlidersHorizontal className="h-[1.125rem] w-[1.125rem]" />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-text-secondary">
          Выберите папку, файл, лист или строку таблицы, чтобы просмотреть свойства и полные
          значения полей.
        </p>
      </div>
    </div>
  );
}
