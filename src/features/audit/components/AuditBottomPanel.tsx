import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  Info,
  Minus,
  Play,
  Wrench,
} from 'lucide-react';
import {
  AUDIT_FINDING_STATUS_LABELS,
  AUDIT_SCENARIO_META,
  AUDIT_SEVERITY_META,
  formatAuditTimestamp,
} from '@/entities/audit/types';
import { buildAuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import { formatDisplayCellValue } from '@/features/audit/engine/evaluator';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';
import { cn } from '@/shared/lib/cn';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { Select, type SelectOption } from '@/shared/ui/Select';
import { useAuditStore } from '@/store/auditStore';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

function getSeverityBadgeVariant(
  severity: 'critical' | 'high' | 'medium' | 'low'
): 'danger' | 'warning' | 'accent' | 'neutral' {
  if (severity === 'critical') return 'danger';
  if (severity === 'high') return 'warning';
  if (severity === 'medium') return 'accent';
  return 'neutral';
}

interface ResultCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  ariaLabel: string;
  onCheckedChange: (checked: boolean) => void;
}

function ResultCheckbox({
  checked,
  indeterminate = false,
  ariaLabel,
  onCheckedChange,
}: ResultCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-label={ariaLabel}
      aria-checked={indeterminate ? 'mixed' : checked}
      onClick={(e) => {
        e.stopPropagation();
        onCheckedChange(!checked);
      }}
      className={cn(
        'focus-ring inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-[3px] border transition-colors',
        checked || indeterminate
          ? 'border-accent bg-accent text-white'
          : 'border-border-strong bg-transparent hover:border-text-secondary'
      )}
    >
      {indeterminate ? (
        <Minus className="h-2.5 w-2.5 stroke-[2.5]" />
      ) : checked ? (
        <Check className="h-2.5 w-2.5 stroke-[2.5]" />
      ) : null}
    </button>
  );
}

export function AuditBottomPanelHeaderTabs() {
  const auditBottomPanelTab = useWorkspaceStore((state) => state.auditBottomPanelTab);
  const setAuditBottomPanelTab = useWorkspaceStore((state) => state.setAuditBottomPanelTab);

  const scripts = useAuditStore((state) => state.scripts);
  const activeTabId = useAuditStore((state) => state.activeTabId);
  const draftCodeByScriptId = useAuditStore((state) => state.draftCodeByScriptId);
  const runs = useAuditStore((state) => state.runs);
  const selectedRunId = useAuditStore((state) => state.selectedRunId);
  const findings = useAuditStore((state) => state.findings);

  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);

  const schema = useMemo(() => buildAuditProjectSchema(files, datasets), [files, datasets]);
  const activeScript = useMemo(
    () => (activeTabId ? scripts.find((s) => s.id === activeTabId) ?? null : null),
    [activeTabId, scripts]
  );

  const activeDiagnosticsCount = useMemo(() => {
    if (!activeScript) return 0;
    const code = draftCodeByScriptId[activeScript.id] ?? activeScript.code;
    return analyzeAuditDsl(code, schema).diagnostics.length;
  }, [activeScript, draftCodeByScriptId, schema]);

  const activeRun = useMemo(() => {
    if (runs.length === 0) return null;
    if (selectedRunId) {
      const found = runs.find((r) => r.id === selectedRunId);
      if (found) return found;
    }
    return runs[0] ?? null;
  }, [runs, selectedRunId]);

  const failedRunAdd =
    activeRun && (activeRun.status === 'failed' || activeRun.status === 'cancelled') ? 1 : 0;
  const totalProblemsCount = activeDiagnosticsCount + failedRunAdd;

  return (
    <div role="tablist" aria-label="Разделы нижней панели аудита" className="flex items-center gap-4">
      <button
        type="button"
        role="tab"
        aria-selected={auditBottomPanelTab === 'results'}
        onClick={() => setAuditBottomPanelTab('results')}
        className={cn(
          'relative flex h-9 cursor-pointer items-center gap-1.5 text-[0.6875rem] tracking-wide uppercase outline-none',
          auditBottomPanelTab === 'results'
            ? 'text-text-primary'
            : 'text-text-muted hover:text-text-secondary'
        )}
      >
        <span>Результаты</span>
        {activeRun && activeRun.matchedCount > 0 && (
          <span className="font-mono text-[0.625rem] tabular-nums text-text-muted">
            {activeRun.matchedCount.toLocaleString('ru-RU')}
          </span>
        )}
        {auditBottomPanelTab === 'results' && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-accent"
          />
        )}
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={auditBottomPanelTab === 'problems'}
        onClick={() => setAuditBottomPanelTab('problems')}
        className={cn(
          'relative flex h-9 cursor-pointer items-center gap-1.5 text-[0.6875rem] tracking-wide uppercase outline-none',
          auditBottomPanelTab === 'problems'
            ? 'text-text-primary'
            : 'text-text-muted hover:text-text-secondary'
        )}
      >
        <span>Проблемы</span>
        {totalProblemsCount > 0 && (
          <span className="font-mono text-[0.625rem] tabular-nums text-text-muted">
            {totalProblemsCount.toLocaleString('ru-RU')}
          </span>
        )}
        {auditBottomPanelTab === 'problems' && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-accent"
          />
        )}
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={auditBottomPanelTab === 'history'}
        onClick={() => setAuditBottomPanelTab('history')}
        className={cn(
          'relative flex h-9 cursor-pointer items-center gap-1.5 text-[0.6875rem] tracking-wide uppercase outline-none',
          auditBottomPanelTab === 'history'
            ? 'text-text-primary'
            : 'text-text-muted hover:text-text-secondary'
        )}
      >
        <span>История</span>
        {(runs.length > 0 || findings.length > 0) && (
          <span className="font-mono text-[0.625rem] tabular-nums text-text-muted">
            {runs.length} / {findings.length}
          </span>
        )}
        {auditBottomPanelTab === 'history' && (
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-accent"
          />
        )}
      </button>
    </div>
  );
}

export function AuditBottomPanel() {
  const auditBottomPanelTab = useWorkspaceStore((state) => state.auditBottomPanelTab);
  const setAuditBottomPanelTab = useWorkspaceStore((state) => state.setAuditBottomPanelTab);
  const setInspectorVisible = useWorkspaceStore((state) => state.setInspectorVisible);

  const scripts = useAuditStore((state) => state.scripts);
  const activeTabId = useAuditStore((state) => state.activeTabId);
  const draftCodeByScriptId = useAuditStore((state) => state.draftCodeByScriptId);
  const runs = useAuditStore((state) => state.runs);
  const results = useAuditStore((state) => state.results);
  const findings = useAuditStore((state) => state.findings);
  const selectedRunId = useAuditStore((state) => state.selectedRunId);
  const selectedResultId = useAuditStore((state) => state.selectedResultId);
  const selectedFindingId = useAuditStore((state) => state.selectedFindingId);

  const setSelectedRunId = useAuditStore((state) => state.setSelectedRunId);
  const setSelectedResultId = useAuditStore((state) => state.setSelectedResultId);
  const setSelectedFindingId = useAuditStore((state) => state.setSelectedFindingId);
  const openScriptTab = useAuditStore((state) => state.openScriptTab);
  const updateDraftCode = useAuditStore((state) => state.updateDraftCode);
  const requestJumpToLocation = useAuditStore((state) => state.requestJumpToLocation);
  const createFindingsFromResults = useAuditStore((state) => state.createFindingsFromResults);

  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);

  const schema = useMemo(() => buildAuditProjectSchema(files, datasets), [files, datasets]);

  const [checkedByRun, setCheckedByRun] = useState<Record<string, string[]>>({});
  const [historySubTab, setHistorySubTab] = useState<'runs' | 'findings'>('runs');
  const [creatingFindings, setCreatingFindings] = useState(false);

  const activeScript = useMemo(
    () => (activeTabId ? scripts.find((s) => s.id === activeTabId) ?? null : null),
    [activeTabId, scripts]
  );

  const activeCode = useMemo(() => {
    if (!activeScript) return '';
    return draftCodeByScriptId[activeScript.id] ?? activeScript.code;
  }, [activeScript, draftCodeByScriptId]);

  const activeAnalysis = useMemo(() => {
    if (!activeScript) return null;
    return analyzeAuditDsl(activeCode, schema);
  }, [activeScript, activeCode, schema]);

  const activeRun = useMemo(() => {
    if (runs.length === 0) return null;
    if (selectedRunId) {
      const exact = runs.find((r) => r.id === selectedRunId);
      if (exact) return exact;
    }
    return runs[0] ?? null;
  }, [runs, selectedRunId]);

  const activeRunResults = useMemo(() => {
    if (!activeRun) return [];
    return results.filter((r) => r.runId === activeRun.id);
  }, [activeRun, results]);

  const findingsById = useMemo(
    () => new Map(findings.map((f) => [f.id, f])),
    [findings]
  );

  const runSelectOptions = useMemo<SelectOption[]>(
    () =>
      runs.map((r) => ({
        value: r.id,
        label: `${r.scriptName} · ${formatAuditTimestamp(r.startedAt)}`,
        hint: `${AUDIT_SCENARIO_META[r.mode].shortLabel} · найдено: ${r.matchedCount}`,
      })),
    [runs]
  );

  const checkedIdsForActiveRun = useMemo(() => {
    if (!activeRun) return [];
    const validSet = new Set(activeRunResults.map((r) => r.id));
    return (checkedByRun[activeRun.id] ?? []).filter((id) => validSet.has(id));
  }, [activeRun, activeRunResults, checkedByRun]);

  const toggleResultChecked = (resultId: string, nextChecked: boolean) => {
    if (!activeRun) return;
    setCheckedByRun((prev) => {
      const current = prev[activeRun.id] ?? [];
      const next = nextChecked
        ? Array.from(new Set([...current, resultId]))
        : current.filter((id) => id !== resultId);
      return { ...prev, [activeRun.id]: next };
    });
  };

  const toggleAllResults = (nextChecked: boolean) => {
    if (!activeRun) return;
    setCheckedByRun((prev) => ({
      ...prev,
      [activeRun.id]: nextChecked ? activeRunResults.map((r) => r.id) : [],
    }));
  };

  const handleCreateFindings = async () => {
    if (!activeRun || activeRun.mode === 'formula') return;
    const idsToCreate =
      checkedIdsForActiveRun.length > 0
        ? checkedIdsForActiveRun
        : selectedResultId && activeRunResults.some((r) => r.id === selectedResultId)
          ? [selectedResultId]
          : [];
    if (idsToCreate.length === 0) return;

    setCreatingFindings(true);
    try {
      const outcome = await createFindingsFromResults(idsToCreate);
      if (outcome.createdCount > 0) {
        setInspectorVisible(true);
      }
    } finally {
      setCreatingFindings(false);
    }
  };

  if (auditBottomPanelTab === 'results') {
    if (!activeRun) {
      return (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
          <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
            <Play className="h-4 w-4 shrink-0 text-text-muted" />
            <span>Запустите правило, сверку или формулу, чтобы увидеть результаты.</span>
          </div>
        </div>
      );
    }

    const canCreateFindings = activeRun.mode !== 'formula';
    const targetCreateCount =
      checkedIdsForActiveRun.length > 0
        ? checkedIdsForActiveRun.length
        : selectedResultId && activeRunResults.some((r) => r.id === selectedResultId)
          ? 1
          : 0;

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-panel-subtle px-3 py-1 text-[0.6875rem]">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {runSelectOptions.length > 0 && (
              <Select
                compact
                ariaLabel="Выбрать запуск аудита"
                value={activeRun.id}
                onValueChange={(nextId) => setSelectedRunId(nextId)}
                options={runSelectOptions}
                className="max-w-[16rem]"
              />
            )}

            <Badge variant="neutral">{AUDIT_SCENARIO_META[activeRun.mode].label}</Badge>

            <span className="text-text-secondary tabular-nums">
              Проверено: <strong className="font-medium text-text-primary">{activeRun.scannedRows.toLocaleString('ru-RU')}</strong>
            </span>
            <span className="text-text-secondary tabular-nums">
              Найдено: <strong className="font-medium text-text-primary">{activeRun.matchedCount.toLocaleString('ru-RU')}</strong>
            </span>
            <span className="font-mono text-text-muted tabular-nums">{activeRun.durationMs} мс</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {canCreateFindings ? (
              <Button
                size="sm"
                variant="primary"
                disabled={targetCreateCount === 0 || creatingFindings}
                onClick={() => void handleCreateFindings()}
                className="h-6 px-2 text-[0.6875rem]"
              >
                <ClipboardCheck className="h-3 w-3" />
                <span>
                  Создать замечание
                  {targetCreateCount > 0 ? ` (${targetCreateCount})` : ''}
                </span>
              </Button>
            ) : (
              <span className="text-[0.6875rem] text-text-muted">
                Формулы вычисляют таблицу без создания замечаний
              </span>
            )}
          </div>
        </div>

        {(activeRun.status === 'failed' || activeRun.status === 'cancelled') && (
          <div
            className={cn(
              'flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-xs',
              activeRun.status === 'failed'
                ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text)]'
                : 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
            )}
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{activeRun.errorMessage ?? 'Выполнение остановлено.'}</span>
          </div>
        )}

        {activeRunResults.length === 0 ? (
          <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
            <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success-text)]" />
              <span>
                {activeRun.status === 'completed'
                  ? activeRun.mode === 'formula'
                    ? 'Вычисление не вернуло ни одной строки.'
                    : 'Нарушений и расхождений по выбранному запросу не обнаружено.'
                  : 'Нет данных результата для этого запуска.'}
              </span>
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-border-subtle bg-panel-subtle text-[0.6875rem] text-text-secondary">
                <tr>
                  {canCreateFindings && (
                    <th className="w-8 px-2.5 py-1.5">
                      <ResultCheckbox
                        ariaLabel="Выбрать все строки результатов"
                        checked={
                          activeRunResults.length > 0 &&
                          checkedIdsForActiveRun.length === activeRunResults.length
                        }
                        indeterminate={
                          checkedIdsForActiveRun.length > 0 &&
                          checkedIdsForActiveRun.length < activeRunResults.length
                        }
                        onCheckedChange={toggleAllResults}
                      />
                    </th>
                  )}
                  <th className="w-10 px-2 py-1.5 font-normal text-text-muted">#</th>
                  {activeRun.columns.map((col) => (
                    <th key={col.key} className="max-w-[14rem] truncate px-2.5 py-1.5 font-medium">
                      {col.label}
                    </th>
                  ))}
                  {canCreateFindings && (
                    <>
                      <th className="px-2.5 py-1.5 font-medium">Важность</th>
                      <th className="min-w-[12rem] px-2.5 py-1.5 font-medium">Сообщение</th>
                    </>
                  )}
                  <th className="px-2.5 py-1.5 font-medium">Источник / строка</th>
                  {canCreateFindings && (
                    <th className="px-2.5 py-1.5 font-medium">Замечание</th>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-border-subtle">
                {activeRunResults.map((row, idx) => {
                  const isSelected = selectedResultId === row.id;
                  const isChecked = checkedIdsForActiveRun.includes(row.id);
                  const linkedFinding = row.linkedFindingId
                    ? findingsById.get(row.linkedFindingId)
                    : undefined;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => {
                        setSelectedFindingId(null);
                        setSelectedResultId(row.id);
                        setInspectorVisible(true);
                      }}
                      className={cn(
                        'cursor-pointer transition-colors',
                        isSelected ? 'bg-accent-subtle/40' : 'hover:bg-surface/60'
                      )}
                    >
                      {canCreateFindings && (
                        <td
                          className="px-2.5 py-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ResultCheckbox
                            ariaLabel={`Выбрать результат № ${idx + 1}`}
                            checked={isChecked}
                            onCheckedChange={(checked) => toggleResultChecked(row.id, checked)}
                          />
                        </td>
                      )}

                      <td className="px-2 py-1.5 font-mono text-[0.6875rem] tabular-nums text-text-muted">
                        {idx + 1}
                      </td>

                      {activeRun.columns.map((col) => {
                        const rawVal = row.values[col.key];
                        const isNull = rawVal === null || rawVal === undefined;
                        return (
                          <td
                            key={col.key}
                            className={cn(
                              'max-w-[16rem] truncate px-2.5 py-1.5',
                              isNull
                                ? 'font-mono text-[0.6875rem] text-text-muted italic'
                                : typeof rawVal === 'number'
                                  ? 'font-mono tabular-nums text-text-primary'
                                  : 'text-text-primary'
                            )}
                            title={formatDisplayCellValue(rawVal)}
                          >
                            {formatDisplayCellValue(rawVal)}
                          </td>
                        );
                      })}

                      {canCreateFindings && (
                        <>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            {row.severity ? (
                              <Badge variant={getSeverityBadgeVariant(row.severity)}>
                                {AUDIT_SEVERITY_META[row.severity].ruLabel}
                              </Badge>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td
                            className="max-w-[18rem] truncate px-2.5 py-1.5 text-text-secondary"
                            title={row.message ?? ''}
                          >
                            {row.message || '—'}
                          </td>
                        </>
                      )}

                      <td className="px-2.5 py-1.5 whitespace-nowrap font-mono text-[0.6875rem] text-text-muted">
                        {row.groupedRowCount && row.groupedRowCount > 1
                          ? `группа (${row.groupedRowCount} стр.)`
                          : row.sourceRefs.length === 0
                            ? '—'
                            : row.sourceRefs
                                .map((ref) => `${ref.datasetName} · стр. ${ref.rowNumber}`)
                                .join(' + ')}
                      </td>

                      {canCreateFindings && (
                        <td className="px-2.5 py-1.5 whitespace-nowrap">
                          {linkedFinding ? (
                            <Badge variant="accent" monospace>
                              {linkedFinding.code}
                            </Badge>
                          ) : (
                            <span className="text-[0.6875rem] text-text-muted">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (auditBottomPanelTab === 'problems') {
    const diagnostics = activeAnalysis?.diagnostics ?? [];
    const runFailure =
      activeRun && (activeRun.status === 'failed' || activeRun.status === 'cancelled')
        ? activeRun
        : null;

    if (!activeScript && !runFailure) {
      return (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
          <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
            <Info className="h-4 w-4 shrink-0 text-text-muted" />
            <span>Откройте скрипт аудита для проверки синтаксиса и привязки к источникам.</span>
          </div>
        </div>
      );
    }

    if (diagnostics.length === 0 && !runFailure) {
      return (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
          <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success-text)]" />
            <span>Ошибок и предупреждений в «{activeScript?.name}» не обнаружено.</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {runFailure && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-1.5 text-xs text-[var(--status-danger-text)]">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Последний запуск «{runFailure.scriptName}»: {runFailure.errorMessage}
              </span>
            </span>
          </div>
        )}

        <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto">
          {diagnostics.map((diag) => (
            <div
              key={diag.id}
              onClick={() => {
                if (activeScript) {
                  requestJumpToLocation(activeScript.id, diag.span.line, diag.span.column);
                }
              }}
              className="flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-xs hover:bg-surface/60"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {diag.severity === 'error' ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger-text)]" />
                ) : diag.severity === 'warning' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning-text)]" />
                ) : (
                  <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
                )}
                <span className="truncate text-text-primary">{diag.message}</span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {activeScript &&
                  diag.quickFixes?.map((fix, idx) => (
                    <Button
                      key={`${diag.id}-fix-${idx}`}
                      size="sm"
                      variant="secondary"
                      className="h-5 px-1.5 text-[0.6875rem]"
                      onClick={(e) => {
                        e.stopPropagation();
                        const patched =
                          activeCode.slice(0, fix.from) +
                          fix.replacement +
                          activeCode.slice(fix.to);
                        updateDraftCode(activeScript.id, patched);
                      }}
                    >
                      <Wrench className="h-2.5 w-2.5" />
                      <span>{fix.label}</span>
                    </Button>
                  ))}

                <span className="font-mono text-[0.6875rem] tabular-nums text-text-muted">
                  стр. {diag.span.line}, кол. {diag.span.column}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex h-7 shrink-0 items-center gap-3 border-b border-border-subtle bg-panel-subtle px-3 text-[0.6875rem]">
        <button
          type="button"
          onClick={() => setHistorySubTab('runs')}
          className={cn(
            'cursor-pointer whitespace-nowrap',
            historySubTab === 'runs'
              ? 'text-text-primary'
              : 'text-text-muted hover:text-text-secondary'
          )}
        >
          Запуски · {runs.length}
        </button>
        <button
          type="button"
          onClick={() => setHistorySubTab('findings')}
          className={cn(
            'cursor-pointer whitespace-nowrap',
            historySubTab === 'findings'
              ? 'text-text-primary'
              : 'text-text-muted hover:text-text-secondary'
          )}
        >
          Замечания проекта · {findings.length}
        </button>
      </div>

      {historySubTab === 'runs' ? (
        runs.length === 0 ? (
          <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
            <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
              <Clock className="h-4 w-4 shrink-0 text-text-muted" />
              <span>История запусков пока пуста.</span>
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => {
                  setSelectedRunId(run.id);
                  openScriptTab(run.scriptId);
                  setAuditBottomPanelTab('results');
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-surface/60',
                  activeRun?.id === run.id && 'bg-surface/40'
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Badge
                    variant={
                      run.status === 'completed'
                        ? 'success'
                        : run.status === 'cancelled'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {run.status === 'completed'
                      ? 'Выполнено'
                      : run.status === 'cancelled'
                        ? 'Отменено'
                        : 'Ошибка'}
                  </Badge>
                  <span className="truncate font-medium text-text-primary">
                    {run.scriptName}
                  </span>
                  <span className="text-[0.6875rem] text-text-muted">
                    {AUDIT_SCENARIO_META[run.mode].shortLabel}
                  </span>
                  {run.errorMessage && (
                    <span className="truncate text-[0.6875rem] text-[var(--status-danger-text)]">
                      {run.errorMessage}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-3 font-mono text-[0.6875rem] tabular-nums text-text-muted">
                  <span>
                    {run.matchedCount} / {run.scannedRows}
                  </span>
                  <span>{run.durationMs} мс</span>
                  <span>{formatAuditTimestamp(run.startedAt)}</span>
                </div>
              </button>
            ))}
          </div>
        )
      ) : findings.length === 0 ? (
        <div className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center">
          <div className="m-auto flex items-center justify-center gap-2 text-xs text-text-secondary">
            <FileWarning className="h-4 w-4 shrink-0 text-text-muted" />
            <span>
              Замечания ещё не созданы. Отметьте строки во вкладке «Результаты» и нажмите «Создать замечание».
            </span>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto">
          {findings.map((finding) => (
            <button
              key={finding.id}
              type="button"
              onClick={() => {
                setSelectedResultId(null);
                setSelectedFindingId(finding.id);
                setInspectorVisible(true);
              }}
              className={cn(
                'flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-surface/60',
                selectedFindingId === finding.id && 'bg-accent-subtle/40'
              )}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Badge variant="accent" monospace>
                  {finding.code}
                </Badge>
                <Badge variant={getSeverityBadgeVariant(finding.severity)}>
                  {AUDIT_SEVERITY_META[finding.severity].ruLabel}
                </Badge>
                <span className="truncate text-text-primary">{finding.title}</span>
              </div>

              <div className="flex shrink-0 items-center gap-2.5 text-[0.6875rem] text-text-muted">
                <span>{AUDIT_FINDING_STATUS_LABELS[finding.status]}</span>
                <span>·</span>
                <span>{finding.assignee}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
