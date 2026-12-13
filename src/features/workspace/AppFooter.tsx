import { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Minus,
  Plus,
  WrapText,
  ZoomIn,
} from 'lucide-react';
import { AUDIT_SCENARIO_META } from '@/entities/audit/types';
import type { Project } from '@/entities/project/types';
import { buildAuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';
import { collectProjectDiagnostics } from '@/features/sources/lib/cellDiagnostics';
import { cn } from '@/shared/lib/cn';
import { useAuditStore } from '@/store/auditStore';
import { useReportsStore } from '@/store/reportsStore';
import { useSourcesStore } from '@/store/sourcesStore';
import {
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  useWorkspaceStore,
} from '@/store/workspaceStore';

interface AppFooterProps {
  project: Project;
}

function formatRussianCount(
  count: number,
  forms: readonly [string, string, string]
): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

export function AppFooter({ project }: AppFooterProps) {
  const activeSection = useWorkspaceStore((state) => state.activeSection);
  const bottomPanelVisible = useWorkspaceStore((state) => state.bottomPanelVisible);
  const bottomPanelTab = useWorkspaceStore((state) => state.bottomPanelTab);
  const auditBottomPanelTab = useWorkspaceStore((state) => state.auditBottomPanelTab);
  const uiScale = useWorkspaceStore((state) => state.uiScale);
  const wordWrap = useWorkspaceStore((state) => state.wordWrap);
  const toggleBottomPanelTab = useWorkspaceStore((state) => state.toggleBottomPanelTab);
  const toggleAuditBottomPanelTab = useWorkspaceStore((state) => state.toggleAuditBottomPanelTab);
  const stepUiScale = useWorkspaceStore((state) => state.stepUiScale);
  const resetUiScale = useWorkspaceStore((state) => state.resetUiScale);
  const toggleWordWrap = useWorkspaceStore((state) => state.toggleWordWrap);

  const loading = useSourcesStore((state) => state.loading);
  const activeTabId = useSourcesStore((state) => state.activeTabId);
  const datasets = useSourcesStore((state) => state.datasets);
  const rowsCache = useSourcesStore((state) => state.rowsCache);
  const files = useSourcesStore((state) => state.files);

  const auditScripts = useAuditStore((state) => state.scripts);
  const auditActiveTabId = useAuditStore((state) => state.activeTabId);
  const auditDrafts = useAuditStore((state) => state.draftCodeByScriptId);

  const reportDocs = useReportsStore((state) => state.documents);
  const reportActiveTabId = useReportsStore((state) => state.activeTabId);
  const reportDrafts = useReportsStore((state) => state.draftContentByDocId);

  const activeDataset = useMemo(() => {
    if (activeSection !== 'sources' || !activeTabId) return null;
    return datasets.find((d) => d.id === activeTabId) ?? null;
  }, [activeSection, activeTabId, datasets]);

  const activeAuditScript = useMemo(() => {
    if (activeSection !== 'audit' || !auditActiveTabId) return null;
    return auditScripts.find((s) => s.id === auditActiveTabId) ?? null;
  }, [activeSection, auditActiveTabId, auditScripts]);

  const activeReportDoc = useMemo(() => {
    if (activeSection !== 'reports' || !reportActiveTabId) return null;
    return reportDocs.find((d) => d.id === reportActiveTabId) ?? null;
  }, [activeSection, reportActiveTabId, reportDocs]);

  const auditSchema = useMemo(
    () => (activeSection === 'audit' ? buildAuditProjectSchema(files, datasets) : null),
    [activeSection, files, datasets]
  );

  const activeAuditAnalysis = useMemo(() => {
    if (!activeAuditScript || !auditSchema) return null;
    const code = auditDrafts[activeAuditScript.id] ?? activeAuditScript.code;
    return analyzeAuditDsl(code, auditSchema);
  }, [activeAuditScript, auditDrafts, auditSchema]);

  const activeRows = useMemo(
    () => (activeDataset ? rowsCache[activeDataset.id] : undefined),
    [activeDataset, rowsCache]
  );

  const projectDiagnostics = useMemo(
    () => collectProjectDiagnostics(datasets, files, rowsCache),
    [datasets, files, rowsCache]
  );

  const hasLoadedAllOrAnyDatasets = useMemo(
    () => datasets.length === 0 || datasets.some((ds) => rowsCache[ds.id] !== undefined),
    [datasets, rowsCache]
  );

  const statusSummary = useMemo(() => {
    const errorCount =
      !loading && hasLoadedAllOrAnyDatasets
        ? projectDiagnostics.errorCount
        : project.metrics.criticalRemarksCount;
    const warningCount =
      !loading && hasLoadedAllOrAnyDatasets
        ? projectDiagnostics.warningCount
        : Math.max(0, project.metrics.remarksCount - project.metrics.criticalRemarksCount);

    if (activeDataset && activeRows !== undefined) {
      const rowLabel = formatRussianCount(activeRows.length, [
        'строка',
        'строки',
        'строк',
      ]);
      return {
        errorCount,
        warningCount,
        contextLabel: `${activeDataset.name} · ${activeRows.length.toLocaleString('ru-RU')} ${rowLabel}`,
      };
    }

    if (activeSection === 'sources' && files.length > 0) {
      const fileWord = formatRussianCount(files.length, [
        'файл',
        'файла',
        'файлов',
      ]);
      return {
        errorCount,
        warningCount,
        contextLabel: `${files.length} ${fileWord}`,
      };
    }

    if (activeSection === 'audit') {
      const auditErrors = activeAuditAnalysis
        ? activeAuditAnalysis.diagnostics.filter((d) => d.severity === 'error').length
        : 0;
      const auditWarnings = activeAuditAnalysis
        ? activeAuditAnalysis.diagnostics.filter((d) => d.severity === 'warning').length
        : 0;

      if (activeAuditScript) {
        const code = auditDrafts[activeAuditScript.id] ?? activeAuditScript.code;
        const linesCount = code ? code.split(/\r?\n/).length : 0;
        const lineWord = formatRussianCount(linesCount, ['строка', 'строки', 'строк']);
        return {
          errorCount: auditErrors,
          warningCount: auditWarnings,
          contextLabel: `${activeAuditScript.name} · ${AUDIT_SCENARIO_META[activeAuditScript.mode].label} · ${linesCount.toLocaleString('ru-RU')} ${lineWord}`,
        };
      }

      if (auditScripts.length > 0) {
        const scriptWord = formatRussianCount(auditScripts.length, [
          'скрипт',
          'скрипта',
          'скриптов',
        ]);
        return {
          errorCount: 0,
          warningCount: 0,
          contextLabel: `${auditScripts.length} ${scriptWord}`,
        };
      }

      return {
        errorCount: 0,
        warningCount: 0,
        contextLabel: project.name,
      };
    }

    if (activeSection === 'reports') {
      if (activeReportDoc) {
        const text = reportDrafts[activeReportDoc.id] ?? activeReportDoc.content;
        const linesCount = text ? text.split(/\r?\n/).length : 0;
        const lineWord = formatRussianCount(linesCount, ['строка', 'строки', 'строк']);
        return {
          errorCount,
          warningCount,
          contextLabel: `${activeReportDoc.name} · ${linesCount.toLocaleString('ru-RU')} ${lineWord}`,
        };
      }
      if (reportDocs.length > 0) {
        const docWord = formatRussianCount(reportDocs.length, [
          'документ',
          'документа',
          'документов',
        ]);
        return {
          errorCount,
          warningCount,
          contextLabel: `${reportDocs.length} ${docWord}`,
        };
      }
    }

    return {
      errorCount,
      warningCount,
      contextLabel: project.name,
    };
  }, [
    loading,
    hasLoadedAllOrAnyDatasets,
    projectDiagnostics.errorCount,
    projectDiagnostics.warningCount,
    project.metrics.criticalRemarksCount,
    project.metrics.remarksCount,
    project.name,
    activeDataset,
    activeRows,
    activeSection,
    files.length,
    activeAuditAnalysis,
    activeAuditScript,
    auditDrafts,
    auditScripts.length,
    activeReportDoc,
    reportDrafts,
    reportDocs.length,
  ]);

  const isProblemsOpen =
    bottomPanelVisible &&
    (activeSection === 'audit'
      ? auditBottomPanelTab === 'problems'
      : bottomPanelTab === 'problems');
  const scalePercent = Math.round(uiScale * 100);
  const isDefaultScale = scalePercent === 100;

  return (
    <footer
      aria-label="Нижняя панель состояния"
      className="flex h-7 w-full shrink-0 items-center justify-between gap-4 border-t border-border-subtle bg-chrome px-3 text-[0.6875rem] text-text-muted select-none"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden whitespace-nowrap">
        <button
          type="button"
          aria-pressed={isProblemsOpen}
          onClick={() => {
            if (activeSection === 'audit') {
              toggleAuditBottomPanelTab('problems');
            } else {
              toggleBottomPanelTab('problems');
            }
          }}
          title={`Ошибки: ${statusSummary.errorCount}, предупреждения: ${statusSummary.warningCount} — открыть нижнюю панель`}
          className={cn(
            'focus-ring inline-flex h-5 shrink-0 cursor-pointer items-center gap-2.5 rounded-[var(--radius-xs)] px-1.5',
            isProblemsOpen
              ? 'bg-surface/75 text-text-primary'
              : 'text-text-secondary hover:bg-surface/60 hover:text-text-primary'
          )}
        >
          <span className="inline-flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger-text)]" />
            <span className="tabular-nums">
              {statusSummary.errorCount.toLocaleString('ru-RU')}
            </span>
          </span>

          <span className="inline-flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
            <span className="tabular-nums">
              {statusSummary.warningCount.toLocaleString('ru-RU')}
            </span>
          </span>
        </button>

        <span className="min-w-0 truncate text-text-muted" title={statusSummary.contextLabel}>
          {statusSummary.contextLabel}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
        <div
          role="group"
          aria-label="Масштаб интерфейса"
          className="flex items-center gap-0.5"
        >
          <button
            type="button"
            disabled={uiScale <= UI_SCALE_MIN}
            onClick={() => stepUiScale('out')}
            aria-label="Уменьшить масштаб интерфейса"
            title="Уменьшить масштаб"
            className="focus-ring inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] text-text-muted hover:bg-surface/60 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-text-muted"
          >
            <Minus className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={resetUiScale}
            aria-label={`Текущий масштаб ${scalePercent}%, нажать для сброса до 100%`}
            title={
              isDefaultScale
                ? 'Масштаб интерфейса 100%'
                : 'Сбросить масштаб интерфейса (100%)'
            }
            className={cn(
              'focus-ring inline-flex h-5 cursor-pointer items-center gap-1 rounded-[var(--radius-xs)] px-1.5 font-mono text-[0.6875rem] tabular-nums hover:bg-surface/60 hover:text-text-primary',
              isDefaultScale ? 'text-text-secondary' : 'text-text-primary'
            )}
          >
            <ZoomIn className="h-3 w-3 shrink-0 text-text-muted" />
            <span>{scalePercent}%</span>
          </button>

          <button
            type="button"
            disabled={uiScale >= UI_SCALE_MAX}
            onClick={() => stepUiScale('in')}
            aria-label="Увеличить масштаб интерфейса"
            title="Увеличить масштаб"
            className="focus-ring inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-[var(--radius-xs)] text-text-muted hover:bg-surface/60 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-text-muted"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        <span aria-hidden="true" className="h-3 w-px bg-border-subtle" />

        <button
          type="button"
          aria-pressed={wordWrap}
          onClick={toggleWordWrap}
          title={
            wordWrap
              ? 'Отключить перенос строк в таблице, редакторе и инспекторе'
              : 'Включить перенос строк по словам в таблице, редакторе и инспекторе'
          }
          className={cn(
            'focus-ring inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-[var(--radius-xs)] px-1.5 text-[0.6875rem] whitespace-nowrap',
            wordWrap
              ? 'text-accent hover:bg-surface/60'
              : 'text-text-muted hover:bg-surface/60 hover:text-text-primary'
          )}
        >
          <WrapText className="h-3.5 w-3.5 shrink-0" />
          <span>Перенос</span>
        </button>
      </div>
    </footer>
  );
}
