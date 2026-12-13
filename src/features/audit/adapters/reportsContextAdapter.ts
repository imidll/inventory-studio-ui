import {
  AUDIT_FINDING_STATUS_LABELS,
  AUDIT_SEVERITY_META,
  type AuditFinding,
  type AuditRunRecord,
} from '@/entities/audit/types';
import { formatDisplayCellValue } from '@/features/audit/engine/evaluator';

export interface ReportAuditSummary {
  hasAuditData: boolean;
  totalIssues: number;
  openIssues: number;
  criticalIssues: number;
  runsCount: number;
  statsTableMarkdown: string;
  issuesTableMarkdown: string;
  hq2TableMarkdown: string;
}

function escapeMdTableCell(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function pickSummaryValuePreview(finding: AuditFinding): string {
  const entries = Object.values(finding.values)
    .filter((v) => v !== null && v !== undefined)
    .slice(0, 2)
    .map((v) => formatDisplayCellValue(v));
  return entries.length > 0 ? entries.join(' / ') : '—';
}

export function buildReportAuditSummary(
  findings: AuditFinding[],
  runs: AuditRunRecord[]
): ReportAuditSummary {
  const hasAuditData = findings.length > 0 || runs.length > 0;
  const totalIssues = findings.length;
  const openFindings = findings.filter(
    (f) => f.status === 'open' || f.status === 'in_progress'
  );
  const openIssues = openFindings.length;
  const criticalIssues = findings.filter(
    (f) => f.severity === 'critical' && f.status !== 'resolved' && f.status !== 'dismissed'
  ).length;

  const inProgressCount = findings.filter((f) => f.status === 'in_progress').length;
  const resolvedCount = findings.filter((f) => f.status === 'resolved').length;
  const hq2Findings = findings.filter((f) =>
    f.assignee.toLowerCase().includes('штаб № 2') || f.assignee.toLowerCase().includes('штаб 2')
  );

  const statsTableMarkdown = !hasAuditData
    ? '> Замечаний и выполненных проверок аудита пока нет.'
    : [
        '| Показатель | Значение |',
        '| --- | --- |',
        `| Выполнено запусков проверок | ${runs.length.toLocaleString('ru-RU')} |`,
        `| Всего оформлено замечаний | ${totalIssues.toLocaleString('ru-RU')} |`,
        `| Открытых замечаний | ${openIssues.toLocaleString('ru-RU')} |`,
        `| Критических активных замечаний | ${criticalIssues.toLocaleString('ru-RU')} |`,
        `| В работе | ${inProgressCount.toLocaleString('ru-RU')} |`,
        `| Закрыто | ${resolvedCount.toLocaleString('ru-RU')} |`,
      ].join('\n');

  const issuesTableMarkdown =
    findings.length === 0
      ? '> Оформленных замечаний аудита пока нет.'
      : [
          '| Код | Замечание | Важность | Статус | Ответственный | Значения |',
          '| --- | --- | --- | --- | --- | --- |',
          ...findings.slice(0, 50).map((f) => {
            const sevLabel = AUDIT_SEVERITY_META[f.severity].ruLabel;
            const statusLabel = AUDIT_FINDING_STATUS_LABELS[f.status];
            return `| ${escapeMdTableCell(f.code)} | ${escapeMdTableCell(f.title)} | ${escapeMdTableCell(sevLabel)} | ${escapeMdTableCell(statusLabel)} | ${escapeMdTableCell(f.assignee)} | ${escapeMdTableCell(pickSummaryValuePreview(f))} |`;
          }),
        ].join('\n');

  const hq2TableMarkdown =
    hq2Findings.length === 0
      ? '> Замечаний, переданных в Штаб № 2, пока нет.'
      : [
          '| Код | Замечание | Важность | Статус | Источник |',
          '| --- | --- | --- | --- | --- |',
          ...hq2Findings.slice(0, 50).map((f) => {
            const sevLabel = AUDIT_SEVERITY_META[f.severity].ruLabel;
            const statusLabel = AUDIT_FINDING_STATUS_LABELS[f.status];
            const srcLabel = f.sourceRefs[0]
              ? `${f.sourceRefs[0].fileName} (стр. ${f.sourceRefs[0].rowNumber})`
              : '—';
            return `| ${escapeMdTableCell(f.code)} | ${escapeMdTableCell(f.title)} | ${escapeMdTableCell(sevLabel)} | ${escapeMdTableCell(statusLabel)} | ${escapeMdTableCell(srcLabel)} |`;
          }),
        ].join('\n');

  return {
    hasAuditData,
    totalIssues,
    openIssues,
    criticalIssues,
    runsCount: runs.length,
    statsTableMarkdown,
    issuesTableMarkdown,
    hq2TableMarkdown,
  };
}
