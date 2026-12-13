import { describe, expect, it } from 'vitest';
import { createDemoProjectAuditSeed } from '@/entities/audit/demoSeed';
import { createDemoProjectSourcesSeed } from '@/entities/source/demoSeed';
import type { SourceDataset, SourceDatasetRow, SourceFile } from '@/entities/source/types';
import { createFindingsFromAuditResults } from '@/features/audit/adapters/findingsAdapter';
import { buildReportAuditSummary } from '@/features/audit/adapters/reportsContextAdapter';
import { buildAuditProjectSchema } from '@/features/audit/adapters/sourceSchemaAdapter';
import {
  AuditExecutionCancelledError,
  AuditExecutionLimitError,
} from '@/features/audit/engine/executionLimits';
import { executeAuditQuery } from '@/features/audit/engine/executionPlan';
import { getAuditCompletions } from '@/features/audit/language/completions';
import { formatAuditDsl } from '@/features/audit/language/formatter';
import { analyzeAuditDsl } from '@/features/audit/language/semanticAnalyzer';
import { resolveReportVariables } from '@/features/reports/lib/variables';

interface TestFixture {
  files: SourceFile[];
  datasets: SourceDataset[];
  rowsByDatasetId: Map<string, SourceDatasetRow[]>;
}

function buildCustomFixture(): TestFixture {
  const now = '2026-12-12T10:00:00.000Z';
  const files: SourceFile[] = [
    {
      id: 'file-acc',
      projectId: 'proj-test',
      folderId: null,
      name: 'Учёт.xlsx',
      originalName: 'Учёт.xlsx',
      extension: 'xlsx',
      sizeBytes: 1024,
      importedAt: now,
      sheetIds: ['ds-acc-1'],
      status: 'ready',
    },
    {
      id: 'file-fact',
      projectId: 'proj-test',
      folderId: null,
      name: 'Факт.xlsx',
      originalName: 'Факт.xlsx',
      extension: 'xlsx',
      sizeBytes: 1024,
      importedAt: now,
      sheetIds: ['ds-fact-1'],
      status: 'ready',
    },
    {
      id: 'file-ambig',
      projectId: 'proj-test',
      folderId: null,
      name: 'ДубликатЛист.xlsx',
      originalName: 'ДубликатЛист.xlsx',
      extension: 'xlsx',
      sizeBytes: 512,
      importedAt: now,
      sheetIds: ['ds-ambig-1'],
      status: 'ready',
    },
  ];

  const datasets: SourceDataset[] = [
    {
      id: 'ds-acc-1',
      projectId: 'proj-test',
      fileId: 'file-acc',
      name: 'Лист1',
      sheetIndex: 0,
      rowCount: 4,
      columnCount: 5,
      headerRowIndex: 0,
      keyColumnId: 'col_0',
      excludedRowCount: 0,
      importedAt: now,
      columns: [
        {
          id: 'col_0',
          key: 'col_0',
          label: 'Инвентарный номер',
          originalHeader: 'Инвентарный номер',
          index: 0,
          detectedType: 'text',
        },
        {
          id: 'col_1',
          key: 'col_1',
          label: 'Количество',
          originalHeader: 'Количество',
          index: 1,
          detectedType: 'number',
        },
        {
          id: 'col_2',
          key: 'col_2',
          label: 'Статус',
          originalHeader: 'Статус',
          index: 2,
          detectedType: 'text',
        },
        {
          id: 'col_3',
          key: 'col_3',
          label: 'Количество',
          originalHeader: 'Количество',
          index: 3,
          detectedType: 'number',
        },
        {
          id: 'col_4',
          key: 'col_4',
          label: 'Цена',
          originalHeader: 'Цена',
          index: 4,
          detectedType: 'number',
        },
      ],
    },
    {
      id: 'ds-fact-1',
      projectId: 'proj-test',
      fileId: 'file-fact',
      name: 'Лист2',
      sheetIndex: 0,
      rowCount: 4,
      columnCount: 2,
      headerRowIndex: 0,
      keyColumnId: 'col_0',
      excludedRowCount: 0,
      importedAt: now,
      columns: [
        {
          id: 'col_0',
          key: 'col_0',
          label: 'Инвентарный номер',
          originalHeader: 'Инвентарный номер',
          index: 0,
          detectedType: 'text',
        },
        {
          id: 'col_1',
          key: 'col_1',
          label: 'Факт',
          originalHeader: 'Факт',
          index: 1,
          detectedType: 'number',
        },
      ],
    },
    {
      id: 'ds-ambig-1',
      projectId: 'proj-test',
      fileId: 'file-ambig',
      name: 'Лист1',
      sheetIndex: 0,
      rowCount: 1,
      columnCount: 1,
      headerRowIndex: 0,
      keyColumnId: 'col_0',
      excludedRowCount: 0,
      importedAt: now,
      columns: [
        {
          id: 'col_0',
          key: 'col_0',
          label: 'Код',
          originalHeader: 'Код',
          index: 0,
          detectedType: 'text',
        },
      ],
    },
  ];

  const rowsByDatasetId = new Map<string, SourceDatasetRow[]>([
    [
      'ds-acc-1',
      [
        {
          rowNumber: 2,
          originalRowIndex: 1,
          cells: { col_0: '  inv-01 ', col_1: -3, col_2: '   ', col_3: 10, col_4: 100 },
        },
        {
          rowNumber: 3,
          originalRowIndex: 2,
          cells: { col_0: 'INV-02', col_1: 5, col_2: null, col_3: 5, col_4: 200 },
        },
        {
          rowNumber: 4,
          originalRowIndex: 3,
          cells: { col_0: 'INV-03', col_1: 0, col_2: 'ok', col_3: 2, col_4: 50 },
        },
        {
          rowNumber: 5,
          originalRowIndex: 4,
          cells: { col_0: 'INV-04', col_1: 4, col_2: '', col_3: 4, col_4: 300 },
        },
      ],
    ],
    [
      'ds-fact-1',
      [
        { rowNumber: 10, originalRowIndex: 9, cells: { col_0: '  inv-01 ', col_1: 2 } },
        { rowNumber: 11, originalRowIndex: 10, cells: { col_0: 'INV-02', col_1: 5 } },
        { rowNumber: 12, originalRowIndex: 11, cells: { col_0: 'INV-03', col_1: 1 } },
        { rowNumber: 13, originalRowIndex: 12, cells: { col_0: 'INV-03', col_1: 7 } },
      ],
    ],
    [
      'ds-ambig-1',
      [{ rowNumber: 1, originalRowIndex: 0, cells: { col_0: 'A-1' } }],
    ],
  ]);

  return { files, datasets, rowsByDatasetId };
}

describe('Russian Audit DSL & Safe Execution Engine', () => {
  it('А: executes single-source ПРАВИЛО (< 0) with exact provenance and runs demo-north-warehouse seed', async () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    const dsl = `
      ПРАВИЛО "Отрицательное количество"
      ИЗ [Учёт.xlsx].[Лист1] КАК учёт
      ПРОВЕРИТЬ учёт.[Количество (столбец B)] < 0
      ВЫБРАТЬ учёт.[Инвентарный номер], учёт.[Количество (столбец B)] КАК [Кол]
      ВАЖНОСТЬ 'Критическая'
      СООБЩЕНИЕ 'Отрицательное значение по {учёт.[Инвентарный номер]}';
    `;

    const analysis = analyzeAuditDsl(dsl, schema);
    expect(analysis.hasErrors).toBe(false);

    const output = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-1',
      scriptName: 'Отрицательное количество',
      analysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });

    expect(output.results).toHaveLength(1);
    expect(output.results[0]?.severity).toBe('critical');
    expect(output.results[0]?.values['out_0']).toBe('  inv-01 ');
    expect(output.results[0]?.values['out_1']).toBe(-3);
    expect(output.results[0]?.sourceRefs).toEqual([
      {
        alias: 'учёт',
        fileId: 'file-acc',
        fileName: 'Учёт.xlsx',
        datasetId: 'ds-acc-1',
        datasetName: 'Лист1',
        rowNumber: 2,
        originalRowIndex: 1,
      },
    ]);

    // Also verify all 5 demo-north-warehouse seeded scripts execute without errors
    const demoSources = createDemoProjectSourcesSeed(
      'demo-north-warehouse',
      '2026-12-12T10:00:00.000Z'
    )!;
    const demoAudit = createDemoProjectAuditSeed(
      'demo-north-warehouse',
      '2026-12-12T10:00:00.000Z'
    )!;
    const demoSchema = buildAuditProjectSchema(demoSources.files, demoSources.datasets);
    const demoRowsMap = new Map(Object.entries(demoSources.rowsByDatasetId));

    for (const script of demoAudit.scripts) {
      const a = analyzeAuditDsl(script.code, demoSchema);
      expect(a.hasErrors, `Demo script "${script.name}" had errors`).toBe(false);
      const res = await executeAuditQuery({
        projectId: 'demo-north-warehouse',
        scriptId: script.id,
        scriptName: script.name,
        analysis: a,
        rowsByDatasetId: demoRowsMap,
      });
      expect(res.run.status).toBe('completed');
    }
  });

  it('Б: handles ПУСТО(...) accurately on null, empty string, whitespace, non-empty string, and 0', async () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    const dsl = `
      ПРАВИЛО "Пустые статусы"
      ИЗ [Учёт.xlsx].[Лист1] КАК учёт
      ПРОВЕРИТЬ ПУСТО(учёт.[Статус]) ИЛИ ПУСТО(учёт.[Количество (столбец B)])
      ВЫБРАТЬ учёт.[Инвентарный номер], учёт.[Статус], учёт.[Количество (столбец B)] КАК [Кол]
      ВАЖНОСТЬ 'Средняя';
    `;

    const analysis = analyzeAuditDsl(dsl, schema);
    expect(analysis.hasErrors).toBe(false);

    const output = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-empty',
      scriptName: 'Пустые статусы',
      analysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });

    // Rows 2 ('   '), 3 (null), 5 ('') match; row 4 ('ok', 0) must NOT match (0 is not empty)
    const matchedCodes = output.results.map((r) => r.values['out_0']);
    expect(matchedCodes).toEqual(['  inv-01 ', 'INV-02', 'INV-04']);
  });

  it('В: executes 2-source СВЕРКА (СОЕДИНИТЬ ... ПО) with 1:N preservation and duplicate grouping', async () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    const dsl = `
      СВЕРКА "Расхождение учёта и факта"
      ИЗ [Учёт.xlsx].[Лист1] КАК учёт
      СОЕДИНИТЬ [Факт.xlsx].[Лист2] КАК факт
          ПО учёт.[Инвентарный номер] = факт.[Инвентарный номер]
      ПРОВЕРИТЬ учёт.[Количество (столбец B)] <> факт.[Факт]
      ВЫБРАТЬ учёт.[Инвентарный номер], учёт.[Количество (столбец B)] КАК [Учёт], факт.[Факт]
      ВАЖНОСТЬ 'Высокая';
    `;

    const analysis = analyzeAuditDsl(dsl, schema);
    expect(analysis.hasErrors).toBe(false);

    const output = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-rec',
      scriptName: 'Сверка',
      analysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });

    // INV-01 (-3 <> 2) + INV-03 matches twice (0 <> 1 and 0 <> 7) = 3 rows
    expect(output.results).toHaveLength(3);
    expect(output.results[0]?.sourceRefs).toHaveLength(2);
    expect(output.results[0]?.sourceRefs.map((s) => s.rowNumber)).toEqual([2, 10]);
    expect(output.results[1]?.sourceRefs.map((s) => s.rowNumber)).toEqual([4, 12]);
    expect(output.results[2]?.sourceRefs.map((s) => s.rowNumber)).toEqual([4, 13]);

    // Duplicate detection with СГРУППИРОВАТЬ ПО + ИМЕЮЩИЕ КОЛИЧЕСТВО(*) > 1
    const dupDsl = `
      СВЕРКА "Дубликаты в факте"
      ИЗ [Факт.xlsx].[Лист2] КАК факт
      СГРУППИРОВАТЬ ПО факт.[Инвентарный номер]
      ИМЕЮЩИЕ КОЛИЧЕСТВО(*) > 1
      ПРОВЕРИТЬ КОЛИЧЕСТВО(*) > 1
      ВЫБРАТЬ факт.[Инвентарный номер], КОЛИЧЕСТВО(*) КАК [Повторов];
    `;
    const dupAnalysis = analyzeAuditDsl(dupDsl, schema);
    expect(dupAnalysis.hasErrors).toBe(false);
    const dupOutput = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-dup',
      scriptName: 'Дубликаты',
      analysis: dupAnalysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });
    expect(dupOutput.results).toHaveLength(1);
    expect(dupOutput.results[0]?.values['out_0']).toBe('INV-03');
    expect(dupOutput.results[0]?.values['out_1']).toBe(2);
    expect(dupOutput.results[0]?.groupedRowCount).toBe(2);
  });

  it('Г: executes ЛЕВОЕ СОЕДИНЕНИЕ and preserves strict NULL (never "" or 0) on unmatched right side', async () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    const dsl = `
      СВЕРКА "Нет в факте"
      ИЗ [Учёт.xlsx].[Лист1] КАК лев
      ЛЕВОЕ СОЕДИНЕНИЕ [Факт.xlsx].[Лист2] КАК прав
          ПО лев.[Инвентарный номер] = прав.[Инвентарный номер]
      ПРОВЕРИТЬ прав.[Инвентарный номер] ЕСТЬ NULL
      ВЫБРАТЬ лев.[Инвентарный номер], прав.[Факт] КАК [Факт справа]
      ВАЖНОСТЬ 'Критическая';
    `;

    const analysis = analyzeAuditDsl(dsl, schema);
    expect(analysis.hasErrors).toBe(false);

    const output = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-left',
      scriptName: 'Левое соединение',
      analysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });

    expect(output.results).toHaveLength(1);
    expect(output.results[0]?.values['out_0']).toBe('INV-04');
    expect(output.results[0]?.values['out_1']).toBeNull();
    expect(output.results[0]?.values['out_1']).not.toBe('');
    expect(output.results[0]?.values['out_1']).not.toBe(0);
    expect(output.results[0]?.sourceRefs).toHaveLength(1);
    expect(output.results[0]?.sourceRefs[0]?.rowNumber).toBe(5);
  });

  it('Д: executes ФОРМУЛА without mutating input rows and never creates findings automatically', async () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);
    const snapshotBefore = JSON.stringify(fixture.rowsByDatasetId.get('ds-acc-1'));

    const dsl = `
      ФОРМУЛА "Расчёт стоимости и нормализация кода"
      ИЗ [Учёт.xlsx].[Лист1] КАК учёт
      ВЫЧИСЛИТЬ
          СОКРАТИТЬПРОБЕЛЫ(ВЕРХНИЙРЕГИСТР(учёт.[Инвентарный номер])) КАК [Код],
          учёт.[Количество (столбец B)] * учёт.[Цена] КАК [Сумма]
      ВЫБРАТЬ [Код], [Сумма]
      СОРТИРОВАТЬ ПО [Сумма] ПО ВОЗРАСТАНИЮ;
    `;

    const analysis = analyzeAuditDsl(dsl, schema);
    expect(analysis.hasErrors).toBe(false);

    const output = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-formula',
      scriptName: 'Формула',
      analysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });

    expect(output.run.mode).toBe('formula');
    expect(output.results).toHaveLength(4);
    expect(output.results[0]?.severity).toBeUndefined();
    expect(output.results[0]?.message).toBeUndefined();
    expect(output.results[0]?.values['out_0']).toBe('INV-01');
    expect(output.results[0]?.values['out_1']).toBe(-300);

    // Input rows are completely untouched
    expect(JSON.stringify(fixture.rowsByDatasetId.get('ds-acc-1'))).toBe(snapshotBefore);

    // Explicitly passing formula results into findings adapter produces zero findings
    const batch = createFindingsFromAuditResults({
      projectId: 'proj-test',
      results: output.results,
      existingFindings: [],
    });
    expect(batch.created).toHaveLength(0);
  });

  it('Е: rejects all 14 invalid syntax/semantic queries with line/column diagnostics and blocks execution', async () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    const invalidCases: Array<{ label: string; dsl: string; expectedCode?: string }> = [
      {
        label: '1. English command',
        dsl: `RULE "Bad"\nFROM [Учёт.xlsx].[Лист1] AS a\nCHECK a.[Цена] > 0;`,
      },
      {
        label: '2. ПРАВИЛО without ПРОВЕРИТЬ',
        dsl: `ПРАВИЛО "Без проверки"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nВЫБРАТЬ у.[Статус];`,
      },
      {
        label: '3. ФОРМУЛА without ВЫЧИСЛИТЬ',
        dsl: `ФОРМУЛА "Без вычисления"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nВЫБРАТЬ у.[Статус];`,
      },
      {
        label: '4. СОЕДИНИТЬ without ПО',
        dsl: `СВЕРКА "Без ПО"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nСОЕДИНИТЬ [Факт.xlsx].[Лист2] КАК ф\nПРОВЕРИТЬ у.[Цена] > 0\nВЫБРАТЬ у.[Статус];`,
      },
      {
        label: '5. Non-existent file',
        dsl: `ПРАВИЛО "Нет файла"\nИЗ [Призрак.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[Цена] > 0\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_MISSING_FILE',
      },
      {
        label: '6. Non-existent sheet',
        dsl: `ПРАВИЛО "Нет листа"\nИЗ [Учёт.xlsx].[Несуществующий] КАК у\nПРОВЕРИТЬ у.[Цена] > 0\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_MISSING_SHEET',
      },
      {
        label: '7. Ambiguous sheet without file name',
        dsl: `ПРАВИЛО "Неоднозначный лист"\nИЗ [Лист1] КАК у\nПРОВЕРИТЬ ИСТИНА\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_AMBIGUOUS_SHEET',
      },
      {
        label: '8. Non-existent column',
        dsl: `ПРАВИЛО "Нет столбца"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[НесуществующаяКолонка] > 0\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_MISSING_COLUMN',
      },
      {
        label: '9. Ambiguous duplicate header without (столбец X)',
        dsl: `ПРАВИЛО "Дубль заголовка"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[Количество] > 0\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_AMBIGUOUS_COLUMN',
      },
      {
        label: '10. Unknown alias',
        dsl: `ПРАВИЛО "Неизвестный алиас"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ чужой.[Цена] > 0\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_UNKNOWN_ALIAS',
      },
      {
        label: '11. Invalid ВАЖНОСТЬ',
        dsl: `ПРАВИЛО "Плохая важность"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[Цена] > 0\nВЫБРАТЬ у.[Цена]\nВАЖНОСТЬ 'Суперважно';`,
        expectedCode: 'SEM_INVALID_SEVERITY',
      },
      {
        label: '12. Unclosed bracket or string',
        dsl: `ПРАВИЛО "Незакрытая скобка"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[Цена > 0;`,
      },
      {
        label: '13. Aggregate in ГДЕ',
        dsl: `ПРАВИЛО "Агрегат в ГДЕ"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nГДЕ СУММА(у.[Цена]) > 10\nПРОВЕРИТЬ ИСТИНА\nВЫБРАТЬ у.[Цена];`,
        expectedCode: 'SEM_AGGREGATE_NOT_ALLOWED',
      },
      {
        label: '14. Negative ОГРАНИЧИТЬ',
        dsl: `ПРАВИЛО "Отрицательный лимит"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[Цена] > 0\nВЫБРАТЬ у.[Цена]\nОГРАНИЧИТЬ -5;`,
      },
    ];

    for (const c of invalidCases) {
      const a = analyzeAuditDsl(c.dsl, schema);
      const errors = a.diagnostics.filter((d) => d.severity === 'error');
      expect(errors.length, `Expected error for case: ${c.label}`).toBeGreaterThan(0);
      expect(errors[0]!.span.line).toBeGreaterThanOrEqual(1);
      expect(errors[0]!.span.column).toBeGreaterThanOrEqual(1);
      if (c.expectedCode) {
        expect(errors.some((e) => e.code === c.expectedCode), c.label).toBe(true);
      }

      await expect(
        executeAuditQuery({
          projectId: 'proj-test',
          scriptId: 'scr-invalid',
          scriptName: c.label,
          analysis: a,
          rowsByDatasetId: fixture.rowsByDatasetId,
        })
      ).rejects.toThrow();
    }
  });

  it('Ж: provides schema-aware Russian autocomplete with Excel disambiguation and zero English keywords', () => {
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    // 1. After ИЗ -> real datasets from project
    const fromText = 'ПРАВИЛО "Тест"\nИЗ ';
    const fromCompletions = getAuditCompletions(fromText, fromText.length, schema, true);
    expect(fromCompletions).not.toBeNull();
    expect(fromCompletions!.items.some((i) => i.insertText.includes('[Учёт.xlsx].[Лист1]'))).toBe(
      true
    );

    // 2. After КАК ОС and ОС. -> columns of Лист1 with disambiguation & types
    const colText = 'ПРАВИЛО "Тест"\nИЗ [Учёт.xlsx].[Лист1] КАК ОС\nПРОВЕРИТЬ ОС.';
    const colCompletions = getAuditCompletions(colText, colText.length, schema, true);
    expect(colCompletions).not.toBeNull();
    const labels = colCompletions!.items.map((i) => i.label);
    expect(labels).toContain('ОС.[Инвентарный номер]');
    expect(labels).toContain('ОС.[Количество (столбец B)]');
    expect(labels).toContain('ОС.[Количество (столбец D)]');

    const priceItem = colCompletions!.items.find((i) => i.label === 'ОС.[Цена]');
    expect(priceItem?.detail).toContain('Число');
    expect(priceItem?.detail).toContain('кол. E');

    // 3. No English DSL keywords suggested
    const startCompletions = getAuditCompletions('', 0, schema, true);
    expect(startCompletions?.items.some((i) => /^(SELECT|WHERE|RULE|JOIN)$/i.test(i.label))).toBe(
      false
    );
  });

  it('З: treats XSS/JS safely, enforces row/join limits without silent truncation, and cancels via AbortController', async () => {
    const fixture = buildCustomFixture();
    // Put XSS payload as string data in a cell
    const rowsCopy = fixture.rowsByDatasetId.get('ds-fact-1')!.map((r, i) =>
      i === 0 ? { ...r, cells: { ...r.cells, col_0: "<script>alert('xss')</script>" } } : r
    );
    fixture.rowsByDatasetId.set('ds-fact-1', rowsCopy);
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);

    // Reject JS syntax directly
    const jsAttempt = analyzeAuditDsl(`alert(1); window.location = 'x'`, schema);
    expect(jsAttempt.hasErrors).toBe(true);

    // XSS payload inside string literal evaluates cleanly as plain string
    const xssDsl = `
      ПРАВИЛО "XSS тест"
      ИЗ [Факт.xlsx].[Лист2] КАК ф
      ПРОВЕРИТЬ ф.[Инвентарный номер] = '<script>alert(''xss'')</script>'
      ВЫБРАТЬ ф.[Инвентарный номер];
    `;
    const xssAnalysis = analyzeAuditDsl(xssDsl, schema);
    expect(xssAnalysis.hasErrors).toBe(false);
    const xssOut = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-xss',
      scriptName: 'XSS',
      analysis: xssAnalysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });
    expect(xssOut.results).toHaveLength(1);
    expect(xssOut.results[0]?.values['out_0']).toBe("<script>alert('xss')</script>");

    // Join Cartesian product limit test
    const manyLeft: SourceDatasetRow[] = Array.from({ length: 50 }, (_, idx) => ({
      rowNumber: idx + 1,
      originalRowIndex: idx,
      cells: { col_0: 'SAME', col_1: idx, col_2: 'ok', col_3: idx, col_4: 10 },
    }));
    const manyRight: SourceDatasetRow[] = Array.from({ length: 50 }, (_, idx) => ({
      rowNumber: idx + 1,
      originalRowIndex: idx,
      cells: { col_0: 'SAME', col_1: idx },
    }));
    const largeMap = new Map<string, SourceDatasetRow[]>([
      ['ds-acc-1', manyLeft],
      ['ds-fact-1', manyRight],
    ]);

    const bigJoinDsl = `
      СВЕРКА "Большое соединение"
      ИЗ [Учёт.xlsx].[Лист1] КАК л
      СОЕДИНИТЬ [Факт.xlsx].[Лист2] КАК п ПО л.[Инвентарный номер] = п.[Инвентарный номер]
      ПРОВЕРИТЬ л.[Цена] > 0
      ВЫБРАТЬ л.[Инвентарный номер];
    `;
    const bigJoinAnalysis = analyzeAuditDsl(bigJoinDsl, schema);

    await expect(
      executeAuditQuery({
        projectId: 'proj-test',
        scriptId: 'scr-join-limit',
        scriptName: 'Лимит соединения',
        analysis: bigJoinAnalysis,
        rowsByDatasetId: largeMap,
        limits: {
          maxInputRowsPerSource: 10_000,
          maxJoinedRows: 100, // 50 * 50 = 2500 > 100
          maxResultRows: 10_000,
          maxExecutionTimeMs: 5_000,
          yieldIntervalRows: 500,
        },
      })
    ).rejects.toBeInstanceOf(AuditExecutionLimitError);

    // maxResultRows error (never truncate silently)
    const manyResultDsl = `
      ПРАВИЛО "Лимит результата"
      ИЗ [Учёт.xlsx].[Лист1] КАК у
      ПРОВЕРИТЬ у.[Цена] > 0
      ВЫБРАТЬ у.[Инвентарный номер];
    `;
    const manyResultAnalysis = analyzeAuditDsl(manyResultDsl, schema);
    await expect(
      executeAuditQuery({
        projectId: 'proj-test',
        scriptId: 'scr-res-limit',
        scriptName: 'Лимит строк',
        analysis: manyResultAnalysis,
        rowsByDatasetId: largeMap,
        limits: {
          maxInputRowsPerSource: 10_000,
          maxJoinedRows: 10_000,
          maxResultRows: 10, // 50 > 10
          maxExecutionTimeMs: 5_000,
          yieldIntervalRows: 500,
        },
      })
    ).rejects.toBeInstanceOf(AuditExecutionLimitError);

    // AbortController cancellation
    const controller = new AbortController();
    controller.abort();
    await expect(
      executeAuditQuery({
        projectId: 'proj-test',
        scriptId: 'scr-abort',
        scriptName: 'Отмена',
        analysis: manyResultAnalysis,
        rowsByDatasetId: largeMap,
        signal: controller.signal,
      })
    ).rejects.toBeInstanceOf(AuditExecutionCancelledError);
  });

  it('Formatter is idempotent, Findings deduplicate by fingerprint, and Reports variables reflect real Audit state', async () => {
    const raw = `правило "Тест" из [Учёт.xlsx].[Лист1] как у проверить у.[Цена] > 0 выбрать у.[Инвентарный номер], у.[Цена] важность 'Высокая';`;
    const once = formatAuditDsl(raw);
    expect(once.ok).toBe(true);
    if (!once.ok) throw new Error('Expected formatter to succeed');
    const twice = formatAuditDsl(once.formatted);
    expect(twice.ok).toBe(true);
    if (!twice.ok) throw new Error('Expected second format pass to succeed');
    expect(once.formatted).toBe(twice.formatted);

    // Findings deduplication
    const fixture = buildCustomFixture();
    const schema = buildAuditProjectSchema(fixture.files, fixture.datasets);
    const analysis = analyzeAuditDsl(
      `ПРАВИЛО "Тест"\nИЗ [Учёт.xlsx].[Лист1] КАК у\nПРОВЕРИТЬ у.[Количество (столбец B)] < 0\nВЫБРАТЬ у.[Инвентарный номер];`,
      schema
    );
    const out = await executeAuditQuery({
      projectId: 'proj-test',
      scriptId: 'scr-dedup',
      scriptName: 'Дедупликация',
      analysis,
      rowsByDatasetId: fixture.rowsByDatasetId,
    });

    const firstBatch = createFindingsFromAuditResults({
      projectId: 'proj-test',
      results: out.results,
      existingFindings: [],
    });
    expect(firstBatch.created).toHaveLength(1);
    expect(firstBatch.created[0]?.code).toBe('ЗАМ-001');

    const secondBatch = createFindingsFromAuditResults({
      projectId: 'proj-test',
      results: out.results,
      existingFindings: firstBatch.created,
    });
    expect(secondBatch.created).toHaveLength(0);
    expect(secondBatch.skippedDuplicates).toBe(1);

    // Reports variables: empty vs live
    const emptySummary = buildReportAuditSummary([], []);
    expect(emptySummary.totalIssues).toBe(0);
    expect(emptySummary.issuesTableMarkdown).toContain('пока нет');

    const liveSummary = buildReportAuditSummary(firstBatch.created, [out.run]);
    expect(liveSummary.totalIssues).toBe(1);
    expect(liveSummary.openIssues).toBe(1);
    expect(liveSummary.issuesTableMarkdown).toContain('ЗАМ-001');

    const resolved = resolveReportVariables(
      'Всего: {{audit.total_issues}}\n{{audit.issues_table}}',
      {
        projectName: 'Тест',
        filesCount: 3,
        datasetsCount: 3,
        rowsCount: 9,
        auditSummary: liveSummary,
      },
      'preview'
    );
    expect(resolved.resolvedMarkdown).toContain('Всего: 1');
    expect(resolved.resolvedMarkdown).toContain('ЗАМ-001');
  });
});
