import test from 'node:test';
import assert from 'node:assert/strict';
import type { SourceCellValue } from '@/entities/source/types';
import {
  analyzeSheetStructure,
  areStructuresSimilar,
  buildColumnsForHeaderRow,
  buildDatasetRowsFromMatrix,
  getStructureSignature,
} from '@/features/sources/lib/sheetAnalyzer';

test('recognizes confident first-row header cleanly', () => {
  const matrix: SourceCellValue[][] = [
    ['Инвентарный номер', 'Наименование объекта', 'Количество по учёту', 'Балансовая стоимость'],
    ['INV-1001', 'Стеллаж грузовой', 12, 48000],
    ['INV-1002', 'Сканер штрих-кода', 5, 19500],
  ];

  const analysis = analyzeSheetStructure(matrix);
  assert.equal(analysis.recommendedHeaderRowIndex, 0);
  assert.equal(analysis.confidence, 'high');
  assert.equal(analysis.suggestedKeyColumnId, 'col_0');
  assert.equal(analysis.columns.length, 4);
});

test('marks shifted title-banner header as low confidence for manual confirmation', () => {
  const matrix: SourceCellValue[][] = [
    ['Отчёт по складу Север за ноябрь 2026', null, null, null],
    [null, null, null, null],
    ['Артикул', 'Наименование', 'Количество', 'Стоимость'],
    ['A-01', 'Кабель UTP', 25, 3400],
    ['Итого', null, 25, 3400],
  ];

  const analysis = analyzeSheetStructure(matrix);
  assert.equal(analysis.recommendedHeaderRowIndex, 2);
  assert.equal(analysis.confidence, 'low');
  assert.ok(analysis.autoExcludedRowIndices.includes(4));
});

test('preserves duplicate and empty column headers with stable col_N identifiers', () => {
  const matrix: SourceCellValue[][] = [
    ['Код', 'Сумма', '', 'Сумма'],
    ['K-1', 100, 'шт', 200],
  ];

  const cols = buildColumnsForHeaderRow(matrix, 0, 4);
  assert.deepEqual(
    cols.map((c) => ({ id: c.id, label: c.label, originalHeader: c.originalHeader })),
    [
      { id: 'col_0', label: 'Код', originalHeader: 'Код' },
      { id: 'col_1', label: 'Сумма', originalHeader: 'Сумма' },
      { id: 'col_2', label: 'Столбец 3', originalHeader: '' },
      { id: 'col_3', label: 'Сумма (2)', originalHeader: 'Сумма' },
    ]
  );
});

test('supports headerless mode (headerRowIndex = null) without losing row 0', () => {
  const matrix: SourceCellValue[][] = [
    ['INV-01', 10, 500],
    ['INV-02', 20, 900],
  ];

  const cols = buildColumnsForHeaderRow(matrix, null, 3);
  assert.deepEqual(
    cols.map((c) => c.label),
    ['Столбец 1', 'Столбец 2', 'Столбец 3']
  );

  const rows = buildDatasetRowsFromMatrix(matrix, cols, null, new Set());
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.cells.col_0, 'INV-01');
  assert.equal(rows[1]?.cells.col_0, 'INV-02');
});

test('detects similar structures accurately and rejects mismatched ones', () => {
  const colsA = buildColumnsForHeaderRow(
    [['Инвентарный номер', 'Наименование', 'Количество', 'Стоимость']],
    0,
    4
  );
  const colsB = buildColumnsForHeaderRow(
    [['Инвентарный номер', 'Наименование', 'Количество', 'Стоимость', 'Примечание']],
    0,
    5
  );
  const colsC = buildColumnsForHeaderRow(
    [['ФИО МОЛ', 'Подразделение', 'Телефон', 'Кабинет']],
    0,
    4
  );

  const sigA = getStructureSignature(colsA, 0);
  const sigB = getStructureSignature(colsB, 0);
  const sigC = getStructureSignature(colsC, 0);

  assert.equal(areStructuresSimilar(sigA, sigB), true);
  assert.equal(areStructuresSimilar(sigA, sigC), false);
});
