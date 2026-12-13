import type { AuditCellValue, AuditSourceRowRef } from '@/entities/audit/types';
import { DATE_ISO_PREFIX, type SourceDatasetRow } from '@/entities/source/types';
import {
  evaluateExpression,
  type EvaluationRowContext,
  type JoinedSourceSlot,
} from '@/features/audit/engine/evaluator';
import {
  assertWithinBudget,
  AuditExecutionLimitError,
  yieldToMainThread,
  type AuditExecutionLimits,
} from '@/features/audit/engine/executionLimits';
import type { AstExpression, JoinClauseNode } from '@/features/audit/language/ast';
import type {
  AnalyzedAuditQuery,
  ResolvedSourceBinding,
} from '@/features/audit/language/semanticAnalyzer';

function buildJoinRowRef(binding: ResolvedSourceBinding, row: SourceDatasetRow): AuditSourceRowRef {
  return {
    alias: binding.alias,
    fileId: binding.dataset.fileId,
    fileName: binding.dataset.fileName,
    datasetId: binding.dataset.datasetId,
    datasetName: binding.dataset.datasetName,
    rowNumber: row.rowNumber,
    originalRowIndex: row.originalRowIndex,
  };
}

function exprUsesOnlyAliases(expr: AstExpression, allowedLower: Set<string>): boolean {
  switch (expr.kind) {
    case 'FieldReference':
      return expr.qualifier ? allowedLower.has(expr.qualifier.toLowerCase()) : false;
    case 'UnaryExpression':
      return exprUsesOnlyAliases(expr.operand, allowedLower);
    case 'BinaryExpression':
      return (
        exprUsesOnlyAliases(expr.left, allowedLower) &&
        exprUsesOnlyAliases(expr.right, allowedLower)
      );
    case 'IsNull':
      return exprUsesOnlyAliases(expr.expression, allowedLower);
    case 'In':
      return (
        exprUsesOnlyAliases(expr.expression, allowedLower) &&
        expr.values.every((v) => exprUsesOnlyAliases(v, allowedLower))
      );
    case 'Between':
      return (
        exprUsesOnlyAliases(expr.expression, allowedLower) &&
        exprUsesOnlyAliases(expr.low, allowedLower) &&
        exprUsesOnlyAliases(expr.high, allowedLower)
      );
    case 'FunctionCall':
      return expr.args.every((a) => exprUsesOnlyAliases(a, allowedLower));
    default:
      return true;
  }
}

function normalizeJoinHashKey(val: AuditCellValue): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return `n:${val}`;
  if (typeof val === 'boolean') return `b:${val}`;
  if (typeof val === 'string') {
    if (val.startsWith(DATE_ISO_PREFIX)) {
      return `d:${val.slice(DATE_ISO_PREFIX.length, DATE_ISO_PREFIX.length + 10)}`;
    }
    return `s:${val}`;
  }
  return null;
}

function findEquiJoinPair(
  condition: AstExpression,
  leftAliasesLower: Set<string>,
  rightAliasLower: string
): { leftExpr: AstExpression; rightExpr: AstExpression } | null {
  const rightSet = new Set<string>([rightAliasLower]);

  if (condition.kind === 'BinaryExpression') {
    if (condition.operator === '=') {
      if (
        exprUsesOnlyAliases(condition.left, leftAliasesLower) &&
        exprUsesOnlyAliases(condition.right, rightSet)
      ) {
        return { leftExpr: condition.left, rightExpr: condition.right };
      }
      if (
        exprUsesOnlyAliases(condition.right, leftAliasesLower) &&
        exprUsesOnlyAliases(condition.left, rightSet)
      ) {
        return { leftExpr: condition.right, rightExpr: condition.left };
      }
    }
    if (condition.operator === 'И') {
      return (
        findEquiJoinPair(condition.left, leftAliasesLower, rightAliasLower) ??
        findEquiJoinPair(condition.right, leftAliasesLower, rightAliasLower)
      );
    }
  }
  return null;
}

export async function executeJoinedRows(params: {
  baseBinding: ResolvedSourceBinding;
  joins: JoinClauseNode[];
  rowsByDatasetId: Map<string, SourceDatasetRow[]>;
  analysis: AnalyzedAuditQuery;
  limits: AuditExecutionLimits;
  startedAtMs: number;
  signal?: AbortSignal;
}): Promise<{ rows: EvaluationRowContext[]; scannedRows: number }> {
  const { baseBinding, joins, rowsByDatasetId, analysis, limits, startedAtMs, signal } = params;
  assertWithinBudget(startedAtMs, limits, signal);

  const baseRows = rowsByDatasetId.get(baseBinding.dataset.datasetId) ?? [];
  if (baseRows.length > limits.maxInputRowsPerSource) {
    throw new AuditExecutionLimitError(
      `Источник «${baseBinding.dataset.datasetName}» содержит ${baseRows.length.toLocaleString('ru-RU')} строк (лимит ${limits.maxInputRowsPerSource.toLocaleString('ru-RU')}).`
    );
  }

  let scannedRows = baseRows.length;
  let currentContexts: EvaluationRowContext[] = baseRows.map((row) => {
    const slots = new Map<string, JoinedSourceSlot>();
    slots.set(baseBinding.aliasLower, { binding: baseBinding, row });
    return {
      slotsByAliasLower: slots,
      sourceRefs: [buildJoinRowRef(baseBinding, row)],
    };
  });

  const leftAliasesLower = new Set<string>([baseBinding.aliasLower]);

  for (const join of joins) {
    assertWithinBudget(startedAtMs, limits, signal);
    const rightAliasLower = join.source.alias?.trim().toLowerCase() ?? '';
    const rightBinding = analysis.sourcesByAliasLower.get(rightAliasLower);
    if (!rightBinding || !join.condition) {
      throw new AuditExecutionLimitError('Невозможно выполнить соединение без корректного условия ПО.');
    }

    const rightRows = rowsByDatasetId.get(rightBinding.dataset.datasetId) ?? [];
    if (rightRows.length > limits.maxInputRowsPerSource) {
      throw new AuditExecutionLimitError(
        `Источник «${rightBinding.dataset.datasetName}» содержит ${rightRows.length.toLocaleString('ru-RU')} строк (лимит ${limits.maxInputRowsPerSource.toLocaleString('ru-RU')}).`
      );
    }
    scannedRows += rightRows.length;

    const equiPair = findEquiJoinPair(join.condition, leftAliasesLower, rightAliasLower);
    const nextContexts: EvaluationRowContext[] = [];

    if (equiPair) {
      // Build hash index on right rows
      const hashIndex = new Map<string, SourceDatasetRow[]>();
      for (let rIdx = 0; rIdx < rightRows.length; rIdx += 1) {
        if (rIdx % limits.yieldIntervalRows === 0) {
          assertWithinBudget(startedAtMs, limits, signal);
        }
        const rRow = rightRows[rIdx]!;
        const rSlots = new Map<string, JoinedSourceSlot>();
        rSlots.set(rightAliasLower, { binding: rightBinding, row: rRow });
        const keyVal = evaluateExpression(
          equiPair.rightExpr,
          { slotsByAliasLower: rSlots, sourceRefs: [] },
          analysis
        );
        const hashKey = normalizeJoinHashKey(keyVal);
        if (hashKey !== null) {
          const bucket = hashIndex.get(hashKey);
          if (bucket) bucket.push(rRow);
          else hashIndex.set(hashKey, [rRow]);
        }
      }

      for (let lIdx = 0; lIdx < currentContexts.length; lIdx += 1) {
        if (lIdx > 0 && lIdx % limits.yieldIntervalRows === 0) {
          assertWithinBudget(startedAtMs, limits, signal);
          await yieldToMainThread();
        }
        const leftCtx = currentContexts[lIdx]!;
        const leftKeyVal = evaluateExpression(equiPair.leftExpr, leftCtx, analysis);
        const hashKey = normalizeJoinHashKey(leftKeyVal);
        const candidates = hashKey !== null ? hashIndex.get(hashKey) ?? [] : [];

        let matchedCount = 0;
        for (const rRow of candidates) {
          const mergedSlots = new Map(leftCtx.slotsByAliasLower);
          mergedSlots.set(rightAliasLower, { binding: rightBinding, row: rRow });
          const candidateCtx: EvaluationRowContext = {
            slotsByAliasLower: mergedSlots,
            sourceRefs: [...leftCtx.sourceRefs, buildJoinRowRef(rightBinding, rRow)],
          };
          const condResult = evaluateExpression(join.condition, candidateCtx, analysis);
          if (condResult === true) {
            matchedCount += 1;
            if (nextContexts.length >= limits.maxJoinedRows) {
              throw new AuditExecutionLimitError(
                `Соединение превысило лимит промежуточных пар (${limits.maxJoinedRows.toLocaleString('ru-RU')}). Проверьте ключи соединения на дубликаты.`
              );
            }
            nextContexts.push(candidateCtx);
          }
        }

        if (matchedCount === 0 && join.joinType === 'left') {
          const mergedSlots = new Map(leftCtx.slotsByAliasLower);
          mergedSlots.set(rightAliasLower, { binding: rightBinding, row: null });
          if (nextContexts.length >= limits.maxJoinedRows) {
            throw new AuditExecutionLimitError(
              `Соединение превысило лимит промежуточных пар (${limits.maxJoinedRows.toLocaleString('ru-RU')}).`
            );
          }
          nextContexts.push({
            slotsByAliasLower: mergedSlots,
            sourceRefs: [...leftCtx.sourceRefs],
          });
        }
      }
    } else {
      // Non-equi join fallback with strict limit and periodic yield
      for (let lIdx = 0; lIdx < currentContexts.length; lIdx += 1) {
        if (lIdx > 0 && lIdx % 250 === 0) {
          assertWithinBudget(startedAtMs, limits, signal);
          await yieldToMainThread();
        }
        const leftCtx = currentContexts[lIdx]!;
        let matchedCount = 0;
        for (const rRow of rightRows) {
          const mergedSlots = new Map(leftCtx.slotsByAliasLower);
          mergedSlots.set(rightAliasLower, { binding: rightBinding, row: rRow });
          const candidateCtx: EvaluationRowContext = {
            slotsByAliasLower: mergedSlots,
            sourceRefs: [...leftCtx.sourceRefs, buildJoinRowRef(rightBinding, rRow)],
          };
          const condResult = evaluateExpression(join.condition, candidateCtx, analysis);
          if (condResult === true) {
            matchedCount += 1;
            if (nextContexts.length >= limits.maxJoinedRows) {
              throw new AuditExecutionLimitError(
                `Соединение превысило лимит промежуточных пар (${limits.maxJoinedRows.toLocaleString('ru-RU')}).`
              );
            }
            nextContexts.push(candidateCtx);
          }
        }
        if (matchedCount === 0 && join.joinType === 'left') {
          const mergedSlots = new Map(leftCtx.slotsByAliasLower);
          mergedSlots.set(rightAliasLower, { binding: rightBinding, row: null });
          if (nextContexts.length >= limits.maxJoinedRows) {
            throw new AuditExecutionLimitError(
              `Соединение превысило лимит промежуточных пар (${limits.maxJoinedRows.toLocaleString('ru-RU')}).`
            );
          }
          nextContexts.push({
            slotsByAliasLower: mergedSlots,
            sourceRefs: [...leftCtx.sourceRefs],
          });
        }
      }
    }

    currentContexts = nextContexts;
    leftAliasesLower.add(rightAliasLower);
  }

  return { rows: currentContexts, scannedRows };
}
