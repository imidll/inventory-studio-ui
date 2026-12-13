import type { SourceDatasetRow } from '@/entities/source/types';
import {
  runCommonPipeline,
  type ScenarioExecutionStageResult,
} from '@/features/audit/engine/executionPlan';
import type { AuditExecutionLimits } from '@/features/audit/engine/executionLimits';
import type { ReconciliationDeclaration } from '@/features/audit/language/ast';
import type { AnalyzedAuditQuery } from '@/features/audit/language/semanticAnalyzer';

export async function executeReconciliationScenario(params: {
  ast: ReconciliationDeclaration;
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
}): Promise<ScenarioExecutionStageResult> {
  return runCommonPipeline({
    ...params,
    evaluateComputes: false,
    includeCheckFilter: true,
    includeSeverityAndMessage: true,
  });
}
