import {
  createAuditId,
  type AuditFinding,
  type AuditFindingStatus,
  type AuditResultRow,
} from '@/entities/audit/types';
import { formatDisplayCellValue } from '@/features/audit/engine/evaluator';

export interface CreateFindingsBatchResult {
  created: AuditFinding[];
  skippedDuplicates: number;
  linkedUpdates: Array<{ resultId: string; findingId: string }>;
}

function nextFindingCodeNumber(existingFindings: AuditFinding[]): number {
  let maxNum = 0;
  for (const f of existingFindings) {
    const match = f.code.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1]!, 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return maxNum + 1;
}

function buildFindingTitle(row: AuditResultRow): string {
  const firstVals = Object.values(row.values)
    .filter((v) => v !== null && v !== undefined && String(v).trim().length > 0)
    .slice(0, 2)
    .map((v) => formatDisplayCellValue(v));
  const suffix = firstVals.length > 0 ? ` — ${firstVals.join(' · ')}` : '';
  return `${row.scriptName}${suffix}`.slice(0, 140);
}

export function createFindingsFromAuditResults(params: {
  projectId: string;
  results: AuditResultRow[];
  existingFindings: AuditFinding[];
  assignee?: string;
  columnLabelsByRunId?: Map<string, Record<string, string>>;
}): CreateFindingsBatchResult {
  const {
    projectId,
    results,
    existingFindings,
    assignee = 'Штаб № 2',
    columnLabelsByRunId,
  } = params;
  const now = new Date().toISOString();

  const existingByFingerprint = new Map<string, AuditFinding>();
  for (const f of existingFindings) {
    if (f.projectId === projectId && f.status !== 'dismissed') {
      existingByFingerprint.set(f.fingerprint, f);
    }
  }

  const created: AuditFinding[] = [];
  const linkedUpdates: Array<{ resultId: string; findingId: string }> = [];
  let skippedDuplicates = 0;
  let seq = nextFindingCodeNumber(existingFindings);

  for (const row of results) {
    if (row.mode === 'formula') {
      continue;
    }

    const duplicate = existingByFingerprint.get(row.fingerprint);
    if (duplicate) {
      skippedDuplicates += 1;
      linkedUpdates.push({ resultId: row.id, findingId: duplicate.id });
      continue;
    }

    const code = `ЗАМ-${String(seq).padStart(3, '0')}`;
    seq += 1;

    const finding: AuditFinding = {
      id: createAuditId('fnd'),
      code,
      projectId,
      fingerprint: row.fingerprint,
      title: buildFindingTitle(row),
      description: row.message || `Зафиксировано при выполнении «${row.scriptName}».`,
      severity: row.severity ?? 'medium',
      status: 'open',
      assignee,
      scriptId: row.scriptId,
      scriptName: row.scriptName,
      mode: row.mode,
      runId: row.runId,
      resultId: row.id,
      sourceRefs: row.sourceRefs,
      values: { ...row.values },
      columnLabels: columnLabelsByRunId?.get(row.runId),
      statusHistory: [
        {
          status: 'open',
          changedAt: now,
          note: `Создано из результата проверки «${row.scriptName}»`,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    created.push(finding);
    existingByFingerprint.set(row.fingerprint, finding);
    linkedUpdates.push({ resultId: row.id, findingId: finding.id });
  }

  return { created, skippedDuplicates, linkedUpdates };
}

export function transitionFindingStatus(
  finding: AuditFinding,
  nextStatus: AuditFindingStatus,
  note?: string
): AuditFinding {
  if (finding.status === nextStatus) return finding;
  const now = new Date().toISOString();
  return {
    ...finding,
    status: nextStatus,
    statusHistory: [
      ...finding.statusHistory,
      {
        status: nextStatus,
        changedAt: now,
        note,
      },
    ],
    updatedAt: now,
  };
}

export function assignFindingOwner(finding: AuditFinding, assignee: string): AuditFinding {
  const normalized = assignee.trim() || 'Не назначен';
  if (finding.assignee === normalized) return finding;
  const now = new Date().toISOString();
  return {
    ...finding,
    assignee: normalized,
    updatedAt: now,
  };
}
