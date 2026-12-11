import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  CopyCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GripVertical,
  KeyRound,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildFolderPathLabels,
  formatBytes,
  formatSourceCellDisplay,
  type SourceFolder,
} from '@/entities/source/types';
import {
  getReviewSheetStatus,
  parseLocalFileToReviewDraft,
  prepareBatchImportPayload,
  updateSheetHeaderRow,
  type BatchCommitProgress,
  type BatchCommitResult,
  type ReviewFileDraft,
  type ReviewSheetItem,
} from '@/features/sources/lib/importService';
import {
  areStructuresSimilar,
  getStructureSignature,
  isLikelySummaryRow,
  isRowCompletelyEmpty,
} from '@/features/sources/lib/sheetAnalyzer';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { IconButton } from '@/shared/ui/IconButton';
import { Select, type SelectOption } from '@/shared/ui/Select';
import { useSourcesStore } from '@/store/sourcesStore';

interface ImportReviewDialogProps {
  projectId: string;
  folders: SourceFolder[];
}

const PREVIEW_ROW_LIMIT = 40;
const ROOT_FOLDER_VALUE = '__root__';
const INHERIT_FOLDER_VALUE = '__inherit__';

function buildFolderOptions(folders: SourceFolder[]): SelectOption[] {
  const folderOptions: SelectOption[] = folders.map((folder) => {
    const chain = buildFolderPathLabels(folder.id, folders).slice(1);
    return {
      value: folder.id,
      label: chain.join(' / '),
    };
  });
  folderOptions.sort((a, b) => a.label.localeCompare(b.label, 'ru'));

  return [
    { value: ROOT_FOLDER_VALUE, label: 'Корень проекта' },
    ...folderOptions,
  ];
}

function getPluralSheets(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} лист`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} листа`;
  return `${count} листов`;
}

interface ImportReviewSessionProps {
  projectId: string;
  folders: SourceFolder[];
  initialFolderId: string | null;
  initialPendingFiles: File[];
}

export function ImportReviewDialog({ projectId, folders }: ImportReviewDialogProps) {
  const importDialog = useSourcesStore((state) => state.importDialog);
  if (!importDialog.open) return null;

  return (
    <ImportReviewSession
      projectId={projectId}
      folders={folders}
      initialFolderId={importDialog.targetFolderId ?? null}
      initialPendingFiles={importDialog.pendingFiles}
    />
  );
}

function ImportReviewSession({
  projectId,
  folders,
  initialFolderId,
  initialPendingFiles,
}: ImportReviewSessionProps) {
  const closeImportDialog = useSourcesStore((state) => state.closeImportDialog);
  const clearPendingImportFiles = useSourcesStore((state) => state.clearPendingImportFiles);
  const setImportProgress = useSourcesStore((state) => state.setImportProgress);
  const commitImportedBatch = useSourcesStore((state) => state.commitImportedBatch);
  const pushFeedback = useSourcesStore((state) => state.pushFeedback);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [sessionFolderId, setSessionFolderId] = useState<string | null>(() => initialFolderId);
  const [fileDrafts, setFileDrafts] = useState<ReviewFileDraft[]>([]);
  const [expandedFileIds, setExpandedFileIds] = useState<Record<string, boolean>>({});
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [isParsingFiles, setIsParsingFiles] = useState(() => initialPendingFiles.length > 0);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState<BatchCommitProgress | null>(null);
  const [commitResult, setCommitResult] = useState<BatchCommitResult | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [isDragOverWindow, setIsDragOverWindow] = useState(false);
  const [draggingHeaderMarker, setDraggingHeaderMarker] = useState(false);
  const [confirmSimilarOpen, setConfirmSimilarOpen] = useState(false);

  const [selectedErrorFileId, setSelectedErrorFileId] = useState<string | null>(null);

  const folderOptions = useMemo(() => buildFolderOptions(folders), [folders]);

  const applyParsedDrafts = (parsedDrafts: ReviewFileDraft[]) => {
    if (parsedDrafts.length === 0) return;

    const attentionExpanded: Record<string, boolean> = {};
    let attentionSheetId: string | null = null;
    let firstErrorFileId: string | null = null;
    let firstReadySheetId: string | null = null;
    let firstFallbackFileId: string | null = null;
    let firstFallbackSheetId: string | null = null;

    for (const draft of parsedDrafts) {
      if (!firstFallbackFileId) {
        firstFallbackFileId = draft.id;
        firstFallbackSheetId = draft.sheets[0]?.id ?? null;
      }
      if (draft.status === 'error') {
        attentionExpanded[draft.id] = true;
        if (!firstErrorFileId) firstErrorFileId = draft.id;
      }
      for (const sheet of draft.sheets) {
        const st = getReviewSheetStatus(sheet);
        if (st === 'needs-review' || st === 'error') {
          attentionExpanded[draft.id] = true;
          if (!attentionSheetId) {
            attentionSheetId = sheet.id;
          }
        }
        if (!firstReadySheetId && st === 'ready') {
          firstReadySheetId = sheet.id;
        }
      }
    }

    if (Object.keys(attentionExpanded).length === 0 && firstFallbackFileId) {
      attentionExpanded[firstFallbackFileId] = true;
    }

    const candidateActiveId =
      attentionSheetId ?? firstReadySheetId ?? firstFallbackSheetId ?? null;

    setFileDrafts((prev) => [...prev, ...parsedDrafts]);
    setExpandedFileIds((prevExp) =>
      Object.keys(prevExp).length > 0
        ? { ...prevExp, ...attentionExpanded }
        : attentionExpanded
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
    // Run once per session mount to parse initial files dropped onto Explorer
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
    };
  }, [fileDrafts, allSheets]);

  const similarTargets = useMemo(() => {
    if (!activeSheet || activeSheet.errorMessage) return [];
    const activeSig = getStructureSignature(activeSheet.columns, activeSheet.headerRowIndex);
    const targets: Array<{ fileName: string; sheet: ReviewSheetItem }> = [];

    for (const file of fileDrafts) {
      for (const sheet of file.sheets) {
        if (sheet.id === activeSheet.id || sheet.errorMessage || sheet.skipped) continue;
        const candidateSig = getStructureSignature(sheet.columns, sheet.headerRowIndex);
        if (areStructuresSimilar(activeSig, candidateSig)) {
          targets.push({ fileName: file.displayName, sheet });
        }
      }
    }

    return targets;
  }, [activeSheet, fileDrafts]);

  const mutateSheet = (
    sheetId: string,
    updater: (sheet: ReviewSheetItem) => ReviewSheetItem
  ) => {
    setConfirmSimilarOpen(false);
    setFileDrafts((prev) =>
      prev.map((file) => ({
        ...file,
        sheets: file.sheets.map((sheet) => (sheet.id === sheetId ? updater(sheet) : sheet)),
      }))
    );
  };

  const handleApplySimilarSettings = () => {
    if (!activeSheet) return;
    const targetIdSet = new Set(similarTargets.map((item) => item.sheet.id));
    if (targetIdSet.size === 0) {
      setConfirmSimilarOpen(false);
      return;
    }

    const activeKeyIndex = activeSheet.columns.find((c) => c.id === activeSheet.keyColumnId)?.index;

    setFileDrafts((prev) =>
      prev.map((file) => ({
        ...file,
        sheets: file.sheets.map((sheet) => {
          if (!targetIdSet.has(sheet.id)) return sheet;
          const updated = updateSheetHeaderRow(sheet, activeSheet.headerRowIndex);
          const mappedKey =
            activeKeyIndex !== undefined
              ? updated.columns.find((c) => c.index === activeKeyIndex)?.id ?? null
              : null;
          return {
            ...updated,
            keyColumnId: mappedKey,
            confirmedByUser: true,
          };
        }),
      }))
    );

    setConfirmSimilarOpen(false);
  };

  const handleRemoveFile = (fileId: string) => {
    setConfirmSimilarOpen(false);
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

  const handleStartImport = async () => {
    if (counts.ready === 0 || counts.needsReview > 0 || isImporting) return;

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

  const canImport = !isImporting && !isParsingFiles && counts.ready > 0 && counts.needsReview === 0;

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
      title="Импорт источников — Import Review"
      description="Добавьте таблицы (.xlsx, .xls, .csv), проверьте только требующие внимания листы и подтвердите загрузку."
      popupClassName="h-[min(86vh,720px)] max-w-[1040px]"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      footer={
        <div className="flex w-full items-center justify-between gap-4 min-w-0">
          <div className="min-w-0 flex-1">
            {isImporting && progress ? (
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-1.5 w-36 shrink-0 overflow-hidden rounded-full bg-surface">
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
              <div className="truncate text-xs text-text-primary tabular-nums">
                Сохранено файлов: <span className="font-semibold">{commitResult.savedFileCount}</span>
                {' · '}листов: <span className="font-semibold">{commitResult.savedSheetCount}</span>
                {' · '}строк:{' '}
                <span className="font-semibold">
                  {commitResult.savedRowCount.toLocaleString('ru-RU')}
                </span>
                {commitResult.skippedSheetCount > 0 &&
                  ` · пропущено: ${commitResult.skippedSheetCount}`}
                {commitResult.errorCount > 0 && ` · ошибок: ${commitResult.errorCount}`}
              </div>
            ) : commitError ? (
              <div className="truncate text-xs text-[var(--status-danger-text)]">{commitError}</div>
            ) : (
              <div className="flex items-center gap-2 truncate text-xs text-text-secondary tabular-nums">
                <span>В импорт: {getPluralSheets(counts.ready)}</span>
                {counts.skipped > 0 && (
                  <>
                    <span className="text-text-muted">·</span>
                    <span>Пропущено: {counts.skipped}</span>
                  </>
                )}
                {counts.needsReview > 0 && (
                  <>
                    <span className="text-text-muted">·</span>
                    <span className="text-[var(--status-warning-text)]">
                      Требует проверки: {counts.needsReview}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isImporting ? (
              <Button
                variant="danger"
                onClick={() => abortControllerRef.current?.abort()}
              >
                Отменить импорт
              </Button>
            ) : commitResult ? (
              <Button variant="primary" onClick={closeImportDialog}>
                Готово
              </Button>
            ) : (
              <>
                <Button variant="ghost" onClick={closeImportDialog}>
                  Отмена
                </Button>
                <Button
                  variant="primary"
                  disabled={!canImport}
                  title={
                    counts.needsReview > 0
                      ? 'Сначала проверьте или пропустите листы со статусом «Требует проверки»'
                      : undefined
                  }
                  onClick={() => void handleStartImport()}
                >
                  Импортировать {getPluralSheets(counts.ready)}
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
          if (event.currentTarget === event.target) {
            setIsDragOverWindow(false);
          }
        }}
        onDrop={handleWindowDrop}
      >
        <input
          ref={fileInputRef}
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

        {/* Top session strip */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-panel-subtle px-4">
          <div className="flex min-w-0 items-center gap-2.5 text-xs text-text-secondary tabular-nums">
            <span className="truncate font-medium text-text-primary">
              Файлов: {counts.files} · Листов: {counts.sheets}
            </span>
            {isParsingFiles && (
              <span className="text-[11px] text-accent">Разбор файлов…</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-text-muted whitespace-nowrap">Папка назначения:</span>
              <div className="w-48">
                <Select
                  ariaLabel="Папка назначения для сессии импорта"
                  disabled={isImporting}
                  value={sessionFolderId ?? ROOT_FOLDER_VALUE}
                  onValueChange={(next) => {
                    setSessionFolderId(next === ROOT_FOLDER_VALUE ? null : next);
                  }}
                  options={folderOptions}
                  className="h-7 text-xs"
                />
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Добавить файлы</span>
            </Button>
          </div>
        </div>

        {/* Main body */}
        {fileDrafts.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6">
            <div className="flex w-full max-w-md flex-col items-center rounded-[var(--radius-lg)] border border-dashed border-border-strong bg-panel px-6 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-surface text-text-secondary">
                <Upload className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-text-bright">
                Выберите файлы или перетащите их сюда
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Поддерживаются книги Excel (.xlsx, .xls) и таблицы .csv. За один раз можно
                добавить сразу несколько файлов.
              </p>
              <Button
                variant="primary"
                size="md"
                className="mt-4"
                onClick={() => fileInputRef.current?.click()}
              >
                Выбрать файлы
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Compact left navigation: File -> Sheets */}
            <aside
              aria-label="Файлы и листы сессии импорта"
              className="flex w-[276px] shrink-0 flex-col border-r border-border-subtle bg-panel-subtle"
            >
              <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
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
                      <div className="group flex h-8 items-center gap-1 rounded-[var(--radius-sm)] px-1.5 hover:bg-surface/70">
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
                          className="focus-ring flex h-6 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-text-muted hover:text-text-primary"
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
                          onClick={() => {
                            if (file.status === 'error' && file.sheets.length === 0) {
                              setActiveSheetId(null);
                              setSelectedErrorFileId(file.id);
                              return;
                            }
                            setSelectedErrorFileId(null);
                            setExpandedFileIds((prev) => ({ ...prev, [file.id]: true }));
                            if (file.sheets[0]) {
                              setActiveSheetId(file.sheets[0].id);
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
                          <span className="truncate text-xs font-medium text-text-primary">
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
                          label={`Удалить файл ${file.displayName} из сессии`}
                          icon={<Trash2 className="h-3 w-3" />}
                          onClick={() => handleRemoveFile(file.id)}
                        />
                      </div>

                      {file.status === 'error' && file.sheets.length === 0 && (
                        <div className="ml-6 rounded-[var(--radius-xs)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-1 text-[11px] leading-snug text-[var(--status-danger-text)]">
                          {file.errorMessage}
                        </div>
                      )}

                      {isExpanded && file.sheets.length > 0 && (
                        <div className="ml-4 space-y-0.5 border-l border-border-subtle pl-2">
                          {file.sheets.map((sheet) => {
                            const status = getReviewSheetStatus(sheet);
                            const isSelected = activeSheetId === sheet.id;

                            return (
                              <div
                                key={sheet.id}
                                className={cn(
                                  'flex h-8 items-center justify-between gap-1.5 rounded-[var(--radius-sm)] px-2 transition-colors',
                                  isSelected
                                    ? 'bg-accent-subtle text-text-bright'
                                    : 'hover:bg-surface/60 text-text-primary'
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedErrorFileId(null);
                                    setActiveSheetId(sheet.id);
                                  }}
                                  className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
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

                                  <span className="flex shrink-0 items-center gap-1 text-[10px] font-medium whitespace-nowrap">
                                    {status === 'ready' && (
                                      <>
                                        <Check className="h-3 w-3 text-[var(--status-success-text)]" />
                                        <span className="text-[var(--status-success-text)]">
                                          Готов
                                        </span>
                                      </>
                                    )}
                                    {status === 'needs-review' && (
                                      <>
                                        <AlertTriangle className="h-3 w-3 text-[var(--status-warning-text)]" />
                                        <span className="text-[var(--status-warning-text)]">
                                          Проверка
                                        </span>
                                      </>
                                    )}
                                    {status === 'error' && (
                                      <>
                                        <AlertCircle className="h-3 w-3 text-[var(--status-danger-text)]" />
                                        <span className="text-[var(--status-danger-text)]">
                                          Ошибка
                                        </span>
                                      </>
                                    )}
                                    {status === 'skipped' && (
                                      <span className="text-text-muted">Пропущен</span>
                                    )}
                                  </span>
                                </button>

                                {status !== 'error' && (
                                  <IconButton
                                    size="xs"
                                    variant="ghost"
                                    disabled={isImporting}
                                    label={
                                      sheet.skipped
                                        ? `Вернуть лист ${sheet.sheetName}`
                                        : `Пропустить лист ${sheet.sheetName}`
                                    }
                                    icon={
                                      sheet.skipped ? (
                                        <RotateCcw className="h-3 w-3" />
                                      ) : (
                                        <SkipForward className="h-3 w-3" />
                                      )
                                    }
                                    onClick={() =>
                                      mutateSheet(sheet.id, (curr) => ({
                                        ...curr,
                                        skipped: !curr.skipped,
                                      }))
                                    }
                                  />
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
            </aside>

            {/* Right single active-sheet workspace */}
            <section
              aria-label="Предпросмотр активного листа"
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-panel"
            >
              {!activeSheet || !activeFile ? (
                <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center text-xs text-text-secondary">
                  {activeFile?.status === 'error' ? (
                    <div className="max-w-md space-y-2">
                      <AlertCircle className="mx-auto h-6 w-6 text-[var(--status-danger-text)]" />
                      <div className="font-semibold text-text-primary">{activeFile.displayName}</div>
                      <p className="text-[var(--status-danger-text)]">{activeFile.errorMessage}</p>
                    </div>
                  ) : (
                    'Выберите лист слева для просмотра и настройки структуры.'
                  )}
                </div>
              ) : activeSheet.errorMessage ? (
                <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
                  <div className="max-w-md space-y-2">
                    <AlertCircle className="mx-auto h-6 w-6 text-[var(--status-danger-text)]" />
                    <div className="text-sm font-semibold text-text-bright">
                      {activeFile.displayName} · {activeSheet.sheetName}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--status-danger-text)]">
                      {activeSheet.errorMessage}
                    </p>
                    <p className="text-xs text-text-muted">
                      Этот лист не будет загружен, но вы можете продолжить работу с остальными листами.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Active sheet metadata & controls bar */}
                  <div className="shrink-0 space-y-2 border-b border-border-subtle px-4 py-3">
                    <div className="flex items-center justify-between gap-3 min-w-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate text-xs font-semibold text-text-bright">
                            {activeFile.displayName}
                          </span>
                          <span className="text-text-muted">/</span>
                          <span className="truncate text-xs font-medium text-text-primary">
                            {activeSheet.sheetName}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-text-secondary tabular-nums">
                          <span>Строк: {activeSheet.rawRows.length}</span>
                          <span>·</span>
                          <span>Столбцов: {activeSheet.columnCount}</span>
                          <span>·</span>
                          <span>
                            {activeSheet.headerRowIndex === null
                              ? 'Режим: без заголовков'
                              : `Заголовки: строка ${activeSheet.headerRowIndex + 1}`}
                          </span>
                          <span>·</span>
                          <span>{activeSheet.confidenceReason}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {getReviewSheetStatus(activeSheet) === 'needs-review' && (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isImporting}
                            onClick={() =>
                              mutateSheet(activeSheet.id, (curr) => ({
                                ...curr,
                                confirmedByUser: true,
                              }))
                            }
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Подтвердить структуру</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          active={activeSheet.headerRowIndex === null}
                          disabled={isImporting}
                          onClick={() =>
                            mutateSheet(activeSheet.id, (curr) =>
                              updateSheetHeaderRow(
                                curr,
                                curr.headerRowIndex === null ? 0 : null
                              )
                            )
                          }
                        >
                          {activeSheet.headerRowIndex === null
                            ? 'Включить строку заголовков'
                            : 'Без заголовков'}
                        </Button>

                        {similarTargets.length > 0 && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isImporting}
                            onClick={() => setConfirmSimilarOpen((prev) => !prev)}
                          >
                            <CopyCheck className="h-3.5 w-3.5" />
                            <span>
                              Применить к похожим ({similarTargets.length})
                            </span>
                          </Button>
                        )}

                        {folders.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <FolderOpen className="h-3.5 w-3.5 text-text-muted" />
                            <div className="w-40">
                              <Select
                                ariaLabel={`Папка для файла ${activeFile.displayName}`}
                                disabled={isImporting}
                                value={
                                  activeFile.folderIdOverride === undefined
                                    ? INHERIT_FOLDER_VALUE
                                    : activeFile.folderIdOverride ?? ROOT_FOLDER_VALUE
                                }
                                onValueChange={(next) => {
                                  const nextOverride =
                                    next === INHERIT_FOLDER_VALUE
                                      ? undefined
                                      : next === ROOT_FOLDER_VALUE
                                        ? null
                                        : next;
                                  setFileDrafts((prev) =>
                                    prev.map((f) =>
                                      f.id === activeFile.id
                                        ? { ...f, folderIdOverride: nextOverride }
                                        : f
                                    )
                                  );
                                }}
                                options={[
                                  {
                                    value: INHERIT_FOLDER_VALUE,
                                    label: 'Папка сессии',
                                  },
                                  ...folderOptions,
                                ]}
                                className="h-7 text-[11px]"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <span className="text-[11px] text-text-muted">
                        Перетащите маркер или нажмите на номер строки для шапки · 🔑 задаёт ключ
                      </span>
                    </div>

                    {confirmSimilarOpen && similarTargets.length > 0 && (
                      <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-accent-border bg-accent-subtle px-3 py-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-text-bright">
                            Применить строку заголовков и ключевой столбец к {similarTargets.length}{' '}
                            листам?
                          </div>
                          <div className="truncate text-[11px] text-text-secondary">
                            Листы:{' '}
                            {similarTargets
                              .map((t) => `${t.fileName} / ${t.sheet.sheetName}`)
                              .join(', ')}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmSimilarOpen(false)}
                          >
                            Отмена
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={handleApplySimilarSettings}
                          >
                            Применить
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Interactive preview table with draggable/clickable header marker & row checkboxes */}
                  <div className="min-h-0 flex-1 overflow-auto">
                    <table className="w-max min-w-full border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-panel-subtle">
                        <tr className="h-8 border-b border-border-subtle">
                          <th
                            title="Маркер строки заголовков"
                            className="w-10 border-r border-border-subtle px-1.5 text-center font-medium text-text-muted"
                          >
                            Шапка
                          </th>
                          <th
                            title="Включить строку в импорт"
                            className="w-9 border-r border-border-subtle px-1.5 text-center font-medium text-text-muted"
                          >
                            Имп.
                          </th>
                          <th className="w-10 border-r border-border-subtle px-2 text-right font-mono text-[11px] font-medium text-text-muted">
                            #
                          </th>
                          {activeSheet.columns.map((col) => {
                            const isKey = activeSheet.keyColumnId === col.id;
                            return (
                              <th
                                key={col.id}
                                className={cn(
                                  'min-w-[130px] max-w-[220px] border-r border-border-subtle px-2 text-left font-medium',
                                  isKey ? 'bg-accent-subtle text-text-bright' : 'text-text-primary'
                                )}
                              >
                                <div className="flex items-center justify-between gap-1.5 min-w-0">
                                  <span
                                    className="truncate"
                                    title={
                                      col.originalHeader && col.originalHeader !== col.label
                                        ? `${col.label} (исходно: ${col.originalHeader})`
                                        : col.label
                                    }
                                  >
                                    {col.label}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isImporting}
                                    aria-pressed={isKey}
                                    aria-label={
                                      isKey
                                        ? `Снять ключевой столбец ${col.label}`
                                        : `Назначить ключевым столбец ${col.label}`
                                    }
                                    title={
                                      isKey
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
                                      'focus-ring inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] transition-colors',
                                      isKey
                                        ? 'bg-accent text-white'
                                        : 'text-text-muted hover:bg-surface hover:text-text-primary'
                                    )}
                                  >
                                    <KeyRound className="h-3 w-3" />
                                  </button>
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
                          const isEmpty = isRowCompletelyEmpty(row);
                          const isSummary = isLikelySummaryRow(row);

                          return (
                            <tr
                              key={rowIndex}
                              onDragOver={(event) => {
                                if (draggingHeaderMarker) {
                                  event.preventDefault();
                                }
                              }}
                              onDrop={(event) => {
                                if (!draggingHeaderMarker) return;
                                event.preventDefault();
                                setDraggingHeaderMarker(false);
                                mutateSheet(activeSheet.id, (curr) =>
                                  updateSheetHeaderRow(curr, rowIndex)
                                );
                              }}
                              className={cn(
                                'h-8 border-b border-border-subtle transition-colors',
                                isHeaderRow && 'bg-accent-subtle/75 font-medium',
                                (isBeforeHeader || isExcluded) && 'bg-surface/45 text-text-muted'
                              )}
                            >
                              {/* Draggable / clickable header row marker */}
                              <td className="border-r border-border-subtle px-1 text-center">
                                <button
                                  type="button"
                                  draggable={!isImporting}
                                  disabled={isImporting}
                                  aria-label={`Выбрать строку ${rowIndex + 1} как строку заголовков`}
                                  title={
                                    isHeaderRow
                                      ? 'Текущая строка заголовков (перетащите на другую строку)'
                                      : `Назначить строку ${rowIndex + 1} заголовками`
                                  }
                                  onDragStart={() => setDraggingHeaderMarker(true)}
                                  onDragEnd={() => setDraggingHeaderMarker(false)}
                                  onClick={() =>
                                    mutateSheet(activeSheet.id, (curr) =>
                                      updateSheetHeaderRow(curr, rowIndex)
                                    )
                                  }
                                  className={cn(
                                    'focus-ring inline-flex h-6 w-7 cursor-grab items-center justify-center rounded-[4px] active:cursor-grabbing',
                                    isHeaderRow
                                      ? 'bg-accent text-white'
                                      : 'text-text-muted hover:bg-surface hover:text-text-primary'
                                  )}
                                >
                                  <GripVertical className="h-3.5 w-3.5" />
                                </button>
                              </td>

                              {/* Row inclusion checkbox */}
                              <td className="border-r border-border-subtle px-1 text-center">
                                {isHeaderRow ? (
                                  <span className="text-[10px] font-semibold text-accent">
                                    Ш
                                  </span>
                                ) : isBeforeHeader ? (
                                  <span
                                    title="Строка выше заголовка не попадёт в импорт"
                                    className="text-[10px] text-text-muted"
                                  >
                                    —
                                  </span>
                                ) : (
                                  <input
                                    type="checkbox"
                                    disabled={isImporting}
                                    checked={!isExcluded}
                                    aria-label={`Включить строку ${rowIndex + 1} в импорт`}
                                    title={
                                      isExcluded
                                        ? isEmpty
                                          ? 'Пустая строка исключена (можно включить)'
                                          : isSummary
                                            ? 'Итоговая строка исключена (можно включить)'
                                            : 'Строка исключена вручную'
                                        : 'Строка войдёт в импорт'
                                    }
                                    onChange={() =>
                                      mutateSheet(activeSheet.id, (curr) => {
                                        const set = new Set(curr.excludedRowIndices);
                                        if (set.has(rowIndex)) {
                                          set.delete(rowIndex);
                                        } else {
                                          set.add(rowIndex);
                                        }
                                        return {
                                          ...curr,
                                          excludedRowIndices: Array.from(set),
                                          confirmedByUser: true,
                                        };
                                      })
                                    }
                                    className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent-default)]"
                                  />
                                )}
                              </td>

                              <td className="border-r border-border-subtle px-1 text-right font-mono text-[11px] tabular-nums text-text-muted">
                                <button
                                  type="button"
                                  disabled={isImporting}
                                  title={`Назначить строку ${rowIndex + 1} заголовками`}
                                  onClick={() =>
                                    mutateSheet(activeSheet.id, (curr) =>
                                      updateSheetHeaderRow(curr, rowIndex)
                                    )
                                  }
                                  className="focus-ring w-full cursor-pointer rounded-[3px] px-1 text-right hover:bg-surface hover:text-text-primary"
                                >
                                  {rowIndex + 1}
                                </button>
                              </td>

                              {activeSheet.columns.map((col) => {
                                const cellVal = row[col.index] ?? null;
                                const formatted = formatSourceCellDisplay(cellVal, col.detectedType);
                                return (
                                  <td
                                    key={col.id}
                                    className={cn(
                                      'max-w-[220px] truncate border-r border-border-subtle px-2',
                                      (isBeforeHeader || isExcluded) && 'line-through opacity-60',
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
                      <div className="border-t border-border-subtle bg-panel-subtle px-3 py-2 text-[11px] text-text-muted tabular-nums">
                        Показаны первые {PREVIEW_ROW_LIMIT} из {activeSheet.rawRows.length} строк
                        исходного листа.
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </Dialog>
  );
}
