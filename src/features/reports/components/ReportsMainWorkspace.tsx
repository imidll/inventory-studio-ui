import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type WheelEvent,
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
  X,
} from 'lucide-react';
import type { Project } from '@/entities/project/types';
import type { OpenReportTab, ReportsViewMode } from '@/entities/report/types';
import { MarkdownCodeEditor } from '@/features/reports/components/MarkdownCodeEditor';
import {
  CreateFromTemplateDialog,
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
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Menu, MenuItem, MenuSeparator } from '@/shared/ui/Menu';
import { Popover } from '@/shared/ui/Popover';
import { useReportsStore } from '@/store/reportsStore';
import { useSourcesStore } from '@/store/sourcesStore';

interface ReportsMainWorkspaceProps {
  project: Project;
}

const VIEW_MODE_ITEMS: Array<{
  value: ReportsViewMode;
  label: string;
  title: string;
  icon: typeof Columns2;
}> = [
  {
    value: 'split',
    label: 'Раздельно',
    title: 'Редактор и предпросмотр рядом',
    icon: Columns2,
  },
  {
    value: 'editor',
    label: 'Редактор',
    title: 'Только исходный Markdown',
    icon: Code2,
  },
  {
    value: 'preview',
    label: 'Просмотр',
    title: 'Только отрендеренный документ',
    icon: Eye,
  },
];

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

interface ReportTabItemProps {
  tab: OpenReportTab;
  isActive: boolean;
  isDirty: boolean;
  onSelect: () => void;
  onClose: () => void;
  onCloseOthers: () => void;
}

function ReportTabItem({
  tab,
  isActive,
  isDirty,
  onSelect,
  onClose,
  onCloseOthers,
}: ReportTabItemProps) {
  return (
    <div
      role="presentation"
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
        }
      }}
      onAuxClick={(event: ReactMouseEvent) => {
        if (event.button === 1) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onCloseOthers();
      }}
      className={cn(
        'group flex h-9 max-w-[14.375rem] min-w-[7.5rem] shrink-0 items-center gap-1.5 border-r border-border-subtle px-2.5',
        isActive
          ? 'bg-panel text-text-primary shadow-[inset_0_-2px_0_0_var(--accent-default)]'
          : 'bg-panel-subtle text-text-muted hover:bg-surface/65 hover:text-text-secondary'
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        title={`${tab.title}${isDirty ? ' (есть несохранённые изменения — Ctrl + S)' : ''}`}
        onClick={onSelect}
        className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
      >
        <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
        <span className="truncate text-xs">{tab.title}</span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label={
          isDirty
            ? `Есть несохранённые изменения в ${tab.title} — закрыть вкладку`
            : `Закрыть вкладку ${tab.title}`
        }
        title={
          isDirty ? 'Есть несохранённые изменения (Ctrl + S) · Закрыть' : 'Закрыть вкладку'
        }
        className="focus-ring group/close flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
      >
        {isDirty ? (
          <>
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-accent group-hover/close:hidden"
            />
            <X className="hidden h-3 w-3 group-hover/close:block" />
          </>
        ) : (
          <X className="h-3 w-3 opacity-70 group-hover:opacity-100" />
        )}
      </button>
    </div>
  );
}

export function ReportsMainWorkspace({ project }: ReportsMainWorkspaceProps) {
  const documents = useReportsStore((state) => state.documents);
  const folders = useReportsStore((state) => state.folders);
  const templates = useReportsStore((state) => state.templates);
  const openTabs = useReportsStore((state) => state.openTabs);
  const activeTabId = useReportsStore((state) => state.activeTabId);
  const loading = useReportsStore((state) => state.loading);
  const viewMode = useReportsStore((state) => state.viewMode);
  const draftContentByDocId = useReportsStore((state) => state.draftContentByDocId);
  const dirtyDocIds = useReportsStore((state) => state.dirtyDocIds);
  const pendingJump = useReportsStore((state) => state.pendingJump);
  const pendingInsert = useReportsStore((state) => state.pendingInsert);

  const selectTab = useReportsStore((state) => state.selectTab);
  const closeTab = useReportsStore((state) => state.closeTab);
  const closeOtherTabs = useReportsStore((state) => state.closeOtherTabs);
  const discardDocumentDraft = useReportsStore((state) => state.discardDocumentDraft);
  const setViewMode = useReportsStore((state) => state.setViewMode);
  const updateDraftContent = useReportsStore((state) => state.updateDraftContent);
  const saveDocument = useReportsStore((state) => state.saveDocument);
  const createDocument = useReportsStore((state) => state.createDocument);
  const startInlineCreateDocument = useReportsStore((state) => state.startInlineCreateDocument);
  const saveAsTemplate = useReportsStore((state) => state.saveAsTemplate);
  const deleteTemplate = useReportsStore((state) => state.deleteTemplate);
  const requestJumpToHeading = useReportsStore((state) => state.requestJumpToHeading);
  const clearPendingJump = useReportsStore((state) => state.clearPendingJump);
  const requestInsertSnippet = useReportsStore((state) => state.requestInsertSnippet);
  const clearPendingInsert = useReportsStore((state) => state.clearPendingInsert);

  const sourceFiles = useSourcesStore((state) => state.files);
  const sourceDatasets = useSourcesStore((state) => state.datasets);
  const sourceRowsCache = useSourcesStore((state) => state.rowsCache);

  const previewScrollRef = useRef<HTMLDivElement>(null);

  const [pendingCloseDocId, setPendingCloseDocId] = useState<string | null>(null);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [variablesPopoverOpen, setVariablesPopoverOpen] = useState(false);
  const [outlinePopoverOpen, setOutlinePopoverOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const activeDocument = useMemo(
    () => documents.find((d) => d.id === activeTabId) ?? null,
    [documents, activeTabId]
  );

  const activeDraft = activeDocument
    ? draftContentByDocId[activeDocument.id] ?? activeDocument.content
    : '';
  const isDirty = activeDocument ? Boolean(dirtyDocIds[activeDocument.id]) : false;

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
    };
  }, [
    project.name,
    activeDocument?.sender,
    activeDocument?.recipient,
    sourceFiles,
    sourceDatasets,
    sourceRowsCache,
  ]);

  const renderedPreview = useMemo(
    () => renderReportPreview(effectivePreviewMarkdown, variableContext),
    [effectivePreviewMarkdown, variableContext]
  );

  const handleRequestCloseTab = (docId: string) => {
    if (dirtyDocIds[docId]) {
      setPendingCloseDocId(docId);
      return;
    }
    closeTab(docId);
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

  const handleTabBarWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (event.deltaY !== 0) {
      event.currentTarget.scrollLeft += event.deltaY;
    }
  };

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {/* Open documents tab bar matching SourcesMainWorkspace */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-subtle bg-panel-subtle">
        <div
          role="tablist"
          aria-label="Открытые документы отчётов"
          onWheel={handleTabBarWheel}
          className="no-scrollbar flex h-full min-w-0 flex-1 items-center overflow-x-auto"
        >
          {openTabs.length === 0 ? (
            <div className="px-3.5 text-xs text-text-muted">Нет открытых вкладок</div>
          ) : (
            openTabs.map((tab) => (
              <ReportTabItem
                key={tab.docId}
                tab={tab}
                isActive={activeDocument ? tab.docId === activeDocument.id : false}
                isDirty={Boolean(dirtyDocIds[tab.docId])}
                onSelect={() => selectTab(tab.docId)}
                onClose={() => handleRequestCloseTab(tab.docId)}
                onCloseOthers={() => closeOtherTabs(tab.docId)}
              />
            ))
          )}
        </div>

        {openTabs.length > 0 && activeDocument && (
          <div className="flex h-full shrink-0 items-center gap-1 border-l border-border-subtle/70 px-1.5">
            {actionNotice && (
              <span className="px-1 text-[0.6875rem] text-[var(--status-success-text)]">
                {actionNotice}
              </span>
            )}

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
                    onClick={() => closeOtherTabs(activeDocument.id)}
                  >
                    Закрыть остальные
                  </MenuItem>
                </>
              )}
            </Menu>
          </div>
        )}
      </div>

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
                  Создайте новый Markdown-документ или используйте готовый шаблон из панели слева.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button variant="primary" size="sm" onClick={() => startInlineCreateDocument(null)}>
                  Новый документ
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setTemplateDialogOpen(true)}>
                  Из шаблона
                </Button>
              </div>
            </div>

            <CreateFromTemplateDialog
              open={templateDialogOpen}
              templates={templates}
              folders={folders}
              defaultFolderId={null}
              onOpenChange={setTemplateDialogOpen}
              onCreate={({ name, folderId, template }) => {
                void createDocument(name, folderId, template.content);
              }}
              onDeleteCustomTemplate={(templateId) => {
                void deleteTemplate(templateId);
              }}
            />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-sm space-y-2">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                <FolderOpen className="h-[1.125rem] w-[1.125rem]" />
              </div>
              <h1 className="text-sm text-text-primary">Выберите документ отчёта</h1>
              <p className="text-xs leading-relaxed text-text-secondary">
                Откройте Markdown-документ в проводнике слева, создайте новый файл или откройте
                шаблон.
              </p>
            </div>
          </div>
        )
      ) : (
        <>
          {/* Document command bar (fixed height, matching SourcesMainWorkspace sub-bar) */}
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-panel px-3">
            <div
              role="group"
              aria-label="Режим просмотра документа"
              className="flex shrink-0 items-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle p-0.5"
            >
              {VIEW_MODE_ITEMS.map((item) => {
                const Icon = item.icon;
                const selected = viewMode === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={selected}
                    title={item.title}
                    onClick={() => setViewMode(item.value)}
                    className={cn(
                      'focus-ring inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[var(--radius-xs)] px-2 text-xs whitespace-nowrap outline-none',
                      selected
                        ? 'bg-surface text-text-primary'
                        : 'text-text-secondary hover:text-text-primary'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <Popover
                open={variablesPopoverOpen}
                onOpenChange={setVariablesPopoverOpen}
                align="end"
                title="Вставить переменную или блок"
                description="Токен вставляется в позицию курсора и подставляется при предпросмотре или экспорте."
                popupClassName="w-[22rem] p-3"
                trigger={
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
                    <Variable className="h-3.5 w-3.5" />
                    <span>Переменные</span>
                  </Button>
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
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs">
                    <ListTree className="h-3.5 w-3.5" />
                    <span>Структура</span>
                  </Button>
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
            </div>
          </div>

      {/* Main split / single editor + preview workspace */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {viewMode !== 'preview' && (
          <div
            className={cn(
              'flex min-h-0 min-w-0 flex-col overflow-hidden',
              viewMode === 'split'
                ? 'w-1/2 border-r border-border-subtle'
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

        <div
          id="reports-print-root"
          ref={previewScrollRef}
          lang="ru"
          className={cn(
            'min-h-0 min-w-0 bg-panel',
            viewMode === 'editor'
              ? 'hidden print:block'
              : cn(
                  'flex flex-col overflow-y-auto',
                  viewMode === 'split' ? 'w-1/2' : 'flex-1'
                )
          )}
        >
          {(renderedPreview.reservedAuditTokens.length > 0 ||
            renderedPreview.unknownTokens.length > 0) && (
            <div className="flex shrink-0 items-start gap-2 border-b border-border-subtle bg-panel-subtle px-5 py-2 text-[0.6875rem] leading-relaxed text-text-secondary print:hidden">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
              <div className="min-w-0 space-y-0.5">
                {renderedPreview.reservedAuditTokens.length > 0 && (
                  <div>
                    Переменные <span className="font-mono">{renderedPreview.reservedAuditTokens.join(', ')}</span> — данные станут доступны после реализации панели «Аудит».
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
                closeTab(pendingCloseDocId);
              }
              setPendingCloseDocId(null);
            }}
            onSaveAndClose={() => {
              if (pendingCloseDocId) {
                const targetId = pendingCloseDocId;
                setPendingCloseDocId(null);
                void saveDocument(targetId).then((ok) => {
                  if (ok) closeTab(targetId);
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
  );
}
