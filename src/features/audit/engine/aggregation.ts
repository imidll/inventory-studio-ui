import type { AuditCellValue, AuditSourceRowRef } from '@/entities/audit/types';
import {
  evaluateExpression,
  type EvaluationRowContext,
} from '@/features/audit/engine/evaluator';
import type { AstExpression } from '@/features/audit/language/ast';
import type { AnalyzedAuditQuery } from '@/features/audit/language/semanticAnalyzer';

function serializeGroupKeyPart(val: AuditCellValue): string {
  if (val === null || val === undefined) return 'null:';
  return `${typeof val}:${String(val)}`;
}

export function groupEvaluationRows(
  rows: EvaluationRowContext[],
  groupExprs: AstExpression[],
  analysis: AnalyzedAuditQuery
): EvaluationRowContext[] {
  if (groupExprs.length === 0) {
    if (rows.length === 0) return [];
    const first = rows[0]!;
    const mergedRefs: AuditSourceRowRef[] = [];
    for (const r of rows) {
      for (const ref of r.sourceRefs) {
        if (mergedRefs.length < 50) mergedRefs.push(ref);
      }
    }
    return [
      {
        slotsByAliasLower: first.slotsByAliasLower,
        sourceRefs: mergedRefs,
        groupRows: rows,
      },
    ];
  }

  const buckets = new Map<string, EvaluationRowContext[]>();
  for (const rowCtx of rows) {
    const keyParts = groupExprs.map((expr) =>
      serializeGroupKeyPart(evaluateExpression(expr, rowCtx, analysis))
    );
    const compositeKey = keyParts.join('\u0001');
    const bucket = buckets.get(compositeKey);
    if (bucket) bucket.push(rowCtx);
    else buckets.set(compositeKey, [rowCtx]);
  }

  const grouped: EvaluationRowContext[] = [];
  for (const groupRows of buckets.values()) {
    const representative = groupRows[0]!;
    const mergedRefs: AuditSourceRowRef[] = [];
    const seenRefKeys = new Set<string>();
    for (const r of groupRows) {
      for (const ref of r.sourceRefs) {
        const key = `${ref.datasetId}:${ref.rowNumber}`;
        if (!seenRefKeys.has(key) && mergedRefs.length < 50) {
          seenRefKeys.add(key);
          mergedRefs.push(ref);
        }
      }
    }
    grouped.push({
      slotsByAliasLower: representative.slotsByAliasLower,
      sourceRefs: mergedRefs,
      groupRows,
    });
  }

  return grouped;
}
