import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Database,
  GitCompareArrows,
  Loader2,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  AUDIT_SCENARIO_META,
  BUILT_IN_AUDIT_TEMPLATES,
  type AuditEditorGroup,
  type AuditScenarioMode,
  type AuditScript,
} from '@/entities/audit/types';
import {
  buildAuditProjectSchema,
  formatAuditTypeLabel,
  formatBracketIdentifier,
} from '@/features/audit/adapters/sourceSchemaAdapter';
import { adaptAuditTemplateToProjectSchema } from '@/features/audit/adapters/templateAdapter';
import { AuditCodeEditor } from '@/features/audit/components/AuditCodeEditor';
import { UnsavedAuditTabDialog } from '@/features/audit/components/AuditTreeDialogs';
import type { AuditSignatureHelp } from '@/features/audit/language/completions';
import { formatAuditDsl } from '@/features/audit/language/formatter';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';
import {
  AUDIT_FUNCTIONS,
  AUDIT_KEYWORDS,
  AUDIT_SEVERITY_VALUES,
} from '@/features/audit/language/tokens';
import { PanelSplitter } from '@/features/workspace/PanelSplitter';
import { TabMenu, type TabMenuItem } from '@/features/workspace/TabMenu';
import { WorkspaceDropOverlay } from '@/features/workspace/WorkspaceDropOverlay';
import {
  clearWorkspaceDragData,
  computeDropPlacement,
  getActiveWorkspaceDrag,
  readWorkspaceDragData,
  writeWorkspaceDragData,
  type DropPlacement,
} from '@/features/workspace/workspaceDrag';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { IconButton } from '@/shared/ui/IconButton';
import { Popover } from '@/shared/ui/Popover';
import { useAuditStore } from '@/store/auditStore';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

const GROUP_SPLITTER_SIZE = 8;

const DEFAULT_SCRIPT_NAMES: Record<AuditScenarioMode, string> = {
  rule: 'Новое правило',
  reconciliation: 'Новая сверка',
  formula: 'Новая формула',
};

function getScenarioIcon(mode: AuditScenarioMode) {
  if (mode === 'reconciliation') {
    return <GitCompareArrows className="h-3.5 w-3.5 shrink-0 text-text-secondary" />;
  }
  if (mode === 'formula') {
    return <Calculator className="h-3.5 w-3.5 shrink-0 text-text-secondary" />;
  }
  return <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-text-secondary" />;
}

interface AuditEditorPaneProps {
  group: AuditEditorGroup;
  isActiveGroup: boolean;
  canSplitSide: boolean;
  flexWeight?: number;
}

function AuditEditorPane({
  group,
  isActiveGroup,
  canSplitSide,
  flexWeight,
}: AuditEditorPaneProps) {
  const loading = useAuditStore((state) => state.loading);
  const scripts = useAuditStore((state) => state.scripts);
  const draftCodeByScriptId = useAuditStore((state) => state.draftCodeByScriptId);
  const dirtyScriptIds = useAuditStore((state) => state.dirtyScriptIds);
  const pendingJump = useAuditStore((state) => state.pendingJump);
  const pendingInsert = useAuditStore((state) => state.pendingInsert);
  const isRunning = useAuditStore((state) => state.isRunning);
  const runningScriptId = useAuditStore((state) => state.runningScriptId);
  const runProgressText = useAuditStore((state) => state.runProgressText);
  const statusMessage = useAuditStore((state) => state.statusMessage);

  const setActiveGroup = useAuditStore((state) => state.setActiveGroup);
  const selectTabInGroup = useAuditStore((state) => state.selectTabInGroup);
  const closeTabInGroup = useAuditStore((state) => state.closeTabInGroup);
  const dropScriptsToGroup = useAuditStore((state) => state.dropScriptsToGroup);
  const discardScriptDraft = useAuditStore((state) => state.discardScriptDraft);
  const saveScript = useAuditStore((state) => state.saveScript);
  const updateDraftCode = useAuditStore((state) => state.updateDraftCode);
  const clearPendingJump = useAuditStore((state) => state.clearPendingJump);
  const clearPendingInsert = useAuditStore((state) => state.clearPendingInsert);
  const requestInsertSnippet = useAuditStore((state) => state.requestInsertSnippet);
  const startInlineCreateScript = useAuditStore((state) => state.startInlineCreateScript);
  const runScript = useAuditStore((state) => state.runScript);
  const cancelActiveRun = useAuditStore((state) => state.cancelActiveRun);

  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);

  const openAuditBottomPanelTab = useWorkspaceStore((state) => state.openAuditBottomPanelTab);

  const schema = useMemo(() => buildAuditProjectSchema(files, datasets), [files, datasets]);

  const [dropPlacement, setDropPlacement] = useState<DropPlacement | null>(null);
  const [unsavedCloseScriptId, setUnsavedCloseScriptId] = useState<string | null>(null);
  const [signatureHelp, setSignatureHelp] = useState<AuditSignatureHelp | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; column: number }>({
    line: 1,
    column: 1,
  });
  const [sourcesPopoverOpen, setSourcesPopoverOpen] = useState(false);
  const [helpPopoverOpen, setHelpPopoverOpen] = useState(false);

  const scriptsById = useMemo(
    () => new Map(scripts.map((script) => [script.id, script])),
    [scripts]
  );

  const activeScript: AuditScript | null = useMemo(() => {
    if (!group.activeTabId) return null;
    return scriptsById.get(group.activeTabId) ?? null;
  }, [group.activeTabId, scriptsById]);

  const currentCode = useMemo(() => {
    if (!activeScript) return '';
    return draftCodeByScriptId[activeScript.id] ?? activeScript.code;
  }, [activeScript, draftCodeByScriptId]);

  const analysis = useMemo(() => {
    if (!activeScript) return null;
    return analyzeAuditDsl(currentCode, schema);
  }, [activeScript, currentCode, schema]);

  const diagnostics = useMemo(() => analysis?.diagnostics ?? [], [analysis]);
  const errorCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'error').length,
    [diagnostics]
  );
  const warningCount = useMemo(
    () => diagnostics.filter((d) => d.severity === 'warning').length,
    [diagnostics]
  );
  const primaryStatusDiagnostic = useMemo(() => {
    const onCursorLine = diagnostics.find((d) => d.span.line === cursorPos.line);
    if (onCursorLine) return onCursorLine;
    return (
      diagnostics.find((d) => d.severity === 'error') ??
      diagnostics.find((d) => d.severity === 'warning') ??
      null
    );
  }, [diagnostics, cursorPos.line]);

  const isThisScriptRunning =
    Boolean(activeScript) && isRunning && runningScriptId === activeScript?.id;
  const isDirty = Boolean(activeScript && dirtyScriptIds[activeScript.id]);
  const hasBlockingErrors = errorCount > 0;

  const tabItems = useMemo<TabMenuItem[]>(() => {
    return group.tabs.map((tab) => {
      const script = scriptsById.get(tab.scriptId);
      const dirty = Boolean(dirtyScriptIds[tab.scriptId]);
      const mode = script?.mode ?? 'rule';
      return {
        id: tab.scriptId,
        title: script?.name ?? tab.title,
        tooltip: script
          ? `${script.name} · ${AUDIT_SCENARIO_META[mode].label}${
              dirty ? ' (есть несохранённые изменения — Ctrl + S)' : ''
            }`
          : tab.title,
        icon: getScenarioIcon(mode),
        isActive: group.activeTabId === tab.scriptId,
        isDirty: dirty,
        isMissing: !script,
      };
    });
  }, [group.tabs, group.activeTabId, scriptsById, dirtyScriptIds]);

  const handleRequestCloseTab = (scriptId: string) => {
    if (dirtyScriptIds[scriptId]) {
      setUnsavedCloseScriptId(scriptId);
      return;
    }
    closeTabInGroup(group.id, scriptId);
  };

  const handleFormatCode = useCallback(() => {
    if (!activeScript) return;
    const res = formatAuditDsl(currentCode);
    if (res.ok) {
      if (res.formatted !== currentCode) {
        updateDraftCode(activeScript.id, res.formatted);
      }
    } else {
      openAuditBottomPanelTab('problems');
    }
  }, [activeScript, currentCode, updateDraftCode, openAuditBottomPanelTab]);

  const handleRunActive = useCallback(async () => {
    if (!activeScript) return;
    if (isThisScriptRunning) {
      cancelActiveRun();
      return;
    }
    const run = await runScript(activeScript.id);
    if (run) {
      openAuditBottomPanelTab(run.status === 'failed' ? 'problems' : 'results');
    } else if (hasBlockingErrors) {
      openAuditBottomPanelTab('problems');
    }
  }, [
    activeScript,
    isThisScriptRunning,
    cancelActiveRun,
    runScript,
    openAuditBottomPanelTab,
    hasBlockingErrors,
  ]);

  const handleStartTemplate = (mode: AuditScenarioMode) => {
    const starter = BUILT_IN_AUDIT_TEMPLATES.find((t) => t.mode === mode);
    const code = starter ? adaptAuditTemplateToProjectSchema(starter.code, schema) : undefined;
    startInlineCreateScript(null, {
      scenarioMode: mode,
      initialCode: code,
      suggestedName: DEFAULT_SCRIPT_NAMES[mode],
    });
  };

  const resolvePaneDropPlacement = (event: DragEvent<HTMLDivElement>): DropPlacement | null => {
    const payload = getActiveWorkspaceDrag();
    if (!payload || payload.section !== 'audit') return null;

    const rect = event.currentTarget.getBoundingClientRect();
    const allowSideSplit = group.tabs.length > 0 && canSplitSide;
    const placement = computeDropPlacement(event.clientX, rect, allowSideSplit);

    if (payload.kind === 'tab' && payload.sourceGroupId === group.id) {
      if (placement === 'center' || group.tabs.length <= 1 || !canSplitSide) {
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

    if (!payload || payload.section !== 'audit' || !placement) return;

    event.preventDefault();
    event.stopPropagation();

    const scriptIds = payload.kind === 'tab' ? [payload.scriptId] : payload.scriptIds;
    const sourceGroupId = payload.kind === 'tab' ? payload.sourceGroupId : undefined;
    dropScriptsToGroup(scriptIds, group.id, placement, sourceGroupId);
  };

  const aliasSuggestions = ['ист', 'учёт', 'факт', 'спр'];

  const tabActions = activeScript ? (
    <div className="flex items-center gap-1">
      <Popover
        open={sourcesPopoverOpen}
        onOpenChange={setSourcesPopoverOpen}
        align="end"
        popupClassName="w-[22rem] p-2.5"
        title="Источники и столбцы проекта"
        description="Вставьте ссылку на лист или колонку в позицию курсора."
        trigger={
          <IconButton
            size="xs"
            variant="ghost"
            tooltipSide="bottom"
            label="Вставить источник или столбец"
            icon={<Database className="h-3.5 w-3.5" />}
          />
        }
      >
        <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5 text-xs">
          {schema.datasets.length === 0 ? (
            <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle p-2.5 text-text-secondary">
              В проекте пока нет готовых листов. Импортируйте файлы в разделе «Источники».
            </div>
          ) : (
            schema.datasets.map((ds, dsIdx) => {
              const alias =
                analysis?.sources.find((s) => s.dataset.datasetId === ds.datasetId)?.alias ??
                aliasSuggestions[dsIdx] ??
                `ист${dsIdx + 1}`;
              const refText = `${formatBracketIdentifier(ds.fileName)}.${formatBracketIdentifier(
                ds.datasetName
              )} КАК ${alias}`;

              return (
                <div
                  key={ds.datasetId}
                  className="rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle p-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-text-primary">
                        {ds.fileName} · {ds.datasetName}
                      </div>
                      <div className="text-[0.6875rem] text-text-muted">
                        Строк: {ds.rowCount.toLocaleString('ru-RU')} · Столбцов: {ds.columns.length}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-6 shrink-0 px-2 text-[0.6875rem]"
                      onClick={() => {
                        requestInsertSnippet(activeScript.id, refText);
                        setSourcesPopoverOpen(false);
                      }}
                    >
                      Вставить лист
                    </Button>
                  </div>

                  {ds.columns.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {ds.columns.map((col) => (
                        <button
                          key={col.columnId}
                          type="button"
                          title={`${col.displayLabel} · ${formatAuditTypeLabel(
                            col.valueType
                          )} (столбец ${col.excelLetter})`}
                          onClick={() => {
                            requestInsertSnippet(
                              activeScript.id,
                              `${alias}.${formatBracketIdentifier(col.canonicalBracketName)}`
                            );
                            setSourcesPopoverOpen(false);
                          }}
                          className="focus-ring cursor-pointer rounded-[var(--radius-xs)] border border-border-subtle bg-panel px-1.5 py-0.5 text-[0.6875rem] text-text-secondary hover:border-border-strong hover:bg-surface hover:text-text-primary"
                        >
                          {col.displayLabel}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </Popover>

      <Popover
        open={helpPopoverOpen}
        onOpenChange={setHelpPopoverOpen}
        align="end"
        popupClassName="w-[24rem] p-2.5"
        title="Справка языка аудита"
        description="Нажмите на функцию, чтобы вставить её шаблон в редактор."
        trigger={
          <IconButton
            size="xs"
            variant="ghost"
            tooltipSide="bottom"
            label="Справка DSL (ключевые слова и функции)"
            icon={<BookOpen className="h-3.5 w-3.5" />}
          />
        }
      >
        <div className="max-h-80 space-y-3 overflow-y-auto pr-0.5 text-xs">
          <div>
            <div className="mb-1 text-[0.6875rem] tracking-wide text-text-muted uppercase">
              Функции
            </div>
            <div className="space-y-1">
              {AUDIT_FUNCTIONS.map((fn) => (
                <button
                  key={fn.name}
                  type="button"
                  onClick={() => {
                    requestInsertSnippet(activeScript.id, `${fn.name}()`, fn.name.length + 1);
                    setHelpPopoverOpen(false);
                  }}
                  className="focus-ring block w-full cursor-pointer rounded-[var(--radius-xs)] border border-border-subtle bg-panel-subtle px-2 py-1.5 text-left hover:bg-surface"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[0.75rem] text-text-primary">
                      {fn.signature}
                    </span>
                    <span className="text-[0.625rem] text-text-muted">
                      {fn.kind === 'aggregate' ? 'Агрегат' : 'Функция'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[0.6875rem] text-text-secondary">
                    {fn.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[0.6875rem] tracking-wide text-text-muted uppercase">
              Уровни важности (ВАЖНОСТЬ)
            </div>
            <div className="flex flex-wrap gap-1">
              {AUDIT_SEVERITY_VALUES.map((item) => (
                <button
                  key={item.literal}
                  type="button"
                  onClick={() => {
                    requestInsertSnippet(activeScript.id, `'${item.literal}'`);
                    setHelpPopoverOpen(false);
                  }}
                  className="focus-ring cursor-pointer rounded-[var(--radius-xs)] border border-border-subtle bg-panel-subtle px-1.5 py-0.5 font-mono text-[0.6875rem] text-text-primary hover:bg-surface"
                >
                  &apos;{item.literal}&apos;
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[0.6875rem] tracking-wide text-text-muted uppercase">
              Основные команды
            </div>
            <div className="space-y-1">
              {AUDIT_KEYWORDS.slice(0, 18).map((kw) => (
                <div
                  key={kw.keyword}
                  className="rounded-[var(--radius-xs)] border border-border-subtle bg-panel-subtle px-2 py-1"
                >
                  <span className="font-mono text-[0.6875rem] font-semibold text-accent">
                    {kw.keyword}
                  </span>
                  <span className="ml-1.5 text-[0.6875rem] text-text-secondary">
                    {kw.description}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Popover>

      <IconButton
        size="xs"
        variant="ghost"
        tooltipSide="bottom"
        label="Форматировать запрос (Shift + Alt + F)"
        icon={<Sparkles className="h-3.5 w-3.5" />}
        onClick={handleFormatCode}
      />

      <IconButton
        size="xs"
        variant="ghost"
        tooltipSide="bottom"
        disabled={!isDirty}
        label="Сохранить скрипт (Ctrl + S)"
        icon={<Save className="h-3.5 w-3.5" />}
        onClick={() => void saveScript(activeScript.id)}
      />

      {isThisScriptRunning ? (
        <IconButton
          size="xs"
          variant="danger"
          tooltipSide="bottom"
          label="Отменить выполнение скрипта"
          icon={<Square className="h-3 w-3 fill-current" />}
          onClick={cancelActiveRun}
        />
      ) : (
        <IconButton
          size="xs"
          variant="primary"
          tooltipSide="bottom"
          disabled={!activeScript.enabled || hasBlockingErrors || isRunning}
          label={
            !activeScript.enabled
              ? 'Скрипт отключён. Включите его в проводнике или инспекторе.'
              : hasBlockingErrors
                ? 'Исправьте ошибки в запросе (см. вкладку «Проблемы»)'
                : 'Выполнить скрипт аудита (Ctrl + Enter)'
          }
          icon={<Play className="h-3 w-3 fill-current" />}
          onClick={() => void handleRunActive()}
        />
      )}
    </div>
  ) : undefined;

  const unsavedScriptName = unsavedCloseScriptId
    ? (scriptsById.get(unsavedCloseScriptId)?.name ?? null)
    : null;

  return (
    <div
      style={flexWeight !== undefined ? { flex: `${flexWeight} 1 0%` } : undefined}
      onMouseDownCapture={() => setActiveGroup(group.id)}
      onFocusCapture={() => setActiveGroup(group.id)}
      className={cn(
        'relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border bg-panel shadow-[var(--shadow-sm)]',
        isActiveGroup ? 'border-border-subtle' : 'border-border-subtle/80',
        flexWeight === undefined && 'flex-1'
      )}
    >
      <TabMenu
        ariaLabel="Открытые скрипты аудита"
        items={tabItems}
        actions={tabActions}
        onSelect={(scriptId) => selectTabInGroup(group.id, scriptId)}
        onClose={handleRequestCloseTab}
        onTabDragStart={(event, scriptId) => {
          event.dataTransfer.effectAllowed = 'copyMove';
          event.dataTransfer.setData('text/plain', scriptId);
          writeWorkspaceDragData(event, {
            section: 'audit',
            kind: 'tab',
            scriptId,
            sourceGroupId: group.id,
          });
        }}
        onTabDragEnd={clearWorkspaceDragData}
        canAcceptDrop={() => {
          const payload = getActiveWorkspaceDrag();
          return Boolean(
            payload &&
              payload.section === 'audit' &&
              !(payload.kind === 'tab' && payload.sourceGroupId === group.id)
          );
        }}
        onTabBarDrop={(event) => {
          const payload = readWorkspaceDragData(event);
          clearWorkspaceDragData();
          if (!payload || payload.section !== 'audit') return;
          const scriptIds = payload.kind === 'tab' ? [payload.scriptId] : payload.scriptIds;
          const sourceGroupId = payload.kind === 'tab' ? payload.sourceGroupId : undefined;
          dropScriptsToGroup(scriptIds, group.id, 'center', sourceGroupId);
        }}
      />

      <div
        onDragOver={handlePaneDragOver}
        onDragLeave={handlePaneDragLeave}
        onDrop={handlePaneDrop}
        onKeyDown={(event) => {
          if (
            activeScript &&
            (event.ctrlKey || event.metaKey) &&
            event.key === 'Enter' &&
            !hasBlockingErrors &&
            activeScript.enabled
          ) {
            event.preventDefault();
            void handleRunActive();
          }
        }}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        <WorkspaceDropOverlay placement={dropPlacement} />

        {loading ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-text-muted">
            Загрузка скриптов аудита…
          </div>
        ) : !activeScript || group.tabs.length === 0 ? (
          <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-md space-y-3">
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle text-text-muted">
                <ShieldCheck className="h-[1.125rem] w-[1.125rem]" />
              </div>
              <div className="space-y-1">
                <h1 className="text-sm text-text-primary">
                  {scripts.length === 0
                    ? 'Создайте первую проверку аудита'
                    : 'Выберите или перетащите скрипт'}
                </h1>
                <p className="text-xs leading-relaxed text-text-secondary">
                  {scripts.length === 0
                    ? 'Выберите сценарий: правило контроля одного источника, сверка нескольких файлов или вычисление формул.'
                    : 'Откройте скрипт в проводнике слева или создайте новый сценарий проверки.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleStartTemplate('rule')}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Аудит правил</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleStartTemplate('reconciliation')}
                >
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  <span>Сверка источников</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleStartTemplate('formula')}
                >
                  <Calculator className="h-3.5 w-3.5" />
                  <span>Формулы</span>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-hidden">
              <AuditCodeEditor
                scriptId={activeScript.id}
                value={currentCode}
                schema={schema}
                pendingJump={pendingJump}
                pendingInsert={pendingInsert}
                onChange={(nextValue) => updateDraftCode(activeScript.id, nextValue)}
                onJumpHandled={clearPendingJump}
                onInsertHandled={clearPendingInsert}
                onSignatureHelpChange={setSignatureHelp}
                onCursorPositionChange={(line, column) => setCursorPos({ line, column })}
                onFormatShortcut={handleFormatCode}
              />
            </div>

            <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-t border-border-subtle bg-panel-subtle px-3 text-[0.6875rem] text-text-muted select-none">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                {isThisScriptRunning ? (
                  <span className="inline-flex items-center gap-1.5 truncate text-accent">
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                    <span className="truncate">{runProgressText ?? 'Выполнение…'}</span>
                  </span>
                ) : signatureHelp ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                    <span className="font-mono font-semibold text-[var(--status-info-text)]">
                      {signatureHelp.signature}
                    </span>
                    <span className="truncate text-text-secondary">
                      {signatureHelp.params[signatureHelp.activeParamIndex]
                        ? `— ${signatureHelp.params[signatureHelp.activeParamIndex]!.name}: ${signatureHelp.params[signatureHelp.activeParamIndex]!.description}`
                        : signatureHelp.description}
                    </span>
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => openAuditBottomPanelTab('problems')}
                      className="focus-ring inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-[var(--radius-xs)] px-1 py-0.5 hover:bg-surface hover:text-text-primary"
                    >
                      {errorCount === 0 && warningCount === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[var(--status-success-text)]">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>Ошибок нет</span>
                        </span>
                      ) : (
                        <>
                          {errorCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[var(--status-danger-text)]">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              <span className="tabular-nums">Ошибок: {errorCount}</span>
                            </span>
                          )}
                          {warningCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[var(--status-warning-text)]">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              <span className="tabular-nums">Предупр.: {warningCount}</span>
                            </span>
                          )}
                        </>
                      )}
                    </button>

                    {primaryStatusDiagnostic && (
                      <span
                        title={primaryStatusDiagnostic.message}
                        className={cn(
                          'min-w-0 truncate',
                          primaryStatusDiagnostic.severity === 'error'
                            ? 'text-[var(--editor-error-text)]'
                            : 'text-[var(--editor-warning-text)]'
                        )}
                      >
                        {primaryStatusDiagnostic.message}
                      </span>
                    )}

                    {!activeScript.enabled && (
                      <span className="shrink-0 text-[var(--status-warning-text)]">
                        Скрипт отключён
                      </span>
                    )}

                    {statusMessage && !primaryStatusDiagnostic && (
                      <span className="truncate text-text-secondary">{statusMessage}</span>
                    )}
                  </>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
                {isDirty && <span className="text-accent">Не сохранено</span>}
                <span className="font-mono tabular-nums">
                  Стр {cursorPos.line}, Кол {cursorPos.column}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      <UnsavedAuditTabDialog
        scriptName={unsavedScriptName}
        onCancel={() => setUnsavedCloseScriptId(null)}
        onDiscard={() => {
          if (unsavedCloseScriptId) {
            discardScriptDraft(unsavedCloseScriptId);
            closeTabInGroup(group.id, unsavedCloseScriptId);
          }
          setUnsavedCloseScriptId(null);
        }}
        onSaveAndClose={() => {
          if (unsavedCloseScriptId) {
            const sid = unsavedCloseScriptId;
            setUnsavedCloseScriptId(null);
            void saveScript(sid).then((saved) => {
              if (saved) closeTabInGroup(group.id, sid);
            });
          } else {
            setUnsavedCloseScriptId(null);
          }
        }}
      />
    </div>
  );
}

export function AuditMainWorkspace() {
  const editorGroups = useAuditStore((state) => state.editorGroups);
  const activeGroupId = useAuditStore((state) => state.activeGroupId);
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
            <AuditEditorPane
              group={group}
              isActiveGroup={group.id === activeGroupId}
              canSplitSide={!hasMultiple}
              flexWeight={hasMultiple ? leftFrac : undefined}
            />
            {idx < editorGroups.length - 1 && (
              <PanelSplitter
                orientation="vertical"
                label="Изменить ширину областей скриптов"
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
