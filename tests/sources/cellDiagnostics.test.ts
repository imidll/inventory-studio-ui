import test from 'node:test';
import assert from 'node:assert/strict';
import { DATE_ISO_PREFIX, type SourceDataset, type SourceDatasetRow } from '@/entities/source/types';
import {
  buildDatasetDiagnosticsIndex,
  collectProjectDiagnostics,
  getDatasetRowSeverity,
  inspectDatasetCell,
} from '@/features/sources/lib/cellDiagnostics';

const SAMPLE_DATASET: SourceDataset = {
  id: 'ds-test',
  projectId: 'proj-test',
  fileId: 'file-test',
  name: 'Лист1',
  sheetIndex: 0,
  rowCount: 3,
  columnCount: 4,
  headerRowIndex: 0,
  keyColumnId: 'col_0',
  excludedRowCount: 0,
  importedAt: '2026-12-01T10:00:00.000Z',
  columns: [
    { id: 'col_0', key: 'col_0', label: 'Инв. №', originalHeader: 'Инв. №', index: 0, detectedType: 'text' },
    { id: 'col_1', key: 'col_1', label: 'МОЛ', originalHeader: 'МОЛ', index: 1, detectedType: 'text' },
    { id: 'col_2', key: 'col_2', label: 'Количество', originalHeader: 'Количество', index: 2, detectedType: 'number' },
    { id: 'col_3', key: 'col_3', label: 'Дата', originalHeader: 'Дата', index: 3, detectedType: 'date' },
  ],
};

test('flags missing cells, duplicates, placeholders, and non-standard date/number/whitespace values', () => {
  const rows: SourceDatasetRow[] = [
    {
      rowNumber: 1,
      originalRowIndex: 1,
      cells: {
        col_0: 'INV-001',
        col_1: '— не задан —',
        col_2: 10,
        col_3: `${DATE_ISO_PREFIX}2026-12-07T00:00:00.000Z`,
      },
    },
    {
      rowNumber: 2,
      originalRowIndex: 2,
      cells: {
        col_0: 'INV-001',
        col_1: null,
        col_2: '12 шт',
        col_3: '07-12-26',
      },
    },
    {
      rowNumber: 3,
      originalRowIndex: 3,
      cells: {
        col_0: ' INV-003 ',
        col_1: 'Волков А.С.',
        col_2: 5,
        col_3: '07.12.2026',
      },
    },
  ];

  const index = buildDatasetDiagnosticsIndex(SAMPLE_DATASET, rows);

  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[0]!, rows[0]!.cells.col_0!, SAMPLE_DATASET, index)?.code,
    'duplicate-key'
  );
  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[1]!, rows[0]!.cells.col_1!, SAMPLE_DATASET, index)?.code,
    'placeholder'
  );
  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[1]!, rows[1]!.cells.col_1 ?? null, SAMPLE_DATASET, index)?.code,
    'missing'
  );
  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[2]!, rows[1]!.cells.col_2!, SAMPLE_DATASET, index)?.code,
    'number-format'
  );
  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[3]!, rows[1]!.cells.col_3!, SAMPLE_DATASET, index)?.code,
    'date-format'
  );
  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[0]!, rows[2]!.cells.col_0!, SAMPLE_DATASET, index)?.code,
    'whitespace'
  );
  assert.equal(
    inspectDatasetCell(SAMPLE_DATASET.columns[3]!, rows[2]!.cells.col_3!, SAMPLE_DATASET, index),
    null
  );

  // Row 2 has both danger (duplicate-key/missing) and warning (number-format/date-format) -> danger wins
  assert.equal(getDatasetRowSeverity(SAMPLE_DATASET, rows[1]!, index), 'danger');
  // Row 3 has only warning (whitespace) -> warning
  assert.equal(getDatasetRowSeverity(SAMPLE_DATASET, rows[2]!, index), 'warning');
});

test('returns null row severity when row has no issues', () => {
  const cleanRows: SourceDatasetRow[] = [
    {
      rowNumber: 1,
      originalRowIndex: 1,
      cells: {
        col_0: 'INV-100',
        col_1: 'Иванов И.И.',
        col_2: 3,
        col_3: '07.12.2026',
      },
    },
  ];
  const index = buildDatasetDiagnosticsIndex(SAMPLE_DATASET, cleanRows);
  assert.equal(getDatasetRowSeverity(SAMPLE_DATASET, cleanRows[0]!, index), null);
});

test('aggregates errors and warnings across all project datasets', () => {
  const secondDataset: SourceDataset = {
    ...SAMPLE_DATASET,
    id: 'ds-test-2',
    fileId: 'file-test-2',
    name: 'Лист2',
  };
  const summary = collectProjectDiagnostics(
    [SAMPLE_DATASET, secondDataset],
    [
      {
        id: 'file-test',
        projectId: 'proj-test',
        folderId: null,
        name: 'A.xlsx',
        originalName: 'A.xlsx',
        extension: 'xlsx',
        sizeBytes: 100,
        importedAt: '2026-12-01T10:00:00.000Z',
        sheetIds: ['ds-test'],
        status: 'ready',
      },
      {
        id: 'file-test-2',
        projectId: 'proj-test',
        folderId: null,
        name: 'B.csv',
        originalName: 'B.csv',
        extension: 'csv',
        sizeBytes: 100,
        importedAt: '2026-12-01T10:00:00.000Z',
        sheetIds: ['ds-test-2'],
        status: 'ready',
      },
    ],
    {
      'ds-test': [
        { rowNumber: 1, originalRowIndex: 1, cells: { col_0: 'INV-1', col_1: null, col_2: 10, col_3: '07.12.2026' } },
        { rowNumber: 2, originalRowIndex: 2, cells: { col_0: 'INV-2', col_1: 'Петров', col_2: 12, col_3: '07.12.2026' } },
      ],
      'ds-test-2': [
        { rowNumber: 1, originalRowIndex: 1, cells: { col_0: ' INV-9 ', col_1: 'Сидоров', col_2: 1, col_3: '07.12.2026' } },
      ],
    }
  );

  assert.equal(summary.errorCount, 1);
  assert.equal(summary.warningCount, 1);
  assert.equal(summary.items.length, 2);
  assert.equal(summary.items[0]?.datasetId, 'ds-test');
  assert.equal(summary.items[1]?.datasetId, 'ds-test-2');
});
