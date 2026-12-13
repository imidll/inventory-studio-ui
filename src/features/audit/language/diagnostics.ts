import type { TextSpan } from '@/features/audit/language/tokens';

type AuditDiagnosticSeverity = 'error' | 'warning' | 'info';

interface AuditQuickFix {
  label: string;
  from: number;
  to: number;
  replacement: string;
}

export interface AuditDiagnostic {
  id: string;
  code: string;
  severity: AuditDiagnosticSeverity;
  message: string;
  span: TextSpan;
  quickFixes?: AuditQuickFix[];
}

export function mergeSpans(a: TextSpan, b: TextSpan): TextSpan {
  const start = a.from <= b.from ? a : b;
  const end = a.to >= b.to ? a : b;
  return {
    from: start.from,
    to: end.to,
    line: start.line,
    column: start.column,
    endLine: end.endLine,
    endColumn: end.endColumn,
  };
}
