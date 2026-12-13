import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Folder, SlidersHorizontal } from 'lucide-react';
import type { Project } from '@/entities/project/types';
import {
  formatReportTimestamp,
  type ReportDocument,
  type ReportFolder,
} from '@/entities/report/types';
import {
  resolveReportVariables,
  type ReportVariableContext,
} from '@/features/reports/lib/variables';
import { buildReportAuditSummary } from '@/features/audit/adapters/reportsContextAdapter';
import { cn } from '@/shared/lib/cn';
import { Input } from '@/shared/ui/Input';
import { useAuditStore } from '@/store/auditStore';
import { useReportsStore } from '@/store/reportsStore';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface ReportsInspectorProps {
  project: Project;
}

function countDocumentStats(content: string): {
  lines: number;
  words: number;
  chars: number;
} {
  if (!content) {
    return { lines: 0, words: 0, chars: 0 };
  }
  const lines = content.split(/\r?\n/).length;
  const words = content
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
  return {
    lines,
    words,
    chars: content.length,
  };
}

function buildFolderPath(
  folderId: string | null,
  foldersById: Map<string, ReportFolder>
): string {
  if (!folderId) return 'Корень отчётов';
  const parts: string[] = [];
  let cursor: string | null = folderId;
  let guard = 0;
  while (cursor && guard < 20) {
    const folder = foldersById.get(cursor);
    if (!folder) break;
    parts.unshift(folder.name);
    cursor = folder.parentId;
    guard += 1;
  }
  return parts.length > 0 ? parts.join(' / ') : 'Корень отчётов';
}

interface DocumentInspectorContentProps {
  project: Project;
  doc: ReportDocument;
  foldersById: Map<string, ReportFolder>;
  draftContent: string;
  isDirty: boolean;
  wordWrap: boolean;
  onUpdateMetadata: (
    docId: string,
    patch: { sender?: string; recipient?: string }
  ) => Promise<void>;
}

function DocumentInspectorContent({
  project,
  doc,
  foldersById,
  draftContent,
  isDirty,
  wordWrap,
  onUpdateMetadata,
}: DocumentInspectorContentProps) {
  const sourceFiles = useSourcesStore((state) => state.files);
  const sourceDatasets = useSourcesStore((state) => state.datasets);
  const sourceRowsCache = useSourcesStore((state) => state.rowsCache);
  const auditFindings = useAuditStore((state) => state.findings);
  const auditRuns = useAuditStore((state) => state.runs);

  const [sender, setSender] = useState(doc.sender ?? '');
  const [recipient, setRecipient] = useState(doc.recipient ?? '');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const scheduleMetadataSave = (patch: { sender?: string; recipient?: string }) => {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void onUpdateMetadata(doc.id, patch);
    }, 240);
  };

  const flushMetadataSave = (patch: { sender?: string; recipient?: string }) => {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    void onUpdateMetadata(doc.id, patch);
  };

  const stats = useMemo(() => countDocumentStats(draftContent), [draftContent]);
  const folderPath = useMemo(
    () => buildFolderPath(doc.folderId, foldersById),
    [doc.folderId, foldersById]
  );

  const auditSummary = useMemo(
    () => buildReportAuditSummary(auditFindings, auditRuns),
    [auditFindings, auditRuns]
  );

  const variableSummary = useMemo(() => {
    const readyDatasetFileIds = new Set(sourceDatasets.map((ds) => ds.fileId));
    const readyFilesCount = sourceFiles.filter(
      (f) => f.status === 'ready' && readyDatasetFileIds.has(f.id)
    ).length;
    const totalRows = sourceDatasets.reduce(
      (sum, ds) => sum + (sourceRowsCache[ds.id]?.length ?? ds.rowCount),
      0
    );
    const ctx: ReportVariableContext = {
      projectName: project.name,
      sender,
      recipient,
      filesCount: readyFilesCount,
      datasetsCount: sourceDatasets.length,
      rowsCount: totalRows,
      auditSummary,
    };
    return resolveReportVariables(draftContent, ctx, 'preview').items;
  }, [
    project.name,
    sender,
    recipient,
    draftContent,
    sourceFiles,
    sourceDatasets,
    sourceRowsCache,
    auditSummary,
  ]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4">
      <div className="flex items-start gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle text-accent">
          <FileText className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div
            className={cn(
              'text-xs text-text-primary',
              wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
            )}
            title={doc.name}
          >
            {doc.name}
          </div>
          <div
            className={cn(
              'mt-0.5 text-[0.6875rem] text-text-muted',
              wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate'
            )}
            title={folderPath}
          >
            Документ Markdown · {folderPath}
          </div>
        </div>
      </div>

      <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-text-muted">Состояние</dt>
          <dd
            className={cn(
              'text-[0.6875rem]',
              isDirty ? 'text-accent' : 'text-text-primary'
            )}
          >
            {isDirty ? 'Не сохранено' : 'Сохранено'}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-text-muted">Строк</dt>
          <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
            {stats.lines.toLocaleString('ru-RU')}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-text-muted">Слов</dt>
          <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
            {stats.words.toLocaleString('ru-RU')}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-text-muted">Символов</dt>
          <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
            {stats.chars.toLocaleString('ru-RU')}
          </dd>
        </div>
        <div className="flex justify-between gap-2 border-t border-border-subtle pt-1.5">
          <dt className="text-text-muted">Создан</dt>
          <dd className="text-right text-[0.6875rem] tabular-nums text-text-primary">
            {formatReportTimestamp(doc.createdAt)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-text-muted">Изменён</dt>
          <dd className="text-right text-[0.6875rem] tabular-nums text-text-primary">
            {formatReportTimestamp(doc.updatedAt)}
          </dd>
        </div>
      </dl>

      <div className="space-y-2">
        <div className="text-[0.6875rem] text-text-muted uppercase tracking-wide">
          Реквизиты документа
        </div>

        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5">
          <div className="space-y-1">
            <label
              htmlFor="report-inspector-sender"
              className="block text-[0.6875rem] text-text-secondary"
            >
              Отправитель (<span className="font-mono">{'{{report.sender}}'}</span>)
            </label>
            <Input
              id="report-inspector-sender"
              value={sender}
              maxLength={160}
              placeholder="Необязательно"
              onValueChange={(next) => {
                const clean = next.replace(/[\r\n]+/g, ' ').slice(0, 160);
                setSender(clean);
                scheduleMetadataSave({ sender: clean });
              }}
              onBlur={() => flushMetadataSave({ sender })}
              className="h-7 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="report-inspector-recipient"
              className="block text-[0.6875rem] text-text-secondary"
            >
              Получатель (<span className="font-mono">{'{{report.recipient}}'}</span>)
            </label>
            <Input
              id="report-inspector-recipient"
              value={recipient}
              maxLength={160}
              placeholder="Необязательно"
              onValueChange={(next) => {
                const clean = next.replace(/[\r\n]+/g, ' ').slice(0, 160);
                setRecipient(clean);
                scheduleMetadataSave({ recipient: clean });
              }}
              onBlur={() => flushMetadataSave({ recipient })}
              className="h-7 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[0.6875rem] text-text-muted uppercase tracking-wide">
          Переменные ({variableSummary.length})
        </div>
        {variableSummary.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle px-2.5 py-2 text-[0.6875rem] text-text-muted">
            Токены переменных в тексте пока не используются.
          </div>
        ) : (
          <div className="divide-y divide-border-subtle overflow-hidden rounded-[var(--radius-md)] border border-border-subtle">
            {variableSummary.map((item) => (
              <div
                key={item.key}
                className="flex flex-col gap-0.5 bg-panel px-2.5 py-2 text-xs"
              >
                <div className="truncate font-mono text-[0.6875rem] text-accent">
                  {item.token}
                </div>
                <div
                  className={cn(
                    'text-[0.6875rem]',
                    wordWrap ? 'whitespace-normal break-words leading-snug' : 'truncate',
                    item.status === 'resolved'
                      ? 'text-text-primary'
                      : 'text-[var(--status-warning-text)]'
                  )}
                  title={item.displayValue}
                >
                  {item.displayValue || '—'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ReportsInspector({ project }: ReportsInspectorProps) {
  const folders = useReportsStore((state) => state.folders);
  const documents = useReportsStore((state) => state.documents);
  const selection = useReportsStore((state) => state.selection);
  const activeTabId = useReportsStore((state) => state.activeTabId);
  const draftContentByDocId = useReportsStore((state) => state.draftContentByDocId);
  const dirtyDocIds = useReportsStore((state) => state.dirtyDocIds);
  const updateDocumentMetadata = useReportsStore((state) => state.updateDocumentMetadata);
  const wordWrap = useWorkspaceStore((state) => state.wordWrap);

  const foldersById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const inspectedDocument = useMemo(() => {
    if (selection.type === 'document') {
      return documents.find((d) => d.id === selection.docId) ?? null;
    }
    if (selection.type === 'none' && activeTabId) {
      return documents.find((d) => d.id === activeTabId) ?? null;
    }
    return null;
  }, [selection, activeTabId, documents]);

  const inspectedFolder = useMemo(() => {
    if (selection.type !== 'folder') return null;
    return folders.find((f) => f.id === selection.folderId) ?? null;
  }, [selection, folders]);

  if (inspectedDocument) {
    return (
      <DocumentInspectorContent
        key={inspectedDocument.id}
        project={project}
        doc={inspectedDocument}
        foldersById={foldersById}
        draftContent={draftContentByDocId[inspectedDocument.id] ?? inspectedDocument.content}
        isDirty={Boolean(dirtyDocIds[inspectedDocument.id])}
        wordWrap={wordWrap}
        onUpdateMetadata={updateDocumentMetadata}
      />
    );
  }

  if (inspectedFolder) {
    const childFoldersCount = folders.filter((f) => f.parentId === inspectedFolder.id).length;
    const childDocsCount = documents.filter((d) => d.folderId === inspectedFolder.id).length;
    const pathChain = buildFolderPath(inspectedFolder.id, foldersById);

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
              title={inspectedFolder.name}
            >
              {inspectedFolder.name}
            </div>
            <div className="mt-0.5 text-[0.6875rem] text-text-muted">Папка отчётов</div>
          </div>
        </div>

        <dl className="space-y-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Вложенных папок</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {childFoldersCount}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Документов</dt>
            <dd className="font-mono text-[0.6875rem] tabular-nums text-text-primary">
              {childDocsCount}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Создана</dt>
            <dd className="text-right text-[0.6875rem] tabular-nums text-text-primary">
              {formatReportTimestamp(inspectedFolder.createdAt)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Изменена</dt>
            <dd className="text-right text-[0.6875rem] tabular-nums text-text-primary">
              {formatReportTimestamp(inspectedFolder.updatedAt)}
            </dd>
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

  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto px-4 py-5 text-center">
      <div className="m-auto flex flex-col items-center">
        <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
          <SlidersHorizontal className="h-[1.125rem] w-[1.125rem]" />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-text-secondary">
          Выберите документ или папку в проводнике, чтобы просмотреть свойства и реквизиты.
        </p>
      </div>
    </div>
  );
}
