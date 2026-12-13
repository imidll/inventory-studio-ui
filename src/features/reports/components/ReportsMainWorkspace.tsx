import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  FolderOpen,
  ListTree,
  MoreHorizontal,
  Printer,
  Save,
  Variable,
} from 'lucide-react';
import type { Project } from '@/entities/project/types';
import type { ReportEditorGroup, ReportsViewMode } from '@/entities/report/types';
import { MarkdownCodeEditor } from '@/features/reports/components/MarkdownCodeEditor';
import {
  SaveAsTemplateDialog,
  UnsavedReportTabDialog,
} from '@/features/reports/components/ReportTreeDialogs';
import {
  buildExportMarkdownContent,
  copyReportHtmlToClipboard,
  downloadReportMarkdown,
} from '@/features/reports/lib/exportReport';
import { renderReportPreview } from '@/features/reports/lib/markdownRenderer';
import {
  REPORT_VARIABLE_CATEGORY_LABELS,
  REPORT_VARIABLES,
  type ReportVariableCategory,
  type ReportVariableContext,
} from '@/features/reports/lib/variables';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
import { TabMenu, type TabMenuItem } from '@/features/workspace/TabMenu';
import {
  clearWorkspaceDragData,
  computeDropPlacement,
  getActiveWorkspaceDrag,
  readWorkspaceDragData,
  writeWorkspaceDragData,
  type DropPlacement,
} from '@/features/workspace/workspaceDrag';
import { WorkspaceDropOverlay } from '@/features/workspace/WorkspaceDropOverlay';
import { buildReportAuditSummary } from '@/features/audit/adapters/reportsContextAdapter';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';
import { Popover } from '@/shared/ui/Popover';
import { useAuditStore } from '@/store/auditStore';
import { useReportsStore } from '@/store/reportsStore';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

interface ReportsMainWorkspaceProps {
  project: Project;
}

const VIEW_MODE_CYCLE: Record<
  ReportsViewMode,
  {
    next: ReportsViewMode;
    label: string;
    icon: typeof Columns2;
  }
> = {
  split: {
    next: 'editor',
    label: 'Режим: Раздельно (переключить на «Редактор»)',
    icon: Columns2,
  },
  editor: {
    next: 'preview',
    label: 'Режим: Редактор (переключить на «Просмотр»)',
    icon: Code2,
  },
  preview: {
    next: 'split',
    label: 'Режим: Просмотр (переключить на «Раздельно»)',
    icon: Eye,
  },
};

const QUICK_BLOCK_SNIPPETS = [
  {
    id: 'blk-header',
    label: 'Заголовок отчёта',
    description: 'Заголовок H1 и дата формирования',
    text: '# Отчёт по проекту «{{project.name}}»\n\nДата формирования: {{report.date}}\n\n',
  },
  {
    id: 'blk-project-info',
    label: 'Сведения о проекте',
    description: 'Список с реквизитами проекта и отчёта',
    text: '## Сведения о проекте\n\n- Проект: **{{project.name}}**\n- Дата и время: {{report.datetime}}\n- Отправитель: {{report.sender}}\n- Получатель: {{report.recipient}}\n\n',
  },
  {
    id: 'blk-sources-table',
    label: 'Сводка источников',
    description: 'Таблица с файлами, листами и строками',
    text: '## Сводка источников\n\n| Показатель | Значение |\n| --- | --- |\n| Импортированных файлов | {{sources.files_count}} |\n| Наборов данных / листов | {{sources.datasets_count}} |\n| Всего строк | {{sources.rows_count}} |\n\n',
  },
  {
    id: 'blk-table',
    label: 'Таблица Markdown',
    description: 'Пустая таблица с двумя столбцами',
    text: '| Столбец 1 | Столбец 2 |\n| --- | --- |\n| Значение 1 | Значение 2 |\n',
  },
];

const CATEGORY_ORDER: ReportVariableCategory[] = ['project', 'report', 'sources', 'audit'];

const SPLIT_MIN_PANE_WIDTH = 240;
const SPLIT_MAX_PANE_WIDTH = 1200;
const SPLIT_MIN_RATIO = 0.22;
const SPLIT_MAX_RATIO = 0.78;

const GROUP_SPLITTER_SIZE = 8;

interface ReportEditorPaneProps {
  project: Project;
  group: ReportEditorGroup;
  isActiveGroup: boolean;
  canSplitSide: boolean;
  flexWeight?: number;
}

function ReportEditorPane({
  project,
  group,
  isActiveGroup,
  canSplitSide,
  flexWeight,
}: ReportEditorPaneProps) {
  const documents = useReportsStore((state) => state.documents);
  const editorGroups = useReportsStore((state) => state.editorGroups);
  const loading = useReportsStore((state) => state.loading);
  const defaultViewMode = useReportsStore((state) => state.viewMode);
  const draftContentByDocId = useReportsStore((state) => state.draftContentByDocId);
  const dirtyDocIds = useReportsStore((state) => state.dirtyDocIds);
  const pendingJump = useReportsStore((state) => state.pendingJump);
  const pendingInsert = useReportsStore((state) => state.pendingInsert);

  const setActiveGroup = useReportsStore((state) => state.setActiveGroup);
  const setGroupViewMode = useReportsStore((state) => state.setGroupViewMode);
  const selectTabInGroup = useReportsStore((state) => state.selectTabInGroup);
  const closeTabInGroup = useReportsStore((state) => state.closeTabInGroup);
  const closeOtherTabsInGroup = useReportsStore((state) => state.closeOtherTabsInGroup);
  const dropDocumentsToGroup = useReportsStore((state) => state.dropDocumentsToGroup);
  const discardDocumentDraft = useReportsStore((state) => state.discardDocumentDraft);
  const updateDraftContent = useReportsStore((state) => state.updateDraftContent);
  const saveDocument = useReportsStore((state) => state.saveDocument);
  const startInlineCreateDocument = useReportsStore((state) => state.startInlineCreateDocument);
  const saveAsTemplate = useReportsStore((state) => state.saveAsTemplate);
  const requestJumpToHeading = useReportsStore((state) => state.requestJumpToHeading);
  const clearPendingJump = useReportsStore((state) => state.clearPendingJump);
  const requestInsertSnippet = useReportsStore((state) => state.requestInsertSnippet);
  const clearPendingInsert = useReportsStore((state) => state.clearPendingInsert);

  const sourceFiles = useSourcesStore((state) => state.files);
  const sourceDatasets = useSourcesStore((state) => state.datasets);
  const sourceRowsCache = useSourcesStore((state) => state.rowsCache);
  const auditFindings = useAuditStore((state) => state.findings);
  const auditRuns = useAuditStore((state) => state.runs);

  const uiScale = useWorkspaceStore((state) => state.uiScale);

  const previewScrollRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  const [pendingCloseDocId, setPendingCloseDocId] = useState<string | null>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [variablesPopoverOpen, setVariablesPopoverOpen] = useState(false);
  const [outlinePopoverOpen, setOutlinePopoverOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [splitContainerWidth, setSplitContainerWidth] = useState(800);
  const [editorSplitRatio, setEditorSplitRatio] = useState(0.5);
  const [dropPlacement, setDropPlacement] = useState<DropPlacement | null>(null);

  const viewMode = group.viewMode ?? defaultViewMode;
  const openTabs = group.tabs;
  const activeDocument = useMemo(
    () => documents.find((d) => d.id === group.activeTabId) ?? null,
    [documents, group.activeTabId]
  );

  const activeDraft = activeDocument
    ? draftContentByDocId[activeDocument.id] ?? activeDocument.content
    : '';
  const isDirty = activeDocument ? Boolean(dirtyDocIds[activeDocument.id]) : false;

  useEffect(() => {
    const el = splitContainerRef.current;
    if (!el || viewMode !== 'split' || !activeDocument) return;

    const updateWidth = () => {
      const measured = el.clientWidth / (uiScale || 1);
      if (measured > 0) {
        setSplitContainerWidth(measured);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewMode, activeDocument, uiScale]);

  const minEditorWidth = Math.min(
    Math.max(SPLIT_MIN_PANE_WIDTH, Math.round(splitContainerWidth * SPLIT_MIN_RATIO)),
    Math.max(120, Math.floor(splitContainerWidth / 2))
  );
  const maxEditorWidth = Math.max(
    minEditorWidth,
    Math.min(
      SPLIT_MAX_PANE_WIDTH,
      Math.round(splitContainerWidth * SPLIT_MAX_RATIO),
      splitContainerWidth - minEditorWidth
    )
  );
  const clampedEditorWidth = Math.max(
    minEditorWidth,
    Math.min(maxEditorWidth, editorSplitRatio * splitContainerWidth)
  );
  const effectiveEditorRatio =
    splitContainerWidth > 0 ? clampedEditorWidth / splitContainerWidth : 0.5;

  // Debounced Markdown text for smooth live preview while typing
  const [debouncedDraftState, setDebouncedDraftState] = useState<{
    docId: string | null;
    content: string;
  }>({
    docId: activeDocument?.id ?? null,
    content: activeDraft,
  });

  useEffect(() => {
    const docId = activeDocument?.id ?? null;
    const timer = window.setTimeout(() => {
      setDebouncedDraftState({ docId, content: activeDraft });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [activeDocument?.id, activeDraft]);

  const effectivePreviewMarkdown =
    debouncedDraftState.docId === (activeDocument?.id ?? null)
      ? debouncedDraftState.content
      : activeDraft;

  const auditSummary = useMemo(
    () => buildReportAuditSummary(auditFindings, auditRuns),
    [auditFindings, auditRuns]
  );

  const variableContext = useMemo<ReportVariableContext>(() => {
    const readyDatasetFileIds = new Set(sourceDatasets.map((ds) => ds.fileId));
    const readyFilesCount = sourceFiles.filter(
      (f) => f.status === 'ready' && readyDatasetFileIds.has(f.id)
    ).length;
    const totalRows = sourceDatasets.reduce(
      (sum, ds) => sum + (sourceRowsCache[ds.id]?.length ?? ds.rowCount),
      0
    );

    return {
      projectName: project.name,
      sender: activeDocument?.sender,
      recipient: activeDocument?.recipient,
      filesCount: readyFilesCount,
      datasetsCount: sourceDatasets.length,
      rowsCount: totalRows,
      auditSummary,
    };
  }, [
    project.name,
    activeDocument?.sender,
    activeDocument?.recipient,
    sourceFiles,
    sourceDatasets,
    sourceRowsCache,
    auditSummary,
  ]);

  const renderedPreview = useMemo(
    () => renderReportPreview(effectivePreviewMarkdown, variableContext),
    [effectivePreviewMarkdown, variableContext]
  );

  const handleRequestCloseTab = (docId: string) => {
    const isOpenInOtherGroup = editorGroups.some(
      (g) => g.id !== group.id && g.tabs.some((t) => t.docId === docId)
    );
    if (dirtyDocIds[docId] && !isOpenInOtherGroup) {
      setPendingCloseDocId(docId);
      return;
    }
    closeTabInGroup(group.id, docId);
  };

  const pendingCloseDoc = useMemo(
    () => documents.find((d) => d.id === pendingCloseDocId) ?? null,
    [documents, pendingCloseDocId]
  );

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => {
      setActionNotice((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const insertTextIntoActiveDocument = (text: string) => {
    if (!activeDocument) return;
    if (viewMode === 'preview') {
      const separator = activeDraft.length > 0 && !activeDraft.endsWith('\n') ? '\n\n' : '';
      updateDraftContent(activeDocument.id, `${activeDraft}${separator}${text}`);
      return;
    }
    requestInsertSnippet(activeDocument.id, text);
  };

  const scrollPreviewToHeading = (headingId: string) => {
    const container = previewScrollRef.current;
    if (!container) return;
    const escapedId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(headingId)
        : headingId;
    const target = container.querySelector<HTMLElement>(`#${escapedId}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleOutlineClick = (headingId: string, lineNumber: number) => {
    if (!activeDocument) return;
    setOutlinePopoverOpen(false);
    if (viewMode !== 'preview') {
      requestJumpToHeading(activeDocument.id, lineNumber, headingId);
    }
    if (viewMode !== 'editor') {
      window.requestAnimationFrame(() => scrollPreviewToHeading(headingId));
    }
  };

  const tabItems = useMemo<TabMenuItem[]>(
    () =>
      openTabs.map((tab) => ({
        id: tab.docId,
        title: tab.title,
        isActive: activeDocument ? tab.docId === activeDocument.id : false,
        isDirty: Boolean(dirtyDocIds[tab.docId]),
        icon: <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />,
      })),
    [openTabs, activeDocument, dirtyDocIds]
  );

  const viewModeMeta = VIEW_MODE_CYCLE[viewMode];
  const ViewModeIcon = viewModeMeta.icon;

  const tabActions =
    openTabs.length > 0 && activeDocument ? (
      <>
        {actionNotice && (
          <span className="px-1 text-[0.6875rem] text-[var(--status-success-text)]">
            {actionNotice}
          </span>
        )}

        <Popover
          open={variablesPopoverOpen}
          onOpenChange={setVariablesPopoverOpen}
          align="end"
          title="Вставить переменную или блок"
          description="Токен вставляется в позицию курсора и подставляется при предпросмотре или экспорте."
          popupClassName="w-[22rem] p-3"
          trigger={
            <IconButton
              size="xs"
              variant="ghost"
              active={variablesPopoverOpen}
              tooltipSide="bottom"
              label="Переменные и блоки"
              className={cn(
                'rounded-[var(--radius-sm)]',
                !variablesPopoverOpen && 'text-text-muted hover:text-text-primary'
              )}
              icon={<Variable className="h-3.5 w-3.5" />}
            />
          }
        >
          <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {CATEGORY_ORDER.map((cat) => {
              const vars = REPORT_VARIABLES.filter((v) => v.category === cat);
              if (vars.length === 0) return null;
              return (
                <div key={cat} className="space-y-1">
                  <div className="px-1 text-[0.6875rem] text-text-muted">
                    {REPORT_VARIABLE_CATEGORY_LABELS[cat]}
                  </div>
                  <div className="space-y-0.5">
                    {vars.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        onClick={() => {
                          insertTextIntoActiveDocument(v.token);
                          setVariablesPopoverOpen(false);
                        }}
                        className="focus-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-xs)] px-2 py-1.5 text-left hover:bg-surface"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono text-[0.6875rem] text-accent">
                            {v.token}
                          </div>
                          <div className="truncate text-[0.6875rem] text-text-secondary">
                            {v.title}
                          </div>
                        </div>
                        {v.availability === 'stage4' && (
                          <span className="shrink-0 rounded-[var(--radius-xs)] border border-border-subtle bg-panel-subtle px-1.5 py-px text-[0.625rem] text-[var(--status-warning-text)]">
                            Этап 4
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="space-y-1 border-t border-border-subtle pt-2">
              <div className="px-1 text-[0.6875rem] text-text-muted">Заготовки блоков</div>
              {QUICK_BLOCK_SNIPPETS.map((blk) => (
                <button
                  key={blk.id}
                  type="button"
                  onClick={() => {
                    insertTextIntoActiveDocument(blk.text);
                    setVariablesPopoverOpen(false);
                  }}
                  className="focus-ring flex w-full cursor-pointer flex-col rounded-[var(--radius-xs)] px-2 py-1.5 text-left hover:bg-surface"
                >
                  <span className="truncate text-xs text-text-primary">{blk.label}</span>
                  <span className="truncate text-[0.6875rem] text-text-muted">
                    {blk.description}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </Popover>

        <Popover
          open={outlinePopoverOpen}
          onOpenChange={setOutlinePopoverOpen}
          align="end"
          title="Структура документа"
          description="Быстрый переход к заголовкам H1–H4."
          popupClassName="w-[19rem] p-3"
          trigger={
            <IconButton
              size="xs"
              variant="ghost"
              active={outlinePopoverOpen}
              tooltipSide="bottom"
              label="Структура документа"
              className={cn(
                'rounded-[var(--radius-sm)]',
                !outlinePopoverOpen && 'text-text-muted hover:text-text-primary'
              )}
              icon={<ListTree className="h-3.5 w-3.5" />}
            />
          }
        >
          {renderedPreview.outline.length === 0 ? (
            <div className="py-3 text-center text-xs text-text-muted">
              В документе пока нет заголовков (#–####).
            </div>
          ) : (
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {renderedPreview.outline.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOutlineClick(item.id, item.lineNumber)}
                  style={{ paddingLeft: `${(item.level - 1) * 0.75 + 0.5}rem` }}
                  className="focus-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-xs)] py-1.5 pr-2 text-left text-xs text-text-secondary hover:bg-surface hover:text-text-primary"
                >
                  <span className="min-w-0 flex-1 truncate">{item.text}</span>
                  <span className="shrink-0 font-mono text-[0.625rem] tabular-nums text-text-muted">
                    стр. {item.lineNumber}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Popover>

        <IconButton
          size="xs"
          variant="ghost"
          tooltipSide="bottom"
          label={viewModeMeta.label}
          onClick={() => setGroupViewMode(group.id, viewModeMeta.next)}
          className="rounded-[var(--radius-sm)] text-text-muted hover:text-text-primary"
          icon={<ViewModeIcon className="h-3.5 w-3.5" />}
        />

        <IconButton
          size="xs"
          variant="ghost"
          disabled={!isDirty}
          tooltipSide="bottom"
          label={
            isDirty ? 'Сохранить документ (Ctrl + S)' : 'Нет несохранённых изменений'
          }
          onClick={() => {
            void saveDocument(activeDocument.id).then((ok) => {
              if (ok) showNotice('Сохранено');
            });
          }}
          className="rounded-[var(--radius-sm)] text-text-muted hover:text-text-primary"
          icon={<Save className="h-3.5 w-3.5" />}
        />

        <Menu
          align="end"
          sideOffset={4}
          className="min-w-52 p-0.5"
          trigger={
            <button
              type="button"
              title="Действия с документом"
              aria-label="Действия с документом"
              className="focus-ring inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          }
        >
          <MenuItem
            icon={<BookmarkPlus className="h-3.5 w-3.5" />}
            onClick={() => setSaveTemplateOpen(true)}
          >
            Сохранить как шаблон
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            icon={<Download className="h-3.5 w-3.5" />}
            onClick={() => {
              const resolvedMd = buildExportMarkdownContent(
                activeDraft,
                variableContext,
                'resolved'
              );
              downloadReportMarkdown(activeDocument.name, resolvedMd);
              showNotice('Markdown экспортирован');
            }}
          >
            Скачать Markdown (с данными)
          </MenuItem>
          <MenuItem
            icon={<FileCode2 className="h-3.5 w-3.5" />}
            onClick={() => {
              const sourceMd = buildExportMarkdownContent(
                activeDraft,
                variableContext,
                'source'
              );
              downloadReportMarkdown(activeDocument.name, sourceMd);
              showNotice('Исходник .md скачан');
            }}
          >
            Скачать исходник (.md с токенами)
          </MenuItem>
          <MenuItem
            icon={<Copy className="h-3.5 w-3.5" />}
            onClick={() => {
              void copyReportHtmlToClipboard(renderedPreview.html).then((ok) => {
                showNotice(ok ? 'HTML скопирован' : 'Не удалось скопировать HTML');
              });
            }}
          >
            Копировать безопасный HTML
          </MenuItem>
          <MenuItem
            icon={<Printer className="h-3.5 w-3.5" />}
            onClick={() => {
              setActiveGroup(group.id);
              window.print();
            }}
          >
            Печать / Сохранить в PDF
          </MenuItem>
          {openTabs.length > 1 && (
            <>
              <MenuSeparator />
              <MenuItem
                icon={<Check className="h-3.5 w-3.5" />}
                onClick={() => closeOtherTabsInGroup(group.id, activeDocument.id)}
              >
                Закрыть остальные
              </MenuItem>
            </>
          )}
        </Menu>
      </>
    ) : undefined;

  const resolvePaneDropPlacement = (event: DragEvent<HTMLDivElement>): DropPlacement | null => {
    const payload = getActiveWorkspaceDrag();
    if (!payload || payload.section !== 'reports') return null;

    const rect = event.currentTarget.getBoundingClientRect();
    const allowSideSplit = openTabs.length > 0 && canSplitSide;
    const placement = computeDropPlacement(event.clientX, rect, allowSideSplit);

    if (payload.kind === 'tab' && payload.sourceGroupId === group.id) {
      if (placement === 'center' || openTabs.length <= 1 || !canSplitSide) {
        return null;
      }
    }

    return placement;
  };

  const handlePaneDragOver = (event: DragEvent<HTMLDivElement>) => {
    const placement = resolvePaneDropPlacement(event);
    if (!placement) {
      if (dropPlacement !== null) setDropPlacement(null);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect =
      getActiveWorkspaceDrag()?.kind === 'tab' ? 'move' : 'copy';
    if (dropPlacement !== placement) {
      setDropPlacement(placement);
    }
  };

  const handlePaneDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropPlacement(null);
    }
  };

  const handlePaneDrop = (event: DragEvent<HTMLDivElement>) => {
    const payload = readWorkspaceDragData(event);
    const placement = resolvePaneDropPlacement(event);
    setDropPlacement(null);
    clearWorkspaceDragData();

    if (!payload || payload.section !== 'reports' || !placement) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const docIds = payload.kind === 'tab' ? [payload.docId] : payload.docIds;
    const sourceGroupId = payload.kind === 'tab' ? payload.sourceGroupId : undefined;
    dropDocumentsToGroup(docIds, group.id, placement, sourceGroupId);
  };

  return (
    <div
      style={flexWeight !== undefined ? { flex: `${flexWeight} 1 0%` } : undefined}
      onMouseDownCapture={() => setActiveGroup(group.id)}
      onFocusCapture={() => setActiveGroup(group.id)}
      className={cn(
        'relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-border-subtle bg-panel shadow-[var(--shadow-sm)]',
        flexWeight === undefined && 'flex-1'
      )}
    >
      <TabMenu
        ariaLabel="Открытые документы отчётов"
        items={tabItems}
        actions={tabActions}
        onSelect={(docId) => selectTabInGroup(group.id, docId)}
        onClose={handleRequestCloseTab}
        onTabDragStart={(event, docId) => {
          event.dataTransfer.effectAllowed = 'copyMove';
          event.dataTransfer.setData('text/plain', docId);
          writeWorkspaceDragData(event, {
            section: 'reports',
            kind: 'tab',
            docId,
            sourceGroupId: group.id,
          });
        }}
        onTabDragEnd={clearWorkspaceDragData}
        canAcceptDrop={() => {
          const payload = getActiveWorkspaceDrag();
          return Boolean(
            payload &&
              payload.section === 'reports' &&
              !(payload.kind === 'tab' && payload.sourceGroupId === group.id)
          );
        }}
        onTabBarDrop={(event) => {
          const payload = readWorkspaceDragData(event);
          clearWorkspaceDragData();
          if (!payload || payload.section !== 'reports') return;
          const docIds = payload.kind === 'tab' ? [payload.docId] : payload.docIds;
          const sourceGroupId = payload.kind === 'tab' ? payload.sourceGroupId : undefined;
          dropDocumentsToGroup(docIds, group.id, 'center', sourceGroupId);
        }}
      />

      <div
        onDragOver={handlePaneDragOver}
        onDragLeave={handlePaneDragLeave}
        onDrop={handlePaneDrop}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        <WorkspaceDropOverlay placement={dropPlacement} />

        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-text-muted">
            Загрузка документов…
          </div>
        ) : !activeDocument || openTabs.length === 0 ? (
          documents.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
              <div className="max-w-sm space-y-3">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                  <FileCode2 className="h-[1.125rem] w-[1.125rem]" />
                </div>
                <div className="space-y-1">
                  <h1 className="text-sm text-text-primary">Нет созданных документов</h1>
                  <p className="text-xs leading-relaxed text-text-secondary">
                    Создайте новый Markdown-документ или выберите готовый шаблон на панели слева.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="primary" size="sm" onClick={() => startInlineCreateDocument(null)}>
                    Новый документ
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
              <div className="max-w-sm space-y-2">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                  <FolderOpen className="h-[1.125rem] w-[1.125rem]" />
                </div>
                <h1 className="text-sm text-text-primary">Выберите документ отчёта</h1>
                <p className="text-xs leading-relaxed text-text-secondary">
                  Откройте Markdown-документ в проводнике слева или перетащите его в эту область.
                </p>
              </div>
            </div>
          )
        ) : (
          <>
            {/* Main split / single editor + preview workspace */}
            <div
              ref={splitContainerRef}
              className="flex min-h-0 min-w-0 flex-1 overflow-hidden"
            >
              {viewMode !== 'preview' && (
                <div
                  style={
                    viewMode === 'split'
                      ? { width: `${effectiveEditorRatio * 100}%` }
                      : undefined
                  }
                  className={cn(
                    'flex min-h-0 min-w-0 flex-col overflow-hidden',
                    viewMode === 'split'
                      ? 'shrink-0 border-r border-border-subtle'
                      : 'flex-1'
                  )}
                >
                  <MarkdownCodeEditor
                    docId={activeDocument.id}
                    value={activeDraft}
                    variableContext={variableContext}
                    pendingJump={pendingJump}
                    pendingInsert={pendingInsert}
                    onChange={(nextVal) => updateDraftContent(activeDocument.id, nextVal)}
                    onJumpHandled={clearPendingJump}
                    onInsertHandled={clearPendingInsert}
                  />
                </div>
              )}

              {viewMode === 'split' && (
                <PanelSplitter
                  orientation="vertical"
                  label="Изменить ширину редактора и предпросмотра"
                  value={clampedEditorWidth}
                  min={minEditorWidth}
                  max={maxEditorWidth}
                  className="z-10 -mx-1"
                  onResize={(nextWidth) => {
                    const clamped = Math.max(minEditorWidth, Math.min(maxEditorWidth, nextWidth));
                    if (splitContainerWidth > 0) {
                      setEditorSplitRatio(clamped / splitContainerWidth);
                    }
                  }}
                />
              )}

              <div
                id={isActiveGroup ? 'reports-print-root' : undefined}
                ref={previewScrollRef}
                lang="ru"
                className={cn(
                  'min-h-0 min-w-0 bg-panel',
                  viewMode === 'editor'
                    ? 'hidden print:block'
                    : 'flex flex-1 flex-col overflow-y-auto'
                )}
              >
                {(renderedPreview.reservedAuditTokens.length > 0 ||
                  renderedPreview.unknownTokens.length > 0) && (
                  <div className="flex shrink-0 items-start gap-2 border-b border-border-subtle bg-panel-subtle px-5 py-2 text-[0.6875rem] leading-relaxed text-text-secondary print:hidden">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
                    <div className="min-w-0 space-y-0.5">
                      {renderedPreview.reservedAuditTokens.length > 0 && (
                        <div>
                          Переменные{' '}
                          <span className="font-mono">
                            {renderedPreview.reservedAuditTokens.join(', ')}
                          </span>{' '}
                          — данные станут доступны после реализации панели «Аудит».
                        </div>
                      )}
                      {renderedPreview.unknownTokens.length > 0 && (
                        <div>
                          Неизвестные токены оставлены без замены:{' '}
                          <span className="font-mono">{renderedPreview.unknownTokens.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {effectivePreviewMarkdown.trim().length === 0 ? (
                  <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-text-muted print:hidden">
                    Документ пока пуст. Начните ввод Markdown в редакторе или вставьте заготовку через меню «Переменные».
                  </div>
                ) : (
                  <article
                    aria-label="Предпросмотр документа"
                    className="reports-markdown-preview mx-auto w-full max-w-[48rem] px-6 py-6"
                    dangerouslySetInnerHTML={{ __html: renderedPreview.html }}
                  />
                )}
              </div>
            </div>

            <UnsavedReportTabDialog
              docName={pendingCloseDoc?.name ?? null}
              onCancel={() => setPendingCloseDocId(null)}
              onDiscard={() => {
                if (pendingCloseDocId) {
                  discardDocumentDraft(pendingCloseDocId);
                  closeTabInGroup(group.id, pendingCloseDocId);
                }
                setPendingCloseDocId(null);
              }}
              onSaveAndClose={() => {
                if (pendingCloseDocId) {
                  const targetId = pendingCloseDocId;
                  setPendingCloseDocId(null);
                  void saveDocument(targetId).then((ok) => {
                    if (ok) closeTabInGroup(group.id, targetId);
                  });
                } else {
                  setPendingCloseDocId(null);
                }
              }}
            />

            <SaveAsTemplateDialog
              open={saveTemplateOpen}
              defaultName={activeDocument.name}
              onOpenChange={setSaveTemplateOpen}
              onSubmit={({ name, description }) => {
                void saveAsTemplate(activeDocument.id, name, description).then((created) => {
                  if (created) showNotice('Шаблон сохранён');
                });
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

export function ReportsMainWorkspace({ project }: ReportsMainWorkspaceProps) {
  const editorGroups = useReportsStore((state) => state.editorGroups);
  const activeGroupId = useReportsStore((state) => state.activeGroupId);
  const uiScale = useWorkspaceStore((state) => state.uiScale);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(1000);
  const [groupWeights, setGroupWeights] = useState<Record<string, number>>({});

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el || editorGroups.length <= 1) return;

    const updateWidth = () => {
      const measured = el.clientWidth / (uiScale || 1);
      if (measured > 0) {
        setWorkspaceWidth(measured);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [editorGroups.length, uiScale]);

  const groupFractions = useMemo(() => {
    if (editorGroups.length <= 1) return [1];
    const weights = editorGroups.map((g) => groupWeights[g.id] ?? 1);
    const total = weights.reduce((sum, w) => sum + w, 0) || 1;
    return weights.map((w) => w / total);
  }, [editorGroups, groupWeights]);

  const splitterCount = Math.max(0, editorGroups.length - 1);
  const availableWidth = Math.max(200, workspaceWidth - splitterCount * GROUP_SPLITTER_SIZE);

  const handleResizeBoundary = (leftIndex: number, nextLeftPx: number) => {
    const leftGroup = editorGroups[leftIndex];
    const rightGroup = editorGroups[leftIndex + 1];
    if (!leftGroup || !rightGroup || availableWidth <= 0) return;

    const leftFrac = groupFractions[leftIndex] ?? 0.5;
    const rightFrac = groupFractions[leftIndex + 1] ?? 0.5;
    const pairPx = (leftFrac + rightFrac) * availableWidth;
    const minPanePx = Math.min(200, Math.floor(pairPx * 0.35));
    const maxPanePx = Math.max(minPanePx, pairPx - minPanePx);

    const clampedLeftPx = Math.max(minPanePx, Math.min(maxPanePx, nextLeftPx));
    const clampedRightPx = pairPx - clampedLeftPx;

    const nextWeights: Record<string, number> = {};
    editorGroups.forEach((g, idx) => {
      if (idx === leftIndex) {
        nextWeights[g.id] = clampedLeftPx / availableWidth;
      } else if (idx === leftIndex + 1) {
        nextWeights[g.id] = clampedRightPx / availableWidth;
      } else {
        nextWeights[g.id] = groupFractions[idx] ?? 1 / editorGroups.length;
      }
    });
    setGroupWeights(nextWeights);
  };

  return (
    <div
      ref={workspaceRef}
      className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
    >
      {editorGroups.map((group, idx) => {
        const hasMultiple = editorGroups.length > 1;
        const leftFrac = groupFractions[idx] ?? 1 / editorGroups.length;
        const rightFrac = groupFractions[idx + 1] ?? 1 / editorGroups.length;
        const pairPx = (leftFrac + rightFrac) * availableWidth;
        const minPanePx = Math.min(200, Math.floor(pairPx * 0.35));
        const maxPanePx = Math.max(minPanePx, pairPx - minPanePx);

        return (
          <Fragment key={group.id}>
            <ReportEditorPane
              project={project}
              group={group}
              isActiveGroup={group.id === activeGroupId}
              canSplitSide={!hasMultiple}
              flexWeight={hasMultiple ? leftFrac : undefined}
            />
            {idx < editorGroups.length - 1 && (
              <PanelSplitter
                orientation="vertical"
                label="Изменить ширину областей документов"
                value={leftFrac * availableWidth}
                min={minPanePx}
                max={maxPanePx}
                onResize={(nextPx) => handleResizeBoundary(idx, nextPx)}
              />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
