import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Terminal,
  Trash2,
} from 'lucide-react';
import { formatSourceTimestamp, type SourcesFeedbackLevel } from '@/entities/source/types';
import {
  collectProjectDiagnostics,
  type CellIssueSeverity,
} from '@/features/sources/lib/cellDiagnostics';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

function renderLevelIcon(level: SourcesFeedbackLevel) {
  switch (level) {
    case 'success':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success-text)]" />;
    case 'warning':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />;
    case 'error':
      return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger-text)]" />;
    default:
      return <Info className="h-3.5 w-3.5 shrink-0 text-accent" />;
  }
}

export function SourcesBottomPanelHeaderTabs() {
  const bottomPanelTab = useWorkspaceStore((state) => state.bottomPanelTab);
  const setBottomPanelTab = useWorkspaceStore((state) => state.setBottomPanelTab);

  const datasets = useSourcesStore((state) => state.datasets);
  const files = useSourcesStore((state) => state.files);
  const rowsCache = useSourcesStore((state) => state.rowsCache);
  const feedbackEntries = useSourcesStore((state) => state.feedbackEntries);

  const summary = useMemo(
    () => collectProjectDiagnostics(datasets, files, rowsCache),
    [datasets, files, rowsCache]
  );

  const totalProblems = summary.errorCount + summary.warningCount;

  return (
    <div role="tablist" aria-label="Разделы нижней панели" className="flex items-center gap-4">
      <button
        type="button"
        role="tab"
        aria-selected={bottomPanelTab === 'problems'}
        onClick={() => setBottomPanelTab('problems')}
        className={cn(
          'relative flex h-9 cursor-pointer items-center gap-1.5 text-[0.6875rem] tracking-wide uppercase outline-none',
          bottomPanelTab === 'problems'
            ? 'text-text-primary'
            : 'text-text-muted hover:text-text-secondary'
        )}
      >
        <span>Проблемы</span>
        {totalProblems > 0 && (
          <span className="font-mono text-[0.625rem] tabular-nums text-text-muted">
            {totalProblems.toLocaleString('ru-RU')}
          </span>
        )}
        {bottomPanelTab === 'problems' && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-accent"
          />
        )}
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={bottomPanelTab === 'events'}
        onClick={() => setBottomPanelTab('events')}
        className={cn(
          'relative flex h-9 cursor-pointer items-center gap-1.5 text-[0.6875rem] tracking-wide uppercase outline-none',
          bottomPanelTab === 'events'
            ? 'text-text-primary'
            : 'text-text-muted hover:text-text-secondary'
        )}
      >
        <span>Журнал событий</span>
        {feedbackEntries.length > 0 && (
          <span className="font-mono text-[0.625rem] tabular-nums text-text-muted">
            {feedbackEntries.length}
          </span>
        )}
        {bottomPanelTab === 'events' && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-accent"
          />
        )}
      </button>
    </div>
  );
}

export function SourcesBottomPanel() {
  const bottomPanelTab = useWorkspaceStore((state) => state.bottomPanelTab);
  const activeSection = useWorkspaceStore((state) => state.activeSection);
  const setActiveSection = useWorkspaceStore((state) => state.setActiveSection);

  const datasets = useSourcesStore((state) => state.datasets);
  const files = useSourcesStore((state) => state.files);
  const rowsCache = useSourcesStore((state) => state.rowsCache);
  const feedbackEntries = useSourcesStore((state) => state.feedbackEntries);
  const activeImportProgress = useSourcesStore((state) => state.activeImportProgress);
  const clearFeedback = useSourcesStore((state) => state.clearFeedback);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);
  const setFocusedRow = useSourcesStore((state) => state.setFocusedRow);

  const [severityFilter, setSeverityFilter] = useState<'all' | CellIssueSeverity>('all');

  const summary = useMemo(
    () => collectProjectDiagnostics(datasets, files, rowsCache),
    [datasets, files, rowsCache]
  );

  const filteredItems = useMemo(() => {
    if (severityFilter === 'all') return summary.items;
    return summary.items.filter((item) => item.severity === severityFilter);
  }, [summary.items, severityFilter]);

  if (bottomPanelTab === 'problems') {
    if (summary.errorCount === 0 && summary.warningCount === 0) {
      return (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
          <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success-text)]" />
            <span>Замечаний и предупреждений по проекту не обнаружено.</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex h-7 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-panel-subtle px-3 text-[0.6875rem]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSeverityFilter('all')}
              className={cn(
                'cursor-pointer whitespace-nowrap',
                severityFilter === 'all'
                  ? 'text-text-primary'
                  : 'text-text-muted hover:text-text-secondary'
              )}
            >
              Все · {(summary.errorCount + summary.warningCount).toLocaleString('ru-RU')}
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('danger')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 whitespace-nowrap',
                severityFilter === 'danger'
                  ? 'text-[var(--status-danger-text)]'
                  : 'text-text-muted hover:text-text-secondary'
              )}
            >
              <AlertCircle className="h-3 w-3 shrink-0 text-[var(--status-danger-text)]" />
              <span>Ошибки · {summary.errorCount.toLocaleString('ru-RU')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSeverityFilter('warning')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 whitespace-nowrap',
                severityFilter === 'warning'
                  ? 'text-[var(--status-warning-text)]'
                  : 'text-text-muted hover:text-text-secondary'
              )}
            >
              <AlertTriangle className="h-3 w-3 shrink-0 text-[var(--status-warning-text)]" />
              <span>Предупреждения · {summary.warningCount.toLocaleString('ru-RU')}</span>
            </button>
          </div>

          {summary.truncated && (
            <span className="truncate text-[0.625rem] text-text-muted">
              Показаны первые {summary.items.length} записей
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-text-muted">
              Нет замечаний выбранного типа.
            </div>
          ) : (
            filteredItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (activeSection !== 'sources') {
                    setActiveSection('sources');
                  }
                  openDatasetTab(item.datasetId);
                  window.setTimeout(() => {
                    setFocusedRow(item.rowNumber);
                  }, 0);
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-surface/60"
              >
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  {item.severity === 'danger' ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger-text)]" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
                  )}
                  <span className="truncate text-text-primary">{item.label}</span>
                  <span className="truncate text-[0.6875rem] text-text-muted">
                    {item.columnLabel}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[0.6875rem] tabular-nums text-text-muted">
                  {item.fileName} · {item.datasetName} · стр. {item.rowNumber}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  if (!activeImportProgress && feedbackEntries.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
        <div className="m-auto flex items-center justify-center gap-2.5 text-xs text-text-secondary">
          <Terminal className="h-4 w-4 shrink-0 text-text-muted" />
          <span>Здесь отображаются ход импорта источников, результаты сохранения и предупреждения.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {activeImportProgress && (
        <div className="flex h-8 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-panel-subtle px-3 text-xs">
          <span className="truncate text-text-primary">
            Импорт: {activeImportProgress.label}
          </span>
          <span className="shrink-0 font-mono text-[0.6875rem] tabular-nums text-accent">
            {activeImportProgress.processedSheets} / {activeImportProgress.totalSheets}
          </span>
        </div>
      )}

      {feedbackEntries.length > 0 && (
        <div className="flex h-7 shrink-0 items-center justify-between border-b border-border-subtle px-3">
          <span className="text-[0.6875rem] text-text-muted tabular-nums">
            События импорта и источников ({feedbackEntries.length})
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-5 px-1.5 text-[0.6875rem]"
            onClick={clearFeedback}
          >
            <Trash2 className="h-3 w-3" />
            <span>Очистить</span>
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto">
        {feedbackEntries.map((entry) => (
          <div key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-start gap-2">
              <span className="mt-0.5">{renderLevelIcon(entry.level)}</span>
              <div className="min-w-0">
                <div className="text-text-primary">{entry.title}</div>
                {entry.details && (
                  <div className="mt-0.5 text-[0.6875rem] leading-snug text-text-secondary break-words">
                    {entry.details}
                  </div>
                )}
              </div>
            </div>
            <span className="shrink-0 font-mono text-[0.625rem] tabular-nums text-text-muted">
              {formatSourceTimestamp(entry.createdAt)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
