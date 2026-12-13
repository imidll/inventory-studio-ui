import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  ClipboardCheck,
  ExternalLink,
  Folder,
  GitCompareArrows,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  AUDIT_FINDING_STATUS_LABELS,
  AUDIT_SCENARIO_META,
  AUDIT_SEVERITY_META,
  formatAuditTimestamp,
  type AuditFinding,
  type AuditFindingStatus,
  type AuditResultRow,
  type AuditScenarioMode,
  type AuditSourceRowRef,
} from '@/entities/audit/types';
import { buildAuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import { formatDisplayCellValue } from '@/features/audit/engine/evaluator';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';
import { cn } from '@/shared/lib/cn';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { Select, type SelectOption } from '@/shared/ui/Select';
import { Switch } from '@/shared/ui/Switch';
import { Textarea } from '@/shared/ui/Textarea';
import { useAuditStore } from '@/store/auditStore';
import { useSourcesStore } from '@/store/sourcesStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

const ASSIGNEE_OPTIONS: SelectOption[] = [
  { value: 'Штаб № 2', label: 'Штаб № 2' },
  { value: 'Штаб № 1', label: 'Штаб № 1' },
  { value: 'Руководитель аудита', label: 'Руководитель аудита' },
];

const FINDING_STATUS_LIST: AuditFindingStatus[] = [
  'open',
  'in_progress',
  'resolved',
  'dismissed',
];

function getScenarioIcon(mode: AuditScenarioMode) {
  if (mode === 'reconciliation') {
    return <GitCompareArrows className="h-4 w-4 text-text-secondary" />;
  }
  if (mode === 'formula') {
    return <Calculator className="h-4 w-4 text-text-secondary" />;
  }
  return <ShieldCheck className="h-4 w-4 text-text-secondary" />;
}

function getSeverityBadgeVariant(
  severity: 'critical' | 'high' | 'medium' | 'low'
): 'danger' | 'warning' | 'accent' | 'neutral' {
  if (severity === 'critical') return 'danger';
  if (severity === 'high') return 'warning';
  if (severity === 'medium') return 'accent';
  return 'neutral';
}

function SourceProvenanceList({
  refs,
  onOpenRef,
}: {
  refs: AuditSourceRowRef[];
  onOpenRef: (ref: AuditSourceRowRef) => void;
}) {
  if (refs.length === 0) {
    return (
      <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs text-text-muted">
        Прямые ссылки на строки источников недоступны (агрегированный результат).
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {refs.map((ref, idx) => (
        <div
          key={`${ref.datasetId}:${ref.rowNumber}:${idx}`}
          className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle px-2.5 py-2 text-xs"
        >
          <div className="min-w-0">
            <div className="truncate font-medium text-text-primary">
              {ref.fileName} · {ref.datasetName}
            </div>
            <div className="mt-0.5 font-mono text-[0.6875rem] text-text-muted tabular-nums">
              {ref.alias ? `${ref.alias} · ` : ''}строка {ref.rowNumber}
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="h-6 shrink-0 px-2 text-[0.6875rem]"
            onClick={() => onOpenRef(ref)}
          >
            <ExternalLink className="h-3 w-3" />
            <span>Открыть</span>
          </Button>
        </div>
      ))}
    </div>
  );
}

function FindingInspectorView({
  finding,
  columnLabels,
  onBack,
  onOpenRef,
}: {
  finding: AuditFinding;
  columnLabels?: Record<string, string>;
  onBack: () => void;
  onOpenRef: (ref: AuditSourceRowRef) => void;
}) {
  const changeFindingStatus = useAuditStore((state) => state.changeFindingStatus);
  const changeFindingAssignee = useAuditStore((state) => state.changeFindingAssignee);
  const removeFinding = useAuditStore((state) => state.removeFinding);

  const assigneeOptions = useMemo(() => {
    const exists = ASSIGNEE_OPTIONS.some((opt) => opt.value === finding.assignee);
    return exists
      ? ASSIGNEE_OPTIONS
      : [{ value: finding.assignee, label: finding.assignee }, ...ASSIGNEE_OPTIONS];
  }, [finding.assignee]);

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      <button
        type="button"
        onClick={onBack}
        className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-xs)] px-1 py-0.5 text-[0.6875rem] text-text-muted hover:bg-surface hover:text-text-primary"
      >
        <ArrowLeft className="h-3 w-3" />
        <span>К свойствам скрипта</span>
      </button>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="accent" monospace>
            {finding.code}
          </Badge>
          <Badge variant={getSeverityBadgeVariant(finding.severity)}>
            {AUDIT_SEVERITY_META[finding.severity].ruLabel}
          </Badge>
          <Badge variant="neutral">{AUDIT_SCENARIO_META[finding.mode].shortLabel}</Badge>
        </div>
        <div className="text-xs leading-snug font-medium text-text-primary">{finding.title}</div>
        <p className="text-[0.6875rem] leading-relaxed text-text-secondary">
          {finding.description}
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">Статус</div>
        <div className="grid grid-cols-2 gap-1.5">
          {FINDING_STATUS_LIST.map((status) => (
            <Button
              key={status}
              size="sm"
              variant={finding.status === status ? 'primary' : 'secondary'}
              className="h-7 justify-center text-[0.6875rem]"
              onClick={() => void changeFindingStatus(finding.id, status)}
            >
              {AUDIT_FINDING_STATUS_LABELS[status]}
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">
          Ответственный
        </div>
        <Select
          ariaLabel="Ответственный по замечанию"
          value={finding.assignee}
          options={assigneeOptions}
          onValueChange={(next) => void changeFindingAssignee(finding.id, next)}
        />
      </div>

      <div className="space-y-1.5">
        <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">
          Источники и строки
        </div>
        <SourceProvenanceList refs={finding.sourceRefs} onOpenRef={onOpenRef} />
      </div>

      {Object.keys(finding.values).length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">
            Значения записи
          </div>
          <dl className="space-y-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
            {Object.entries(finding.values).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="max-w-[48%] shrink-0 break-words text-text-muted">
                  {columnLabels?.[k] ?? k}
                </dt>
                <dd
                  className={cn(
                    'min-w-0 text-right break-words',
                    v === null || v === undefined
                      ? 'font-mono text-text-muted italic'
                      : typeof v === 'number'
                        ? 'font-mono tabular-nums text-text-primary'
                        : 'text-text-primary'
                  )}
                >
                  {formatDisplayCellValue(v)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="border-t border-border-subtle pt-3">
        <Button
          size="sm"
          variant="ghost"
          className="w-full justify-center text-[var(--status-danger-text)] hover:bg-[var(--status-danger-bg)]"
          onClick={() => void removeFinding(finding.id)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Удалить замечание</span>
        </Button>
      </div>
    </div>
  );
}

function ResultInspectorView({
  result,
  columnLabels,
  linkedFinding,
  onBack,
  onOpenFinding,
  onCreateFinding,
  onOpenRef,
}: {
  result: AuditResultRow;
  columnLabels?: Record<string, string>;
  linkedFinding: AuditFinding | null;
  onBack: () => void;
  onOpenFinding: (findingId: string) => void;
  onCreateFinding: (resultId: string) => void;
  onOpenRef: (ref: AuditSourceRowRef) => void;
}) {
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      <button
        type="button"
        onClick={onBack}
        className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-xs)] px-1 py-0.5 text-[0.6875rem] text-text-muted hover:bg-surface hover:text-text-primary"
      >
        <ArrowLeft className="h-3 w-3" />
        <span>К свойствам скрипта</span>
      </button>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="neutral">{AUDIT_SCENARIO_META[result.mode].label}</Badge>
          {result.severity && (
            <Badge variant={getSeverityBadgeVariant(result.severity)}>
              {AUDIT_SEVERITY_META[result.severity].ruLabel}
            </Badge>
          )}
        </div>
        <div className="text-xs font-medium text-text-primary">{result.scriptName}</div>
        {result.message && (
          <p className="text-[0.6875rem] leading-relaxed text-text-secondary">
            {result.message}
          </p>
        )}
      </div>

      {result.mode !== 'formula' && (
        <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          {linkedFinding ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[0.6875rem] text-text-muted">Связанное замечание</div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <Badge variant="accent" monospace>
                    {linkedFinding.code}
                  </Badge>
                  <span className="truncate text-text-primary">
                    {AUDIT_FINDING_STATUS_LABELS[linkedFinding.status]}
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="h-6 shrink-0 px-2 text-[0.6875rem]"
                onClick={() => onOpenFinding(linkedFinding.id)}
              >
                Открыть
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="primary"
              className="w-full justify-center text-xs"
              onClick={() => onCreateFinding(result.id)}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Создать замечание</span>
            </Button>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">
          Происхождение строки ({result.sourceRefs.length})
        </div>
        <SourceProvenanceList refs={result.sourceRefs} onOpenRef={onOpenRef} />
      </div>

      <div className="space-y-1.5">
        <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">
          Поля результата
        </div>
        <dl className="space-y-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          {Object.entries(result.values).map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <dt className="max-w-[48%] shrink-0 break-words text-text-muted">
                {columnLabels?.[k] ?? k}
              </dt>
              <dd
                className={cn(
                  'min-w-0 text-right break-words',
                  v === null || v === undefined
                    ? 'font-mono text-text-muted italic'
                    : typeof v === 'number'
                      ? 'font-mono tabular-nums text-text-primary'
                      : 'text-text-primary'
                )}
              >
                {formatDisplayCellValue(v)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function AuditInspector() {
  const folders = useAuditStore((state) => state.folders);
  const scripts = useAuditStore((state) => state.scripts);
  const runs = useAuditStore((state) => state.runs);
  const results = useAuditStore((state) => state.results);
  const findings = useAuditStore((state) => state.findings);
  const selection = useAuditStore((state) => state.selection);
  const activeTabId = useAuditStore((state) => state.activeTabId);
  const draftCodeByScriptId = useAuditStore((state) => state.draftCodeByScriptId);
  const selectedResultId = useAuditStore((state) => state.selectedResultId);
  const selectedFindingId = useAuditStore((state) => state.selectedFindingId);

  const setSelectedResultId = useAuditStore((state) => state.setSelectedResultId);
  const setSelectedFindingId = useAuditStore((state) => state.setSelectedFindingId);
  const toggleScriptEnabled = useAuditStore((state) => state.toggleScriptEnabled);
  const updateScriptDescription = useAuditStore((state) => state.updateScriptDescription);
  const runScript = useAuditStore((state) => state.runScript);
  const createFindingsFromResults = useAuditStore((state) => state.createFindingsFromResults);

  const files = useSourcesStore((state) => state.files);
  const datasets = useSourcesStore((state) => state.datasets);
  const openDatasetTab = useSourcesStore((state) => state.openDatasetTab);
  const setFocusedRow = useSourcesStore((state) => state.setFocusedRow);

  const setActiveSection = useWorkspaceStore((state) => state.setActiveSection);
  const openAuditBottomPanelTab = useWorkspaceStore((state) => state.openAuditBottomPanelTab);

  const schema = useMemo(() => buildAuditProjectSchema(files, datasets), [files, datasets]);

  const selectedFinding = useMemo(
    () =>
      selectedFindingId ? findings.find((f) => f.id === selectedFindingId) ?? null : null,
    [selectedFindingId, findings]
  );

  const selectedResult = useMemo(
    () => (selectedResultId ? results.find((r) => r.id === selectedResultId) ?? null : null),
    [selectedResultId, results]
  );

  const inspectedScript = useMemo(() => {
    if (selection.type === 'script') {
      return scripts.find((s) => s.id === selection.scriptId) ?? null;
    }
    if (activeTabId) {
      return scripts.find((s) => s.id === activeTabId) ?? null;
    }
    return null;
  }, [selection, activeTabId, scripts]);

  const inspectedFolder = useMemo(() => {
    if (selection.type === 'folder') {
      return folders.find((f) => f.id === selection.folderId) ?? null;
    }
    return null;
  }, [selection, folders]);

  const [descriptionDraftState, setDescriptionDraftState] = useState<{
    scriptId: string;
    text: string;
  } | null>(null);
  const descSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const descriptionDraft =
    inspectedScript && descriptionDraftState?.scriptId === inspectedScript.id
      ? descriptionDraftState.text
      : (inspectedScript?.description ?? '');

  useEffect(() => {
    return () => {
      if (descSaveTimerRef.current !== null) {
        clearTimeout(descSaveTimerRef.current);
      }
    };
  }, []);

  const handleOpenSourceRef = (ref: AuditSourceRowRef) => {
    setActiveSection('sources');
    openDatasetTab(ref.datasetId);
    window.setTimeout(() => {
      setFocusedRow(ref.rowNumber);
    }, 0);
  };

  const columnLabelsByRunId = useMemo(() => {
    const map = new Map<string, Record<string, string>>();
    for (const run of runs) {
      const labels: Record<string, string> = {};
      for (const col of run.columns) {
        labels[col.key] = col.label;
      }
      map.set(run.id, labels);
    }
    return map;
  }, [runs]);

  if (selectedFinding) {
    return (
      <FindingInspectorView
        finding={selectedFinding}
        columnLabels={selectedFinding.columnLabels ?? columnLabelsByRunId.get(selectedFinding.runId)}
        onBack={() => setSelectedFindingId(null)}
        onOpenRef={handleOpenSourceRef}
      />
    );
  }

  if (selectedResult) {
    const linked = selectedResult.linkedFindingId
      ? findings.find((f) => f.id === selectedResult.linkedFindingId) ?? null
      : null;
    return (
      <ResultInspectorView
        result={selectedResult}
        columnLabels={columnLabelsByRunId.get(selectedResult.runId)}
        linkedFinding={linked}
        onBack={() => setSelectedResultId(null)}
        onOpenFinding={(findingId) => {
          setSelectedResultId(null);
          setSelectedFindingId(findingId);
        }}
        onCreateFinding={(resultId) => void createFindingsFromResults([resultId])}
        onOpenRef={handleOpenSourceRef}
      />
    );
  }

  if (inspectedScript) {
    const code = draftCodeByScriptId[inspectedScript.id] ?? inspectedScript.code;
    const analysis = analyzeAuditDsl(code, schema);
    const hasErrors = analysis.hasErrors;

    return (
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle">
            {getScenarioIcon(inspectedScript.mode)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-text-primary" title={inspectedScript.name}>
              {inspectedScript.name}
            </div>
            <div className="mt-0.5 text-[0.6875rem] text-text-muted">
              {AUDIT_SCENARIO_META[inspectedScript.mode].label}
            </div>
          </div>
        </div>

        <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5">
          <Switch
            checked={inspectedScript.enabled}
            onCheckedChange={() => void toggleScriptEnabled(inspectedScript.id)}
            label="Правило активно"
            description="Отключённые скрипты не запускаются до повторного включения."
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="audit-inspector-description"
            className="block text-[0.6875rem] tracking-wide text-text-muted uppercase"
          >
            Описание (необязательно)
          </label>
          <Textarea
            id="audit-inspector-description"
            value={descriptionDraft}
            maxLength={240}
            placeholder="Краткое назначение проверки..."
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.preventDefault();
            }}
            onPaste={(e) => {
              e.preventDefault();
              const text = e.clipboardData
                .getData('text/plain')
                .replace(/[\r\n]+/g, ' ');
              const next = `${descriptionDraft}${text}`.slice(0, 240);
              setDescriptionDraftState({ scriptId: inspectedScript.id, text: next });
              void updateScriptDescription(inspectedScript.id, next);
            }}
            onChange={(e) => {
              const sanitized = e.target.value.replace(/[\r\n]+/g, ' ');
              setDescriptionDraftState({ scriptId: inspectedScript.id, text: sanitized });
              if (descSaveTimerRef.current !== null) {
                clearTimeout(descSaveTimerRef.current);
              }
              descSaveTimerRef.current = setTimeout(() => {
                descSaveTimerRef.current = null;
                void updateScriptDescription(inspectedScript.id, sanitized);
              }, 240);
            }}
            onBlur={() => {
              if (descSaveTimerRef.current !== null) {
                clearTimeout(descSaveTimerRef.current);
                descSaveTimerRef.current = null;
              }
              void updateScriptDescription(inspectedScript.id, descriptionDraft);
              setDescriptionDraftState(null);
            }}
          />
        </div>

        <div className="space-y-1.5">
          <div className="text-[0.6875rem] tracking-wide text-text-muted uppercase">
            Привязанные источники ({analysis.sources.length})
          </div>
          {analysis.sources.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs text-text-muted">
              Источники не определены или отсутствуют в проекте.
            </div>
          ) : (
            <div className="space-y-1.5">
              {analysis.sources.map((src) => (
                <div
                  key={`${src.alias}:${src.dataset.datasetId}`}
                  className="rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[0.6875rem] text-accent">{src.alias}</span>
                    <span className="font-mono text-[0.6875rem] text-text-muted tabular-nums">
                      {src.dataset.rowCount.toLocaleString('ru-RU')} стр.
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-text-primary">
                    {src.dataset.fileName} · {src.dataset.datasetName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <dl className="space-y-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Создан</dt>
            <dd className="tabular-nums text-text-primary">
              {formatAuditTimestamp(inspectedScript.createdAt)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Изменён</dt>
            <dd className="tabular-nums text-text-primary">
              {formatAuditTimestamp(inspectedScript.updatedAt)}
            </dd>
          </div>
        </dl>

        <Button
          size="sm"
          variant="primary"
          disabled={!inspectedScript.enabled || hasErrors}
          onClick={() => {
            void runScript(inspectedScript.id).then((run) => {
              if (run) {
                openAuditBottomPanelTab(run.status === 'failed' ? 'problems' : 'results');
              }
            });
          }}
          className="w-full justify-center text-xs"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Запустить проверку</span>
        </Button>
      </div>
    );
  }

  if (inspectedFolder) {
    const scriptsInFolder = scripts.filter((s) => s.folderId === inspectedFolder.id).length;
    const childFolders = folders.filter((f) => f.parentId === inspectedFolder.id).length;
    return (
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-border-subtle bg-panel-subtle text-text-secondary">
            <Folder className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-text-primary">
              {inspectedFolder.name}
            </div>
            <div className="mt-0.5 text-[0.6875rem] text-text-muted">Папка аудита</div>
          </div>
        </div>

        <dl className="space-y-1.5 rounded-[var(--radius-md)] border border-border-subtle bg-panel-subtle p-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Скриптов внутри</dt>
            <dd className="font-mono tabular-nums text-text-primary">{scriptsInFolder}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-muted">Вложенных папок</dt>
            <dd className="font-mono tabular-nums text-text-primary">{childFolders}</dd>
          </div>
          <div className="flex justify-between gap-2 border-t border-border-subtle pt-1.5">
            <dt className="text-text-muted">Создана</dt>
            <dd className="tabular-nums text-text-primary">
              {formatAuditTimestamp(inspectedFolder.createdAt)}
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
          Выберите скрипт, строку результата или замечание для просмотра подробностей.
        </p>
      </div>
    </div>
  );
}
