import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeReportMarkdownDiagnostics } from '../../src/features/reports/lib/diagnostics';
import { renderReportPreview } from '../../src/features/reports/lib/markdownRenderer';
import type { ReportVariableContext } from '../../src/features/reports/lib/variables';

const EMPTY_CTX: ReportVariableContext = {
  projectName: 'Тест',
  filesCount: 0,
  datasetsCount: 0,
  rowsCount: 0,
};

test('диагностика находит незакрытый {{, неизвестную переменную с подсказкой и зарезервированный audit.*', () => {
  const md = [
    'Проект: {{project.nam}}',
    'Незакрытый: {{sources.files_count',
    'Резерв: {{audit.total_issues}}',
  ].join('\n');

  const items = analyzeReportMarkdownDiagnostics(md);

  assert.equal(items.length, 3);
  assert.match(items[0]!.message, /Неизвестная переменная/);
  assert.equal(items[0]!.quickFix?.replacement, '{{project.name}}');

  assert.match(items[1]!.message, /Незакрытый маркер переменной/);
  assert.equal(items[1]!.severity, 'warning');

  assert.match(items[2]!.message, /Этап 4/);
  assert.equal(items[2]!.severity, 'info');
});

test('диагностика находит незакрытый блок кода, несоответствие столбцов таблицы и неполную ссылку', () => {
  const md = [
    '| Поле | Значение |',
    '| --- | --- |',
    '| Всего | 10 | лишний |',
    '',
    'Смотри [документацию](https://example.com',
    '',
    '```ts',
    'const x = 1;',
  ].join('\n');

  const items = analyzeReportMarkdownDiagnostics(md);

  assert.ok(items.some((d) => /незакрытый блок кода/i.test(d.message)));
  assert.ok(items.some((d) => /Количество столбцов в строке таблицы/.test(d.message)));
  assert.ok(items.some((d) => /Незавершённая ссылка Markdown/.test(d.message)));
});

test('диагностика игнорирует токены внутри fenced code blocks и возвращает 0 ошибок на корректном документе', () => {
  const validMd = [
    '# Итоговый отчёт',
    '',
    'Проект: {{project.name}}, строк: {{sources.rows_count}}.',
    '',
    '| Метрика | Значение |',
    '| --- | --- |',
    '| Файлов | {{sources.files_count}} |',
    '',
    '```markdown',
    '{{broken_inside_code',
    '[broken](',
    '```',
  ].join('\n');

  const items = analyzeReportMarkdownDiagnostics(validMd);
  assert.equal(items.length, 0);
});

test('renderReportPreview извлекает H1-H4 (игнорируя блоки кода) и блокирует небезопасные ссылки', () => {
  const md = [
    '# Главный заголовок',
    '## Раздел *первый*',
    '### Подраздел [ссылка](https://example.com)',
    '#### Детали',
    '##### Пятый уровень (не входит в H1-H4)',
    '[опасно](javascript:alert(1))',
    '```bash',
    '# Комментарий внутри кода',
    '## Не должен попадать в структуру',
    '```',
  ].join('\n');

  const rendered = renderReportPreview(md, EMPTY_CTX);

  assert.equal(rendered.outline.length, 4);
  assert.deepEqual(
    rendered.outline.map((h) => ({ level: h.level, text: h.text, lineNumber: h.lineNumber })),
    [
      { level: 1, text: 'Главный заголовок', lineNumber: 1 },
      { level: 2, text: 'Раздел первый', lineNumber: 2 },
      { level: 3, text: 'Подраздел ссылка', lineNumber: 3 },
      { level: 4, text: 'Детали', lineNumber: 4 },
    ]
  );
  assert.doesNotMatch(rendered.html, /javascript:/i);
  assert.match(rendered.html, /rel="noopener noreferrer"/);
});
