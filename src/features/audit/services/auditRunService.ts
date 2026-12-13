import {
  createAuditId,
  type AuditFinding,
  type AuditResultRow,
  type AuditRunRecord,
  type AuditScript,
} from '@/entities/audit/types';
import type { SourceDataset, SourceFile } from '@/entities/source/types';
import { loadRowsForDatasets } from '@/features/audit/adapters/sourceDataAdapter';
import { buildAuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import { executeAuditQuery } from '@/features/audit/engine/executionPlan';
import {
  AuditExecutionCancelledError,
  DEFAULT_AUDIT_EXECUTION_LIMITS,
} from '@/features/audit/engine/executionLimits';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';

export interface RunAuditScriptResult {
  run: AuditRunRecord;
  results: AuditResultRow[];
}

export async function runAuditScriptService(params: {
  projectId: string;
  script: AuditScript;
  codeOverride?: string;
  files: SourceFile[];
  datasets: SourceDataset[];
  existingFindings: AuditFinding[];
  signal?: AbortSignal;
  onProgress?: (scannedRows: number, message: string) => void;
}): Promise<RunAuditScriptResult> {
  const {
    projectId,
    script,
    codeOverride,
    files,
    datasets,
    existingFindings,
    signal,
    onProgress,
  } = params;

  const code = codeOverride ?? script.code;
  const schema = buildAuditProjectSchema(files, datasets);
  const analysis = analyzeAuditDsl(code, schema);

  if (analysis.hasErrors || !analysis.ast) {
    const firstErr = analysis.diagnostics.find((d) => d.severity === 'error');
    const errorMessage = firstErr
      ? `Ошибка (стр. ${firstErr.span.line}, кол. ${firstErr.span.column}): ${firstErr.message}`
      : 'Запрос содержит ошибки и не может быть выполнен.';
    throw new Error(errorMessage);
  }

  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const neededDatasetIds = analysis.sources.map((s) => s.dataset.datasetId);

  try {
    onProgress?.(0, 'Чтение данных источников проекта…');
    const rowsByDatasetId = await loadRowsForDatasets(neededDatasetIds, signal);

    const execResult = await executeAuditQuery({
      projectId,
      scriptId: script.id,
      scriptName: script.name,
      analysis,
      rowsByDatasetId,
      limits: DEFAULT_AUDIT_EXECUTION_LIMITS,
      signal,
      onProgress,
    });

    // Attach existing non-dismissed finding link by fingerprint
    const findingByFingerprint = new Map<string, string>();
    for (const f of existingFindings) {
      if (f.projectId === projectId && f.status !== 'dismissed') {
        findingByFingerprint.set(f.fingerprint, f.id);
      }
    }

    const linkedResults = execResult.results.map((row) => {
      const existingFindingId = findingByFingerprint.get(row.fingerprint);
      return existingFindingId ? { ...row, linkedFindingId: existingFindingId } : row;
    });

    return {
      run: execResult.run,
      results: linkedResults,
    };
  } catch (error) {
    const finishedAtMs = Date.now();
    const isCancelled = error instanceof AuditExecutionCancelledError || signal?.aborted;
    const message =
      error instanceof Error ? error.message : 'Не удалось выполнить скрипт аудита.';

    const failedRun: AuditRunRecord = {
      id: createAuditId('arun'),
      projectId,
      scriptId: script.id,
      scriptName: script.name,
      mode: analysis.ast.mode,
      status: isCancelled ? 'cancelled' : 'failed',
      startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      durationMs: Math.max(1, finishedAtMs - startedAtMs),
      scannedRows: 0,
      matchedCount: 0,
      columns: analysis.outputColumns,
      errorMessage: message,
    };

    return {
      run: failedRun,
      results: [],
    };
  }
}
