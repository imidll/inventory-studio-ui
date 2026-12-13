import type {
  AuditCellValue,
  AuditResultColumn,
  AuditResultRow,
  AuditRunRecord,
  AuditSourceRowRef,
} from '@/entities/audit/types';
import { createAuditId } from '@/entities/audit/types';
import type { SourceDatasetRow } from '@/entities/source/types';
import { groupEvaluationRows } from '@/features/audit/engine/aggregation';
import {
  compareForSort,
  evaluateExpression,
  renderAuditMessageTemplate,
  type EvaluationRowContext,
} from '@/features/audit/engine/evaluator';
import {
  assertWithinBudget,
  AuditExecutionLimitError,
  DEFAULT_AUDIT_EXECUTION_LIMITS,
  yieldToMainThread,
  type AuditExecutionLimits,
} from '@/features/audit/engine/executionLimits';
import { executeJoinedRows } from '@/features/audit/engine/joinExecutor';
import { executeFormulaScenario } from '@/features/audit/engine/formulaExecutor';
import { executeReconciliationScenario } from '@/features/audit/engine/reconciliationExecutor';
import { executeRuleScenario } from '@/features/audit/engine/ruleExecutor';
import type { AuditAst } from '@/features/audit/language/ast';
import type { AnalyzedAuditQuery } from '@/features/audit/language/semanticAnalyzer';

export interface AuditExecuteInput {
  projectId: string;
  scriptId: string;
  scriptName: string;
  analysis: AnalyzedAuditQuery;
  rowsByDatasetId: Map<string, SourceDatasetRow[]>;
  limits?: AuditExecutionLimits;
  signal?: AbortSignal;
  onProgress?: (scannedRows: number, message: string) => void;
}

export interface AuditExecuteOutput {
  run: AuditRunRecord;
  results: AuditResultRow[];
}

export interface ScenarioExecutionStageResult {
  rows: AuditResultRow[];
  scannedRows: number;
}

function buildResultFingerprint(
  scriptId: string,
  sourceRefs: AuditSourceRowRef[],
  fallbackIndex: number
): string {
  if (sourceRefs.length === 0) {
    return `${scriptId}::row:${fallbackIndex}`;
  }
  const keyPart = sourceRefs
    .map((ref) => `${ref.alias}:${ref.datasetId}:${ref.rowNumber}`)
    .sort()
    .join('|');
  return `${scriptId}::${keyPart}`;
}

export async function runCommonPipeline(params: {
  ast: AuditAst;
  projectId: string;
  scriptId: string;
  scriptName: string;
  runId: string;
  analysis: AnalyzedAuditQuery;
  rowsByDatasetId: Map<string, SourceDatasetRow[]>;
  limits: AuditExecutionLimits;
  startedAtMs: number;
  signal?: AbortSignal;
  onProgress?: (scannedRows: number, message: string) => void;
  evaluateComputes: boolean;
  includeCheckFilter: boolean;
  includeSeverityAndMessage: boolean;
}): Promise<ScenarioExecutionStageResult> {
  const {
    ast,
    projectId,
    scriptId,
    scriptName,
    runId,
    analysis,
    rowsByDatasetId,
    limits,
    startedAtMs,
    signal,
    onProgress,
    evaluateComputes,
    includeCheckFilter,
    includeSeverityAndMessage,
  } = params;

  const baseBinding = analysis.sources[0];
  if (!baseBinding) {
    throw new Error('В запросе отсутствует основной источник.');
  }

  onProgress?.(0, `Загрузка и сопоставление источников (${analysis.sources.length})…`);

  const joined = await executeJoinedRows({
    baseBinding,
    joins: ast.joins,
    rowsByDatasetId,
    analysis,
    limits,
    startedAtMs,
    signal,
  });

  let workingRows = joined.rows;

  // 1. ГДЕ pre-filter
  if (ast.where) {
    const filtered: EvaluationRowContext[] = [];
    for (let i = 0; i < workingRows.length; i += 1) {
      if (i % limits.yieldIntervalRows === 0) {
        assertWithinBudget(startedAtMs, limits, signal);
        if (i > 0) await yieldToMainThread();
      }
      const rowCtx = workingRows[i]!;
      const res = evaluateExpression(ast.where.expression, rowCtx, analysis);
      if (res === true) {
        filtered.push(rowCtx);
      }
    }
    workingRows = filtered;
  }

  // 2. СГРУППИРОВАТЬ ПО + ИМЕЮЩИЕ
  if (analysis.usesAggregation) {
    assertWithinBudget(startedAtMs, limits, signal);
    workingRows = groupEvaluationRows(
      workingRows,
      ast.groupBy?.expressions ?? [],
      analysis
    );

    if (ast.having) {
      const havingRows: EvaluationRowContext[] = [];
      for (const rowCtx of workingRows) {
        const res = evaluateExpression(ast.having.expression, rowCtx, analysis);
        if (res === true) {
          havingRows.push(rowCtx);
        }
      }
      workingRows = havingRows;
    }
  }

  // 3. ВЫЧИСЛИТЬ (for ФОРМУЛА)
  if (evaluateComputes && ast.computes.length > 0) {
    for (let i = 0; i < workingRows.length; i += 1) {
      if (i % limits.yieldIntervalRows === 0) {
        assertWithinBudget(startedAtMs, limits, signal);
        if (i > 0) await yieldToMainThread();
      }
      const rowCtx = workingRows[i]!;
      const computedMap = new Map<string, AuditCellValue>();
      rowCtx.computedByNameLower = computedMap;
      for (const item of ast.computes) {
        const val = evaluateExpression(item.expression, rowCtx, analysis);
        if (item.alias) {
          computedMap.set(item.alias.trim().toLowerCase(), val);
        }
      }
    }
  }

  // 4. ПРОВЕРИТЬ (only strictly true triggers a hit)
  if (includeCheckFilter && ast.check) {
    const matched: EvaluationRowContext[] = [];
    for (let i = 0; i < workingRows.length; i += 1) {
      if (i % limits.yieldIntervalRows === 0) {
        assertWithinBudget(startedAtMs, limits, signal);
        if (i > 0) {
          onProgress?.(i, `Проверка условия: обработано ${i.toLocaleString('ru-RU')} строк…`);
          await yieldToMainThread();
        }
      }
      const rowCtx = workingRows[i]!;
      const ok = evaluateExpression(ast.check.expression, rowCtx, analysis);
      if (ok === true) {
        matched.push(rowCtx);
      }
    }
    workingRows = matched;
  }

  // 5. СОРТИРОВАТЬ ПО
  if (ast.orderBy.length > 0 && workingRows.length > 1) {
    assertWithinBudget(startedAtMs, limits, signal);
    const keyed = workingRows.map((ctx, originalIdx) => ({
      ctx,
      originalIdx,
      sortKeys: ast.orderBy.map((item) => evaluateExpression(item.expression, ctx, analysis)),
    }));
    keyed.sort((a, b) => {
      for (let k = 0; k < ast.orderBy.length; k += 1) {
        const cmp = compareForSort(a.sortKeys[k], b.sortKeys[k]);
        if (cmp !== 0) {
          return ast.orderBy[k]!.direction === 'desc' ? -cmp : cmp;
        }
      }
      return a.originalIdx - b.originalIdx;
    });
    workingRows = keyed.map((k) => k.ctx);
  }

  // 6. Enforce ОГРАНИЧИТЬ or explicit limit error (never truncate silently)
  const requestedLimit = ast.limit?.value;
  if (requestedLimit !== undefined) {
    if (requestedLimit > limits.maxResultRows && workingRows.length > limits.maxResultRows) {
      throw new AuditExecutionLimitError(
        `Результат превышает максимальный предел ${limits.maxResultRows.toLocaleString('ru-RU')} строк (${workingRows.length.toLocaleString('ru-RU')}). Уменьшите ОГРАНИЧИТЬ.`
      );
    }
    workingRows = workingRows.slice(0, requestedLimit);
  } else if (workingRows.length > limits.maxResultRows) {
    throw new AuditExecutionLimitError(
      `Число найденных строк (${workingRows.length.toLocaleString('ru-RU')}) превышает лимит ${limits.maxResultRows.toLocaleString('ru-RU')}. Добавьте ОГРАНИЧИТЬ ${limits.maxResultRows} или уточните условие.`
    );
  }

  // 7. Project ВЫБРАТЬ into AuditResultRow[]
  const results: AuditResultRow[] = [];
  const messageTemplate = ast.message?.template;
  const fallbackMessage =
    ast.mode === 'reconciliation'
      ? 'Выявлено расхождение при сверке источников.'
      : 'Выявлено нарушение правила аудита.';

  for (let i = 0; i < workingRows.length; i += 1) {
    if (i % limits.yieldIntervalRows === 0) {
      assertWithinBudget(startedAtMs, limits, signal);
      if (i > 0) await yieldToMainThread();
    }
    const rowCtx = workingRows[i]!;
    const values: Record<string, AuditCellValue> = {};
    ast.select.forEach((proj, colIdx) => {
      const outKey = analysis.outputColumns[colIdx]?.key ?? `out_${colIdx}`;
      values[outKey] = evaluateExpression(proj.expression, rowCtx, analysis);
    });

    const renderedMsg = includeSeverityAndMessage
      ? messageTemplate
        ? renderAuditMessageTemplate(messageTemplate, rowCtx, analysis)
        : fallbackMessage
      : undefined;

    results.push({
      id: createAuditId('ares'),
      runId,
      projectId,
      scriptId,
      scriptName,
      mode: ast.mode,
      severity: includeSeverityAndMessage ? analysis.effectiveSeverity : undefined,
      message: renderedMsg,
      sourceRefs: rowCtx.sourceRefs,
      groupedRowCount: rowCtx.groupRows ? rowCtx.groupRows.length : undefined,
      values,
      fingerprint: buildResultFingerprint(scriptId, rowCtx.sourceRefs, i),
    });
  }

  return {
    rows: results,
    scannedRows: joined.scannedRows,
  };
}

export async function executeAuditQuery(
  input: AuditExecuteInput
): Promise<AuditExecuteOutput> {
  const {
    projectId,
    scriptId,
    scriptName,
    analysis,
    rowsByDatasetId,
    limits = DEFAULT_AUDIT_EXECUTION_LIMITS,
    signal,
    onProgress,
  } = input;

  if (analysis.hasErrors || !analysis.ast) {
    const firstErr = analysis.diagnostics.find((d) => d.severity === 'error');
    throw new Error(
      firstErr
        ? `Нельзя выполнить запрос с ошибками (строка ${firstErr.span.line}): ${firstErr.message}`
        : 'Запрос содержит синтаксические или семантические ошибки.'
    );
  }

  const runId = createAuditId('arun');
  const startedAtMs = Date.now();
  assertWithinBudget(startedAtMs, limits, signal);
  const startedAt = new Date(startedAtMs).toISOString();
  const ast = analysis.ast;
  const columns: AuditResultColumn[] = analysis.outputColumns;

  let stageResult: ScenarioExecutionStageResult;
  if (ast.mode === 'rule') {
    stageResult = await executeRuleScenario({
      ast,
      projectId,
      scriptId,
      scriptName,
      runId,
      analysis,
      rowsByDatasetId,
      limits,
      startedAtMs,
      signal,
      onProgress,
    });
  } else if (ast.mode === 'reconciliation') {
    stageResult = await executeReconciliationScenario({
      ast,
      projectId,
      scriptId,
      scriptName,
      runId,
      analysis,
      rowsByDatasetId,
      limits,
      startedAtMs,
      signal,
      onProgress,
    });
  } else {
    stageResult = await executeFormulaScenario({
      ast,
      projectId,
      scriptId,
      scriptName,
      runId,
      analysis,
      rowsByDatasetId,
      limits,
      startedAtMs,
      signal,
      onProgress,
    });
  }

  const finishedAtMs = Date.now();
  const run: AuditRunRecord = {
    id: runId,
    projectId,
    scriptId,
    scriptName,
    mode: ast.mode,
    status: 'completed',
    startedAt,
    finishedAt: new Date(finishedAtMs).toISOString(),
    durationMs: Math.max(1, finishedAtMs - startedAtMs),
    scannedRows: stageResult.scannedRows,
    matchedCount: stageResult.rows.length,
    columns,
  };

  return {
    run,
    results: stageResult.rows,
  };
}
