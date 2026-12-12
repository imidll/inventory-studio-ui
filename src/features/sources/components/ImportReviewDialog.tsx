import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatBytes,
  formatSourceCellDisplay,
} from '@/entities/source/types';
import {
  analyzeKeyColumnIssues,
  getReviewSheetStatus,
  parseLocalFileToReviewDraft,
  prepareBatchImportPayload,
  updateSheetHeaderRow,
  type BatchCommitProgress,
  type BatchCommitResult,
  type ReviewFileDraft,
  type ReviewSheetItem,
} from '@/features/sources/lib/importService';
import type { SuspiciousRowInfo } from '@/features/sources/lib/sheetAnalyzer';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ControlledContextMenu,
} from '@/shared/ui/ContextMenu';
import { Dialog } from '@/shared/ui/Dialog';
import { IconButton } from '@/shared/ui/IconButton';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface ImportReviewDialogProps {
  projectId: string;
}

const PREVIEW_ROW_LIMIT = 200;

function getPluralSheets(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} лист`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} листа`;
  return `${count} листов`;
}

function getSuspiciousLabel(reason: SuspiciousRowInfo['reason']): string {
  switch (reason) {
    case 'summary':
      return 'Похоже на итоговую строку';
    case 'repeated-header':
      return 'Похоже на повторный заголовок';
    case 'divider':
      return 'Строка-разделитель';
  }
}

function toSpreadsheetColumnCode(index: number): string {
  let n = index;
  let label = '';
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

export function ImportReviewDialog({ projectId }: ImportReviewDialogProps) {
  const importDialog = useSourcesStore((state) => state.importDialog);
  const registerNativeFilePicker = useSourcesStore((state) => state.registerNativeFilePicker);
  const openImportDialog = useSourcesStore((state) => state.openImportDialog);

  const globalPickerRef = useRef<HTMLInputElement>(null);
  const pendingTargetFolderRef = useRef<string | null>(null);

  useEffect(() => {
    registerNativeFilePicker((targetFolderId) => {
      pendingTargetFolderRef.current = targetFolderId;
      globalPickerRef.current?.click();
    });
    return () => {
      registerNativeFilePicker(null);
    };
  }, [registerNativeFilePicker]);

  return (
    <>
      <input
        ref={globalPickerRef}
        type="file"
        multiple
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (picked.length > 0) {
            openImportDialog(pendingTargetFolderRef.current, picked);
          }
        }}
      />

      {importDialog.open && (
        <ImportReviewSession
          projectId={projectId}
          sessionFolderId={importDialog.targetFolderId ?? null}
          initialPendingFiles={importDialog.pendingFiles}
        />
      )}
    </>
  );
}

interface ImportReviewSessionProps {
  projectId: string;
  sessionFolderId: string | null;
  initialPendingFiles: File[];
}

function ImportReviewSession({
  projectId,
  sessionFolderId,
  initialPendingFiles,
}: ImportReviewSessionProps) {
  const closeImportDialog = useSourcesStore((state) => state.closeImportDialog);
  const clearPendingImportFiles = useSourcesStore((state) => state.clearPendingImportFiles);
  const setImportProgress = useSourcesStore((state) => state.setImportProgress);
  const commitImportedBatch = useSourcesStore((state) => state.commitImportedBatch);
  const pushFeedback = useSourcesStore((state) => state.pushFeedback);

  const sessionAddFileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [fileDrafts, setFileDrafts] = useState<ReviewFileDraft[]>([]);
  const [expandedFileIds, setExpandedFileIds] = useState<Record<string, boolean>>({});
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [isParsingFiles, setIsParsingFiles] = useState(() => initialPendingFiles.length > 0);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<BatchCommitProgress | null>(null);
  const [commitResult, setCommitResult] = useState<BatchCommitResult | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [isDragOverWindow, setIsDragOverWindow] = useState(false);
  const [selectedErrorFileId, setSelectedErrorFileId] = useState<string | null>(null);

  const [rowMenuOpen, setRowMenuOpen] = useState(false);
  const [contextRowIndex, setContextRowIndex] = useState<number | null>(null);
  const contextRowIndexRef = useRef<number | null>(null);

  const applyParsedDrafts = (parsedDrafts: ReviewFileDraft[]) => {
    if (parsedDrafts.length === 0) return;

    const firstDraft = parsedDrafts[0] ?? null;
    const initialExpanded: Record<string, boolean> = firstDraft ? { [firstDraft.id]: true } : {};

    let firstDraftAttentionSheetId: string | null = null;
    let firstDraftSheetId: string | null = null;
    if (firstDraft) {
      firstDraftSheetId = firstDraft.sheets[0]?.id ?? null;
      for (const sheet of firstDraft.sheets) {
        const st = getReviewSheetStatus(sheet);
        if (st === 'needs-review' || st === 'error') {
          firstDraftAttentionSheetId = sheet.id;
          break;
        }
      }
    }

    let attentionSheetId: string | null = null;
    let firstErrorFileId: string | null = null;
    let firstReadySheetId: string | null = null;
    let firstFallbackSheetId: string | null = null;

    for (const draft of parsedDrafts) {
      if (!firstFallbackSheetId) {
        firstFallbackSheetId = draft.sheets[0]?.id ?? null;
      }
      if (draft.status === 'error' && !firstErrorFileId) {
        firstErrorFileId = draft.id;
      }
      for (const sheet of draft.sheets) {
        const st = getReviewSheetStatus(sheet);
        if ((st === 'needs-review' || st === 'error') && !attentionSheetId) {
          attentionSheetId = sheet.id;
        }
        if (!firstReadySheetId && st === 'ready') {
          firstReadySheetId = sheet.id;
        }
      }
    }

    const candidateActiveId =
      firstDraftAttentionSheetId ??
      firstDraftSheetId ??
      attentionSheetId ??
      firstReadySheetId ??
      firstFallbackSheetId ??
      null;

    setFileDrafts((prev) => [...prev, ...parsedDrafts]);
    setExpandedFileIds((prevExp) =>
      Object.keys(prevExp).length > 0 ? prevExp : initialExpanded
    );
    setActiveSheetId((prevActive) => prevActive ?? candidateActiveId);
    if (!candidateActiveId && firstErrorFileId) {
      setSelectedErrorFileId((prev) => prev ?? firstErrorFileId);
    }
  };

  const handleAddLocalFiles = async (incomingFiles: File[]) => {
    if (incomingFiles.length === 0) return;
    setIsParsingFiles(true);
    setCommitResult(null);
    setCommitError(null);

    try {
      const parsedDrafts = await Promise.all(
        incomingFiles.map((file) => parseLocalFileToReviewDraft(file))
      );
      applyParsedDrafts(parsedDrafts);
    } finally {
      setIsParsingFiles(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (initialPendingFiles.length > 0) {
      const files = [...initialPendingFiles];
      void Promise.all(files.map((file) => parseLocalFileToReviewDraft(file)))
        .then((parsedDrafts) => {
          if (cancelled) return;
          applyParsedDrafts(parsedDrafts);
          clearPendingImportFiles();
        })
        .finally(() => {
          if (!cancelled) {
            setIsParsingFiles(false);
          }
        });
    }

    return () => {
      cancelled = true;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
    // Run once per session mount to parse initial files
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allSheets = useMemo(
    () => fileDrafts.flatMap((file) => file.sheets),
    [fileDrafts]
  );

  const activeSheet = useMemo(
    () => allSheets.find((s) => s.id === activeSheetId) ?? null,
    [allSheets, activeSheetId]
  );

  const activeFile = useMemo(
    () =>
      activeSheet
        ? fileDrafts.find((f) => f.id === activeSheet.fileDraftId) ?? null
        : selectedErrorFileId
          ? fileDrafts.find((f) => f.id === selectedErrorFileId) ?? null
          : fileDrafts[0] ?? null,
    [activeSheet, selectedErrorFileId, fileDrafts]
  );

  const counts = useMemo(() => {
    let ready = 0;
    let needsReview = 0;
    let skipped = 0;
    let error = 0;

    for (const draft of fileDrafts) {
      if (draft.status === 'error' && draft.sheets.length === 0) {
        error += 1;
        continue;
      }
      for (const sheet of draft.sheets) {
        const st = getReviewSheetStatus(sheet);
        if (st === 'ready') ready += 1;
        else if (st === 'needs-review') needsReview += 1;
        else if (st === 'skipped') skipped += 1;
        else if (st === 'error') error += 1;
      }
    }

    return {
      files: fileDrafts.length,
      sheets: allSheets.length,
      ready,
      needsReview,
      skipped,
      error,
      excludedFromImport: needsReview + error + skipped,
    };
  }, [fileDrafts, allSheets]);

  const activeKeyIssues = useMemo(
    () => (activeSheet ? analyzeKeyColumnIssues(activeSheet) : { emptyCount: 0, duplicateCount: 0 }),
    [activeSheet]
  );

  const activeKeyColumnLabel = useMemo(() => {
    if (!activeSheet?.keyColumnId) return null;
    return activeSheet.columns.find((c) => c.id === activeSheet.keyColumnId)?.label ?? null;
  }, [activeSheet]);

  const headerNormalizationWarning = useMemo(() => {
    if (!activeSheet || activeSheet.headerRowIndex === null) return null;
    let emptyCount = 0;
    let duplicateCount = 0;
    const seen = new Set<string>();
    for (const col of activeSheet.columns) {
      if (!col.originalHeader) {
        emptyCount += 1;
      } else {
        const key = col.originalHeader.toLowerCase();
        if (seen.has(key)) duplicateCount += 1;
        else seen.add(key);
      }
    }
    if (emptyCount === 0 && duplicateCount === 0) return null;
    const parts: string[] = [];
    if (emptyCount > 0) parts.push(`пустых заголовков: ${emptyCount}`);
    if (duplicateCount > 0) parts.push(`повторов: ${duplicateCount}`);
    return `Заголовки нормализованы (${parts.join(', ')})`;
  }, [activeSheet]);

  const suspiciousMap = useMemo(() => {
    const map = new Map<number, SuspiciousRowInfo>();
    if (!activeSheet) return map;
    for (const item of activeSheet.suspiciousRows) {
      map.set(item.rowIndex, item);
    }
    return map;
  }, [activeSheet]);

  const unexcludedSuspiciousIndices = useMemo(() => {
    if (!activeSheet) return [];
    const excludedSet = new Set(activeSheet.excludedRowIndices);
    return activeSheet.suspiciousRows
      .map((s) => s.rowIndex)
      .filter((idx) => !excludedSet.has(idx));
  }, [activeSheet]);

  const mutateSheet = (
    sheetId: string,
    updater: (sheet: ReviewSheetItem) => ReviewSheetItem
  ) => {
    setFileDrafts((prev) =>
      prev.map((file) => ({
        ...file,
        sheets: file.sheets.map((sheet) => (sheet.id === sheetId ? updater(sheet) : sheet)),
      }))
    );
  };

  const handleRemoveFile = (fileId: string) => {
    setFileDrafts((prev) => {
      const remaining = prev.filter((f) => f.id !== fileId);
      if (activeSheet?.fileDraftId === fileId) {
        const nextSheet =
          remaining.flatMap((f) => f.sheets).find((s) => getReviewSheetStatus(s) === 'needs-review') ??
          remaining.flatMap((f) => f.sheets)[0] ??
          null;
        setActiveSheetId(nextSheet?.id ?? null);
      }
      return remaining;
    });
  };

  const handleExcludeSuspiciousRows = () => {
    if (!activeSheet || unexcludedSuspiciousIndices.length === 0) return;
    mutateSheet(activeSheet.id, (curr) => ({
      ...curr,
      excludedRowIndices: Array.from(
        new Set([...curr.excludedRowIndices, ...unexcludedSuspiciousIndices])
      ),
      confirmedByUser: true,
    }));
  };

  const handleStartImport = async () => {
    if (counts.ready === 0 || isImporting) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsImporting(true);
    setCommitError(null);
    setCommitResult(null);

    try {
      const prepared = await prepareBatchImportPayload({
        projectId,
        sessionFolderId,
        fileDrafts,
        signal: controller.signal,
        onProgress: (nextProgress) => {
          setProgress(nextProgress);
          setImportProgress({
            processedSheets: nextProgress.processedSheets,
            totalSheets: nextProgress.totalSheets,
            label: nextProgress.currentLabel,
          });
        },
      });

      if (prepared.cancelled) {
        setProgress({
          phase: 'cancelled',
          processedSheets: 0,
          totalSheets: counts.ready,
          currentLabel: 'Импорт отменён пользователем.',
        });
        pushFeedback('info', 'Импорт отменён', 'Данные не были записаны в проект.');
        return;
      }

      if (prepared.savedSheetCount > 0) {
        await commitImportedBatch(prepared);
      } else {
        pushFeedback(
          'warning',
          'Нет данных для импорта',
          prepared.errors.join('; ') || 'Выбранные листы не содержат импортируемых строк.'
        );
      }

      setCommitResult(prepared);
      setProgress({
        phase: 'done',
        processedSheets: prepared.savedSheetCount,
        totalSheets: counts.ready,
        currentLabel: 'Готово',
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Ошибка сохранения источников в IndexedDB.';
      setCommitError(msg);
      pushFeedback('error', 'Ошибка сохранения импорта', msg);
    } finally {
      setIsImporting(false);
      setImportProgress(null);
      abortControllerRef.current = null;
    }
  };

  const handleWindowDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOverWindow(false);
    if (isImporting) return;
    const dropped = Array.from(event.dataTransfer.files ?? []);
    if (dropped.length > 0) {
      void handleAddLocalFiles(dropped);
    }
  };

  const previewRows = useMemo(() => {
    if (!activeSheet) return [];
    return activeSheet.rawRows.slice(0, PREVIEW_ROW_LIMIT);
  }, [activeSheet]);

  const activeExcludedSet = useMemo(
    () => new Set(activeSheet?.excludedRowIndices ?? []),
    [activeSheet]
  );

  const activeImportedCounts = useMemo(() => {
    if (!activeSheet) return { rows: 0, columns: 0 };
    const excludedColSet = new Set(activeSheet.excludedColumnIds);
    const columns = activeSheet.columns.filter((col) => !excludedColSet.has(col.id)).length;
    const startRow = activeSheet.headerRowIndex === null ? 0 : activeSheet.headerRowIndex + 1;
    let rows = 0;
    for (let r = startRow; r < activeSheet.rawRows.length; r += 1) {
      if (!activeExcludedSet.has(r)) {
        rows += 1;
      }
    }
    return { rows, columns };
  }, [activeSheet, activeExcludedSet]);

  const activeSheetColumns = activeSheet?.columns;
  const activeSheetRawRows = activeSheet?.rawRows;

  const uiScale = useWorkspaceStore((state) => state.uiScale);

  const previewColumnWidths = useMemo(() => {
    const widths: Record<string, number> = {};
    if (!activeSheetColumns || !activeSheetRawRows) return widths;
    const sampleRows = activeSheetRawRows.slice(0, 80);
    for (const col of activeSheetColumns) {
      let maxLen = Math.max(4, toSpreadsheetColumnCode(col.index).length + 4);
      for (const row of sampleRows) {
        const formatted = formatSourceCellDisplay(row[col.index] ?? null, col.detectedType);
        if (formatted.length > maxLen) {
          maxLen = formatted.length;
        }
      }
      widths[col.id] = Math.min(184, Math.max(108, Math.ceil(maxLen * 7.2) + 22));
    }
    return widths;
  }, [activeSheetColumns, activeSheetRawRows]);

  const scaledIndexColWidth = Math.round(44 * uiScale);
  const previewTableWidth = useMemo(() => {
    if (!activeSheetColumns) return scaledIndexColWidth;
    return (
      scaledIndexColWidth +
      activeSheetColumns.reduce(
        (sum, col) => sum + Math.round((previewColumnWidths[col.id] ?? 120) * uiScale),
        0
      )
    );
  }, [activeSheetColumns, previewColumnWidths, scaledIndexColWidth, uiScale]);

  const canImport = !isImporting && !isParsingFiles && counts.ready > 0;

  const renderRowContextMenu = () => {
    if (!activeSheet || contextRowIndex === null) return null;
    const isHeaderRow = activeSheet.headerRowIndex === contextRowIndex;
    const isBeforeHeader =
      activeSheet.headerRowIndex !== null && contextRowIndex < activeSheet.headerRowIndex;
    const isExcluded = !isHeaderRow && !isBeforeHeader && activeExcludedSet.has(contextRowIndex);

    return (
      <>
        <ContextMenuLabel>Строка {contextRowIndex + 1}</ContextMenuLabel>
        {!isHeaderRow && !isBeforeHeader && (
          <ContextMenuItem
            icon={<EyeOff />}
            onClick={() =>
              mutateSheet(activeSheet.id, (curr) => {
                const nextSet = new Set(curr.excludedRowIndices);
                if (nextSet.has(contextRowIndex)) nextSet.delete(contextRowIndex);
                else nextSet.add(contextRowIndex);
                return {
                  ...curr,
                  excludedRowIndices: Array.from(nextSet),
                  confirmedByUser: true,
                };
              })
            }
          >
            {isExcluded ? 'Вернуть строку в импорт' : 'Исключить строку из импорта'}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          icon={<Check />}
          onClick={() =>
            mutateSheet(activeSheet.id, (curr) => updateSheetHeaderRow(curr, contextRowIndex))
          }
        >
          Назначить строкой заголовков
        </ContextMenuItem>
        {unexcludedSuspiciousIndices.length > 0 && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem icon={<EyeOff />} onClick={handleExcludeSuspiciousRows}>
              Исключить подозрительные ({unexcludedSuspiciousIndices.length})
            </ContextMenuItem>
          </>
        )}
      </>
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          if (isImporting) {
            abortControllerRef.current?.abort();
          }
          closeImportDialog();
        }
      }}
      size="xl"
      icon={<Upload />}
      title="Импорт источников"
      description="Проверьте структуру листов, задайте ключевые столбцы и исключите лишние строки перед добавлением в проект."
      popupClassName="max-w-[51.25rem] max-h-[85vh]"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      footerClassName="px-4 py-2.5"
      footer={
        <div className="flex w-full items-center justify-between gap-3 min-w-0">
          <div className="min-w-0 flex-1">
            {isImporting && progress ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full bg-accent transition-[width] duration-150"
                    style={{
                      width: `${
                        progress.totalSheets > 0
                          ? Math.round((progress.processedSheets / progress.totalSheets) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <span className="truncate text-xs tabular-nums text-text-secondary">
                  {progress.processedSheets}/{progress.totalSheets} · {progress.currentLabel}
                </span>
              </div>
            ) : commitResult ? (
              <div className="truncate text-xs text-text-secondary tabular-nums">
                Сохранено файлов: <span className="text-text-primary">{commitResult.savedFileCount}</span>
                {' · '}листов: <span className="text-text-primary">{commitResult.savedSheetCount}</span>
                {' · '}строк:{' '}
                <span className="text-text-primary">
                  {commitResult.savedRowCount.toLocaleString('ru-RU')}
                </span>
              </div>
            ) : commitError ? (
              <div className="truncate text-xs text-[var(--status-danger-text)]">{commitError}</div>
            ) : (
              <div className="flex items-center gap-2 truncate text-xs text-text-secondary tabular-nums">
                <span>К импорту: {getPluralSheets(counts.ready)}</span>
                {counts.excludedFromImport > 0 && (
                  <span className="text-text-muted">· скрыто: {counts.excludedFromImport}</span>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isImporting ? (
              <Button size="sm" variant="danger" onClick={() => abortControllerRef.current?.abort()}>
                Прервать
              </Button>
            ) : commitResult ? (
              <Button size="sm" variant="primary" onClick={closeImportDialog}>
                Готово
              </Button>
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={closeImportDialog}>
                  Отмена
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!canImport}
                  onClick={() => void handleStartImport()}
                >
                  Импортировать ({counts.ready})
                </Button>
              </>
            )}
          </div>
        </div>
      }
    >
      <div
        className={cn(
          'relative flex min-h-0 flex-1 flex-col overflow-hidden',
          isDragOverWindow && 'ring-2 ring-inset ring-accent bg-accent-subtle/15'
        )}
        onDragOver={(event) => {
          event.preventDefault();
          if (!isImporting) setIsDragOverWindow(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsDragOverWindow(false);
          }
        }}
        onDrop={handleWindowDrop}
      >
        <input
          ref={sessionAddFileInputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(event) => {
            const list = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (list.length > 0) {
              void handleAddLocalFiles(list);
            }
          }}
        />

        {/* Main body */}
        <div className="flex min-h-[18.125rem] flex-1 overflow-hidden">
          {/* Compact left navigation: File -> Sheets */}
          <aside
            aria-label="Файлы и листы сессии импорта"
            className="relative w-[14rem] shrink-0 border-r border-border-subtle bg-panel-subtle"
          >
            <div className="absolute inset-0 flex flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {fileDrafts.map((file) => {
                const isExpanded = Boolean(expandedFileIds[file.id]);
                const hasAttention =
                  file.status === 'error' ||
                  file.sheets.some((s) => {
                    const st = getReviewSheetStatus(s);
                    return st === 'needs-review' || st === 'error';
                  });

                return (
                  <div key={file.id} className="space-y-0.5">
                    <div className="group flex h-7 items-center gap-1 rounded-[var(--radius-sm)] pl-1 pr-1 hover:bg-surface/70">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Свернуть' : 'Раскрыть'} файл ${file.displayName}`}
                        onClick={() =>
                          setExpandedFileIds((prev) => ({
                            ...prev,
                            [file.id]: !prev[file.id],
                          }))
                        }
                        className="focus-ring flex h-5 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] text-text-muted hover:text-text-primary"
                      >
                        {file.sheets.length > 0 ? (
                          isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 text-[var(--status-danger-text)]" />
                        )}
                      </button>

                      <button
                        type="button"
                        aria-expanded={file.sheets.length > 0 ? isExpanded : undefined}
                        onClick={() => {
                          if (file.status === 'error' && file.sheets.length === 0) {
                            setActiveSheetId(null);
                            setSelectedErrorFileId(file.id);
                            return;
                          }
                          setSelectedErrorFileId(null);
                          const willExpand = !expandedFileIds[file.id];
                          setExpandedFileIds((prev) => ({
                            ...prev,
                            [file.id]: !prev[file.id],
                          }));
                          if (willExpand && file.sheets[0]) {
                            const hasActiveInFile = file.sheets.some(
                              (s) => s.id === activeSheetId
                            );
                            if (!hasActiveInFile) {
                              setActiveSheetId(file.sheets[0].id);
                            }
                          }
                        }}
                        className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                        title={`${file.displayName} (${formatBytes(file.sizeBytes)})`}
                      >
                        {file.extension === 'csv' ? (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
                        ) : (
                          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-accent" />
                        )}
                        <span className="truncate text-xs text-text-primary">
                          {file.displayName}
                        </span>
                      </button>

                      {hasAttention && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-warning-dot)]"
                        />
                      )}

                      <IconButton
                        size="xs"
                        variant="ghost"
                        disabled={isImporting}
                        label={`Убрать файл ${file.displayName} из сессии`}
                        icon={<Trash2 className="h-3 w-3" />}
                        onClick={() => handleRemoveFile(file.id)}
                      />
                    </div>

                    {file.status === 'error' && file.sheets.length === 0 && (
                      <div className="ml-5 px-2 py-1 text-[0.6875rem] leading-snug text-[var(--status-danger-text)]">
                        {file.errorMessage}
                      </div>
                    )}

                    {isExpanded && file.sheets.length > 0 && (
                      <div className="ml-3 space-y-0.5 border-l border-border-subtle pl-1.5">
                        {file.sheets.map((sheet) => {
                          const status = getReviewSheetStatus(sheet);
                          const isSelected = activeSheetId === sheet.id;

                          return (
                            <div
                              key={sheet.id}
                              className={cn(
                                'flex h-7 items-center justify-between gap-1 rounded-[var(--radius-sm)] pl-1.5 pr-1',
                                isSelected
                                  ? 'bg-surface text-text-primary'
                                  : 'hover:bg-surface/60 text-text-secondary hover:text-text-primary'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedErrorFileId(null);
                                  setActiveSheetId(sheet.id);
                                }}
                                className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 text-left"
                                title={sheet.sheetName}
                              >
                                <span
                                  className={cn(
                                    'truncate text-xs',
                                    status === 'skipped' && 'line-through text-text-muted'
                                  )}
                                >
                                  {sheet.sheetName}
                                </span>

                                <span className="flex shrink-0 items-center">
                                  {status === 'ready' && (
                                    <Check
                                      aria-label="Готов к импорту"
                                      className="h-3 w-3 text-[var(--status-success-text)]"
                                    />
                                  )}
                                  {status === 'needs-review' && (
                                    <AlertTriangle
                                      aria-label="Требует проверки"
                                      className="h-3 w-3 text-[var(--status-warning-text)]"
                                    />
                                  )}
                                  {status === 'error' && (
                                    <AlertCircle
                                      aria-label="Ошибка структуры"
                                      className="h-3 w-3 text-[var(--status-danger-text)]"
                                    />
                                  )}
                                </span>
                              </button>

                              {status !== 'error' ? (
                                <IconButton
                                  size="xs"
                                  variant="ghost"
                                  disabled={isImporting}
                                  label={
                                    sheet.skipped
                                      ? `Включить лист ${sheet.sheetName} в импорт`
                                      : `Исключить лист ${sheet.sheetName} из импорта`
                                  }
                                  icon={
                                    sheet.skipped ? (
                                      <EyeOff className="h-3 w-3 text-text-muted" />
                                    ) : (
                                      <Eye className="h-3 w-3" />
                                    )
                                  }
                                  onClick={() =>
                                    mutateSheet(sheet.id, (curr) => ({
                                      ...curr,
                                      skipped: !curr.skipped,
                                    }))
                                  }
                                />
                              ) : (
                                <span className="h-6 w-6 shrink-0" aria-hidden="true" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="shrink-0 space-y-1.5 border-t border-border-subtle p-2">
              <div className="flex items-center justify-between gap-2 px-0.5 text-[0.6875rem] text-text-muted tabular-nums">
                <span>
                  Файлов: {counts.files} · Листов: {counts.sheets}
                </span>
                {isParsingFiles && <span className="text-accent">Чтение…</span>}
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                disabled={isImporting}
                onClick={() => sessionAddFileInputRef.current?.click()}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Добавить файлы</span>
              </Button>
            </div>
            </div>
          </aside>

          {/* Right single active-sheet preview */}
          <section
            aria-label="Предпросмотр активного листа"
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-panel"
          >
            {isParsingFiles && fileDrafts.length === 0 ? (
              <div className="flex min-h-[18.125rem] flex-1 items-center justify-center p-6 text-xs text-text-muted">
                Чтение выбранных файлов…
              </div>
            ) : !activeSheet || !activeFile ? (
              <div className="flex min-h-[18.125rem] flex-1 items-center justify-center p-6 text-center text-xs text-text-secondary">
                {activeFile?.status === 'error' ? (
                  <div className="max-w-md space-y-2">
                    <AlertCircle className="mx-auto h-6 w-6 text-[var(--status-danger-text)]" />
                    <div className="text-text-primary">{activeFile.displayName}</div>
                    <p className="text-[var(--status-danger-text)]">{activeFile.errorMessage}</p>
                  </div>
                ) : (
                  'Выберите лист слева для проверки структуры.'
                )}
              </div>
            ) : activeSheet.errorMessage ? (
              <div className="flex min-h-[18.125rem] flex-1 items-center justify-center p-6 text-center">
                <div className="max-w-md space-y-2">
                  <AlertCircle className="mx-auto h-6 w-6 text-[var(--status-danger-text)]" />
                  <div className="text-sm text-text-primary">
                    {activeFile.displayName} · {activeSheet.sheetName}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--status-danger-text)]">
                    {activeSheet.errorMessage}
                  </p>
                  <p className="text-xs text-text-muted">
                    Этот лист не войдёт в импорт, остальные листы можно импортировать.
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Compact active sheet bar */}
                <div className="shrink-0 space-y-1 border-b border-border-subtle px-3 py-1.5">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="truncate text-xs text-text-secondary">
                        {activeFile.displayName}
                      </span>
                      <span className="text-text-muted">/</span>
                      <span className="truncate text-xs text-text-primary">
                        {activeSheet.sheetName}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {unexcludedSuspiciousIndices.length > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-6 px-2 text-[0.6875rem]"
                          disabled={isImporting}
                          onClick={handleExcludeSuspiciousRows}
                        >
                          <EyeOff className="h-3 w-3" />
                          <span>Подозрительные ({unexcludedSuspiciousIndices.length})</span>
                        </Button>
                      )}

                      {getReviewSheetStatus(activeSheet) === 'needs-review' && (
                        <Button
                          variant="primary"
                          size="sm"
                          className="h-6 px-2 text-[0.6875rem]"
                          disabled={isImporting}
                          onClick={() =>
                            mutateSheet(activeSheet.id, (curr) => ({
                              ...curr,
                              confirmedByUser: true,
                            }))
                          }
                        >
                          <Check className="h-3 w-3" />
                          <span>Подтвердить</span>
                        </Button>
                      )}

                      <span className="shrink-0 text-[0.6875rem] text-text-muted tabular-nums">
                        {activeImportedCounts.rows} стр. · {activeImportedCounts.columns} стлб
                      </span>
                    </div>
                  </div>

                  {/* Single-line contextual warnings only when relevant */}
                  {(getReviewSheetStatus(activeSheet) === 'needs-review' ||
                    activeSheet.excludedColumnIds.length >= activeSheet.columns.length ||
                    headerNormalizationWarning ||
                    activeKeyIssues.emptyCount > 0 ||
                    activeKeyIssues.duplicateCount > 0) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] tabular-nums">
                      {activeSheet.excludedColumnIds.length >= activeSheet.columns.length && (
                        <span className="text-[var(--status-danger-text)]">
                          Все столбцы отключены — включите хотя бы один столбец для импорта.
                        </span>
                      )}
                      {getReviewSheetStatus(activeSheet) === 'needs-review' && (
                        <span className="text-[var(--status-warning-text)]">
                          {activeSheet.confidenceReason}
                        </span>
                      )}
                      {headerNormalizationWarning && (
                        <span className="text-text-muted">{headerNormalizationWarning}</span>
                      )}
                      {activeKeyColumnLabel &&
                        (activeKeyIssues.emptyCount > 0 || activeKeyIssues.duplicateCount > 0) && (
                          <span className="text-[var(--status-warning-text)]">
                            Ключ «{activeKeyColumnLabel}»:
                            {activeKeyIssues.emptyCount > 0 &&
                              ` пустых — ${activeKeyIssues.emptyCount}`}
                            {activeKeyIssues.emptyCount > 0 &&
                              activeKeyIssues.duplicateCount > 0 &&
                              ','}
                            {activeKeyIssues.duplicateCount > 0 &&
                              ` повторов — ${activeKeyIssues.duplicateCount}`}
                          </span>
                        )}
                    </div>
                  )}
                </div>

                {/* Clean preview table: slim column controls + direct row click for header selection */}
                <ControlledContextMenu
                  open={rowMenuOpen}
                  onOpenChange={(open) => {
                    if (open && contextRowIndexRef.current === null) {
                      setRowMenuOpen(false);
                      return;
                    }
                    setRowMenuOpen(open);
                  }}
                  trigger={
                    <div
                      onContextMenu={(event) => {
                        const targetEl = event.target instanceof Element ? event.target : null;
                        const rowEl = targetEl?.closest<HTMLElement>('[data-preview-row-index]');
                        const idx = rowEl ? Number(rowEl.dataset.previewRowIndex) : NaN;
                        const validIdx = Number.isFinite(idx) ? idx : null;
                        contextRowIndexRef.current = validIdx;
                        setContextRowIndex(validIdx);
                      }}
                      onTouchStart={(event) => {
                        const targetEl = event.target instanceof Element ? event.target : null;
                        const rowEl = targetEl?.closest<HTMLElement>('[data-preview-row-index]');
                        const idx = rowEl ? Number(rowEl.dataset.previewRowIndex) : NaN;
                        const validIdx = Number.isFinite(idx) ? idx : null;
                        contextRowIndexRef.current = validIdx;
                        setContextRowIndex(validIdx);
                      }}
                      className="h-[15.875rem] shrink-0 overflow-auto"
                    >
                      <table
                        style={{ width: `${previewTableWidth}px` }}
                        className="min-w-full table-fixed border-separate border-spacing-0 text-xs"
                      >
                        <colgroup>
                          <col style={{ width: `${scaledIndexColWidth}px` }} />
                          {activeSheet.columns.map((col) => (
                            <col
                              key={col.id}
                              style={{
                                width: `${Math.round((previewColumnWidths[col.id] ?? 120) * uiScale)}px`,
                              }}
                            />
                          ))}
                        </colgroup>
                        <thead className="sticky top-0 z-10 bg-panel-subtle">
                          <tr className="h-7">
                            <th className="border-r border-b border-border-subtle px-2 text-right font-mono text-[0.625rem] font-normal text-text-muted">
                              #
                            </th>
                            {activeSheet.columns.map((col) => {
                              const isExcludedCol = activeSheet.excludedColumnIds.includes(col.id);
                              const isKey = !isExcludedCol && activeSheet.keyColumnId === col.id;
                              const colCode = toSpreadsheetColumnCode(col.index);

                              return (
                                <th
                                  key={col.id}
                                  className={cn(
                                    'border-r border-b border-border-subtle px-2 text-left font-normal transition-opacity',
                                    isExcludedCol
                                      ? 'bg-surface/65 text-text-muted opacity-45'
                                      : isKey
                                        ? 'bg-accent-subtle/45 text-text-secondary'
                                        : 'text-text-muted'
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                                    <span
                                      className={cn(
                                        'font-mono text-[0.625rem] tracking-wider',
                                        isExcludedCol && 'line-through'
                                      )}
                                    >
                                      {colCode}
                                    </span>

                                    <div className="flex shrink-0 items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={isImporting || isExcludedCol}
                                        aria-pressed={isKey}
                                        aria-label={
                                          isKey
                                            ? `Снять ключевой столбец ${colCode}`
                                            : `Назначить ключевым столбец ${colCode}`
                                        }
                                        title={
                                          isExcludedCol
                                            ? 'Столбец отключён'
                                            : isKey
                                              ? 'Ключевой столбец (нажмите чтобы снять)'
                                              : 'Сделать ключевым столбцом'
                                        }
                                        onClick={() =>
                                          mutateSheet(activeSheet.id, (curr) => ({
                                            ...curr,
                                            keyColumnId: curr.keyColumnId === col.id ? null : col.id,
                                            confirmedByUser: true,
                                          }))
                                        }
                                        className={cn(
                                          'focus-ring inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] transition-colors disabled:cursor-not-allowed disabled:opacity-35',
                                          isKey
                                            ? 'bg-accent text-white'
                                            : 'text-text-muted hover:bg-surface hover:text-text-primary'
                                        )}
                                      >
                                        <KeyRound className="h-3 w-3" />
                                      </button>

                                      <button
                                        type="button"
                                        disabled={isImporting}
                                        aria-pressed={isExcludedCol}
                                        aria-label={
                                          isExcludedCol
                                            ? `Включить столбец ${colCode} в импорт`
                                            : `Отключить столбец ${colCode} от импорта`
                                        }
                                        title={
                                          isExcludedCol
                                            ? 'Включить столбец в импорт'
                                            : 'Отключить столбец от импорта'
                                        }
                                        onClick={() =>
                                          mutateSheet(activeSheet.id, (curr) => {
                                            const exists = curr.excludedColumnIds.includes(col.id);
                                            const nextExcluded = exists
                                              ? curr.excludedColumnIds.filter((id) => id !== col.id)
                                              : [...curr.excludedColumnIds, col.id];
                                            return {
                                              ...curr,
                                              excludedColumnIds: nextExcluded,
                                              keyColumnId:
                                                !exists && curr.keyColumnId === col.id
                                                  ? null
                                                  : curr.keyColumnId,
                                              confirmedByUser: true,
                                            };
                                          })
                                        }
                                        className={cn(
                                          'focus-ring inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] transition-colors',
                                          isExcludedCol
                                            ? 'text-[var(--status-warning-text)] hover:bg-surface'
                                            : 'text-text-muted hover:bg-surface hover:text-text-primary'
                                        )}
                                      >
                                        {isExcludedCol ? (
                                          <EyeOff className="h-3 w-3" />
                                        ) : (
                                          <Eye className="h-3 w-3" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {previewRows.map((row, rowIndex) => {
                            const isHeaderRow = activeSheet.headerRowIndex === rowIndex;
                            const isBeforeHeader =
                              activeSheet.headerRowIndex !== null &&
                              rowIndex < activeSheet.headerRowIndex;
                            const isExcluded =
                              !isHeaderRow && !isBeforeHeader && activeExcludedSet.has(rowIndex);
                            const suspicious = suspiciousMap.get(rowIndex);

                            return (
                              <tr
                                key={rowIndex}
                                data-preview-row-index={rowIndex}
                                onClick={() => {
                                  if (isImporting) return;
                                  mutateSheet(activeSheet.id, (curr) =>
                                    updateSheetHeaderRow(curr, rowIndex)
                                  );
                                }}
                                title="Нажмите на строку, чтобы выбрать её как строку заголовков (ПКМ — скрыть/вернуть строку)"
                                className={cn(
                                  'h-7 cursor-pointer',
                                  isHeaderRow
                                    ? 'bg-accent-subtle text-text-primary'
                                    : isBeforeHeader || isExcluded
                                      ? 'bg-surface/45 text-text-muted hover:bg-surface/65'
                                      : 'hover:bg-surface/55 text-text-secondary'
                                )}
                              >
                                <td className="border-r border-b border-border-subtle px-2 text-right font-mono text-[0.6875rem] tabular-nums text-text-muted">
                                  <div className="flex items-center justify-end gap-1">
                                    {suspicious && !isExcluded && !isHeaderRow && !isBeforeHeader && (
                                      <span
                                        title={getSuspiciousLabel(suspicious.reason)}
                                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-warning-dot)]"
                                      />
                                    )}
                                    <span className={cn(isHeaderRow && 'text-accent')}>
                                      {rowIndex + 1}
                                    </span>
                                  </div>
                                </td>

                                {activeSheet.columns.map((col) => {
                                  const isExcludedCol = activeSheet.excludedColumnIds.includes(
                                    col.id
                                  );
                                  const cellVal = row[col.index] ?? null;
                                  const formatted = formatSourceCellDisplay(
                                    cellVal,
                                    col.detectedType
                                  );
                                  return (
                                    <td
                                      key={col.id}
                                      className={cn(
                                        'truncate border-r border-b border-border-subtle px-2 transition-opacity',
                                        isExcludedCol && 'bg-surface/45 opacity-40',
                                        (isBeforeHeader || isExcluded) &&
                                          'line-through opacity-60',
                                        typeof cellVal === 'number' && 'tabular-nums'
                                      )}
                                      title={formatted}
                                    >
                                      {formatted}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {activeSheet.rawRows.length > PREVIEW_ROW_LIMIT && (
                        <div className="border-t border-border-subtle bg-panel-subtle px-3 py-2 text-[0.6875rem] text-text-muted tabular-nums">
                          Показаны первые {PREVIEW_ROW_LIMIT} из {activeSheet.rawRows.length} строк
                          исходного листа.
                        </div>
                      )}
                    </div>
                  }
                >
                  {renderRowContextMenu()}
                </ControlledContextMenu>
              </>
            )}
          </section>
        </div>
      </div>
    </Dialog>
  );
}
