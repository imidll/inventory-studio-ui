import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatReportTimestamp,
  validateAndNormalizeReportFileName,
  validateReportFolderName,
} from '../../src/entities/report/types';
import { buildExportMarkdownContent } from '../../src/features/reports/lib/exportReport';
import {
  resolveReportVariables,
  type ReportVariableContext,
} from '../../src/features/reports/lib/variables';

const SAMPLE_CONTEXT: ReportVariableContext = {
  projectName: 'Склад «Восток»',
  sender: 'Отдел учёта',
  recipient: 'Главный инженер',
  filesCount: 3,
  datasetsCount: 5,
  rowsCount: 12450,
  now: new Date(2026, 11, 12, 16, 45, 0),
};

test('разрешает переменные проекта, отчёта и источников в формате ru-RU', () => {
  const md = [
    '# {{project.name}}',
    'Дата: {{report.date}}',
    'Дата и время: {{report.datetime}}',
    'Файлы: {{sources.files_count}}, наборы: {{sources.datasets_count}}, строк: {{sources.rows_count}}',
    'От: {{report.sender}} -> Кому: {{report.recipient}}',
  ].join('\n');

  const res = resolveReportVariables(md, SAMPLE_CONTEXT, 'preview');

  assert.match(res.resolvedMarkdown, /Склад «Восток»/);
  assert.match(res.resolvedMarkdown, /Дата: 12\.12\.2026/);
  assert.match(res.resolvedMarkdown, /12\.12\.2026,\s*16:45/);
  assert.match(res.resolvedMarkdown, /Файлы: 3, наборы: 5, строк: 12\u00a0450/);
  assert.match(res.resolvedMarkdown, /От: Отдел учёта -> Кому: Главный инженер/);
  assert.equal(res.reservedAuditTokens.length, 0);
  assert.equal(res.unknownTokens.length, 0);
});

test('разрешает переменные Этапа 4 (audit.*) без заглушек', () => {
  const md = 'Всего замечаний: {{audit.total_issues}}\n\n{{audit.issues_table}}';
  const previewRes = resolveReportVariables(md, SAMPLE_CONTEXT, 'preview');
  const exportRes = buildExportMarkdownContent(md, SAMPLE_CONTEXT, 'resolved');

  assert.deepEqual(previewRes.reservedAuditTokens, []);
  assert.match(previewRes.resolvedMarkdown, /Всего замечаний:\s*—/);
  assert.match(previewRes.resolvedMarkdown, /Оформленных замечаний аудита пока нет/);
  assert.match(exportRes, /Всего замечаний:\s*—/);

  const withAuditRes = resolveReportVariables(
    md,
    {
      ...SAMPLE_CONTEXT,
      auditSummary: {
        hasAuditData: true,
        totalIssues: 2,
        openIssues: 1,
        criticalIssues: 1,
        runsCount: 1,
        statsTableMarkdown: '| Показатель | Значение |\n| --- | --- |\n| Всего | 2 |',
        issuesTableMarkdown: '| ЗАМ-001 | Недостача |',
        hq2TableMarkdown: '> Замечаний, переданных в Штаб № 2, пока нет.',
      },
    },
    'preview'
  );
  assert.match(withAuditRes.resolvedMarkdown, /Всего замечаний:\s*2/);
  assert.match(withAuditRes.resolvedMarkdown, /ЗАМ-001/);
});

test('экранирует потенциально опасный HTML и Markdown в имени проекта и реквизитах', () => {
  const unsafeCtx: ReportVariableContext = {
    ...SAMPLE_CONTEXT,
    projectName: '<script>alert(1)</script> | Проект',
    sender: '<img src=x onerror=alert(2)>',
  };
  const md = 'Проект: {{project.name}} | Отправитель: {{report.sender}}';
  const res = resolveReportVariables(md, unsafeCtx, 'preview');

  assert.doesNotMatch(res.resolvedMarkdown, /<script>/i);
  assert.doesNotMatch(res.resolvedMarkdown, /<img/i);
  assert.match(res.resolvedMarkdown, /&lt;script&gt;/);
  assert.match(res.resolvedMarkdown, /\\\|/);
});

test('не подставляет переменные внутри fenced code block и inline code', () => {
  const md = 'Пример: `{{project.name}}`\n\n```\n{{sources.rows_count}}\n```\n\nРеально: {{sources.files_count}}';
  const res = resolveReportVariables(md, SAMPLE_CONTEXT, 'export');

  assert.match(res.resolvedMarkdown, /`\{\{project\.name\}\}`/);
  assert.match(res.resolvedMarkdown, /\{\{sources\.rows_count\}\}/);
  assert.match(res.resolvedMarkdown, /Реально: 3/);
});

test('экспорт Markdown разделяет режимы source и resolved без искажения исходника', () => {
  const source = '# Отчёт {{project.name}}\nСтрок: {{sources.rows_count}}\n';
  assert.equal(buildExportMarkdownContent(source, SAMPLE_CONTEXT, 'source'), source);
  const resolved = buildExportMarkdownContent(source, SAMPLE_CONTEXT, 'resolved');
  assert.match(resolved, /^# Отчёт Склад «Восток»/);
  assert.match(resolved, /Строк: 12\u00a0450/);
});

test('валидация имён документов (.md), папок и ru-RU дат работает корректно', () => {
  assert.deepEqual(validateAndNormalizeReportFileName('Справка'), {
    ok: true,
    value: 'Справка.md',
  });
  assert.deepEqual(validateAndNormalizeReportFileName('Итоги.MD'), {
    ok: true,
    value: 'Итоги.md',
  });
  assert.equal(validateAndNormalizeReportFileName('.md').ok, false);
  assert.equal(validateAndNormalizeReportFileName('плохой/файл.md').ok, false);
  assert.equal(validateReportFolderName('').ok, false);
  assert.deepEqual(validateReportFolderName('  Архив отчётов  '), {
    ok: true,
    value: 'Архив отчётов',
  });

  const formatted = formatReportTimestamp('2026-12-12T18:05:00.000Z');
  assert.match(formatted, /\d{2}\.\d{2}\.\d{4},\s*\d{2}:\d{2}/);
});
